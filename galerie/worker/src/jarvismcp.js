// Connecteur MCP privé de Jarvis : les statistiques Facebook et Instagram de
// Little Dream, lues dans l'API Graph de Meta, pour l'appli Jarvis de la
// fondatrice (un artefact Claude qui l'appelle comme un connecteur claude.ai).
//
// Lecture seule : aucun outil ne publie, ne commente ni ne dépense.
// Deux outils vocaux en plus pour l'appli (Workers AI, comme Lumi) :
// transcription d'un enregistrement (Whisper) et voix française (MeloTTS),
// pour la fenêtre d'appli où le micro et la voix de Claude manquent.
//
// Adresse : POST /mcp/<JARVIS_MCP_TOKEN> (protocole MCP « Streamable HTTP »,
// réponses JSON, sans session). Le jeton dans l'adresse tient lieu de mot de
// passe : sans lui, 404. Secrets :
//   JARVIS_MCP_TOKEN   longue chaîne aléatoire (l'adresse du connecteur)
//   META_PAGE_TOKEN    jeton d'accès de la Page Facebook Little Dream
//                      (jeton de Page longue durée ; la Page doit être reliée
//                      au compte Instagram professionnel)
// Variable facultative : META_GRAPH_VERSION (v25.0 par défaut).
//
// Meta retire régulièrement des métriques : chaque métrique est demandée à
// part, et une métrique refusée renvoie son erreur sans bloquer les autres.

import { LISTEN_MODEL, SPEAK_MODEL } from "./assistant.js";

const PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const MAX_AUDIO_B64 = 1_400_000; // ~1 Mo d'audio : environ une minute
const VOICE_TOOLS = new Set(["jarvis_transcrire", "jarvis_voix"]);
const DAY = 86400;

const IG_METRICS = ["reach", "views", "profile_views", "accounts_engaged", "total_interactions", "likes", "comments", "shares", "saves", "follows_and_unfollows"];
const FB_METRICS = ["page_media_view", "page_total_media_view_unique", "page_post_engagements", "page_daily_follows_unique", "page_views_total"];
const IG_MEDIA_METRICS = ["reach,saved,shares,total_interactions,views", "reach,saved,total_interactions"];

const TOOLS = [
  {
    name: "ld_verifier_connexion",
    description: "Vérifie la connexion à Meta : nom de la Page Facebook Little Dream et compte Instagram relié (nom d'utilisateur, abonnés, publications).",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "ld_instagram_compte",
    description: "Statistiques du compte Instagram de Little Dream sur une période (1 à 30 jours) et sur la période précédente de même durée : couverture, vues, visites du profil, comptes engagés, interactions, j'aime, commentaires, partages, enregistrements, abonnements et désabonnements, plus le nombre d'abonnés actuel.",
    inputSchema: { type: "object", properties: { jours: { type: "integer", description: "Durée de la période en jours, jusqu'à aujourd'hui (1 à 30, 7 par défaut)." } } },
  },
  {
    name: "ld_instagram_publications",
    description: "Dernières publications Instagram de Little Dream avec leurs chiffres : date, type, légende, lien, j'aime, commentaires, couverture, enregistrements, partages, vues.",
    inputSchema: { type: "object", properties: { nombre: { type: "integer", description: "Nombre de publications (1 à 12, 8 par défaut)." } } },
  },
  {
    name: "ld_facebook_page",
    description: "Statistiques de la Page Facebook Little Dream sur une période (1 à 30 jours) et sur la période précédente : vues des contenus, personnes atteintes, interactions, nouveaux abonnés, visites de la Page, plus le nombre d'abonnés actuel.",
    inputSchema: { type: "object", properties: { jours: { type: "integer", description: "Durée de la période en jours, jusqu'à aujourd'hui (1 à 30, 7 par défaut)." } } },
  },
  {
    name: "ld_facebook_publications",
    description: "Dernières publications de la Page Facebook Little Dream : date, texte, lien, réactions, commentaires, partages.",
    inputSchema: { type: "object", properties: { nombre: { type: "integer", description: "Nombre de publications (1 à 12, 8 par défaut)." } } },
  },
  {
    name: "jarvis_transcrire",
    description: "Transcrit en texte un court enregistrement vocal (Whisper). Réservé à l'appli Jarvis.",
    inputSchema: { type: "object", properties: { audio: { type: "string", description: "Enregistrement en base64 (webm, ogg, mp4 ou wav), une minute au plus." }, langue: { type: "string", description: "fr (par défaut), en ou nl." } }, required: ["audio"] },
  },
  {
    name: "jarvis_voix",
    description: "Lit un court texte avec une voix française et renvoie l'audio MP3 en base64 (MeloTTS). Réservé à l'appli Jarvis.",
    inputSchema: { type: "object", properties: { texte: { type: "string", description: "Texte à lire, 600 caractères au plus." } }, required: ["texte"] },
  },
].map((t) => ({ ...t, annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: !VOICE_TOOLS.has(t.name) } }));

function safeEqual(a, b) {
  a = String(a || ""); b = String(b || "");
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function rpcResult(id, result) { return { jsonrpc: "2.0", id, result }; }
function rpcError(id, code, message) { return { jsonrpc: "2.0", id: id ?? null, error: { code, message } }; }
const clamp = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

/* ---------- API Graph ---------- */

function graph(env) {
  const version = /^v\d+\.\d+$/.test(env.META_GRAPH_VERSION || "") ? env.META_GRAPH_VERSION : "v25.0";
  return async function get(path, params = {}) {
    const qs = new URLSearchParams({ ...params, access_token: env.META_PAGE_TOKEN });
    const res = await fetch(`https://graph.facebook.com/${version}/${path}?${qs}`);
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.error) {
      const e = body.error || {};
      throw new Error(e.message ? `${e.message}${e.code ? " (code " + e.code + ")" : ""}` : `Meta a répondu ${res.status}`);
    }
    return body;
  };
}

async function accounts(get) {
  // Avec un jeton de Page, /me est la Page elle-même.
  const me = await get("me", { fields: "id,name,followers_count,fan_count,instagram_business_account{id,username,followers_count,media_count}" });
  return { page: me, ig: me.instagram_business_account || null };
}

function periods(days) {
  const until = Math.floor(Date.now() / 1000);
  return { current: { since: until - days * DAY, until }, previous: { since: until - 2 * days * DAY, until: until - days * DAY } };
}

// Une métrique : la valeur totale (total_value) ou la somme des valeurs du jour.
function readMetric(body) {
  const d = body?.data?.[0];
  if (!d) return null;
  if (d.total_value && typeof d.total_value.value === "number") return d.total_value.value;
  const values = (d.values || []).map((v) => v.value).filter((v) => typeof v === "number");
  return values.length ? values.reduce((a, b) => a + b, 0) : null;
}

async function metricSet(get, node, metrics, range, extra) {
  const out = {};
  await Promise.all(metrics.map(async (metric) => {
    try {
      out[metric] = readMetric(await get(`${node}/insights`, { metric, period: "day", since: String(range.since), until: String(range.until), ...extra }));
    } catch (err) {
      out[metric] = { erreur: err.message };
    }
  }));
  return out;
}

const dateOf = (s) => new Date(s * 1000).toISOString().slice(0, 10);

async function runVoice(name, args, env) {
  if (!env.AI || typeof env.AI.run !== "function") throw new Error("La voix n'est pas disponible sur le worker (Workers AI).");
  if (name === "jarvis_transcrire") {
    const audio = String(args.audio || "").replace(/^data:[^,]*,/, "").replace(/\s+/g, "");
    if (audio.length < 1000) throw new Error("Je n'ai rien entendu : parle un peu plus longtemps.");
    if (audio.length > MAX_AUDIO_B64) throw new Error("Message trop long : une minute au plus.");
    if (!/^[A-Za-z0-9+/]+=*$/.test(audio)) throw new Error("Audio illisible.");
    const language = ["en", "nl"].includes(args.langue) ? args.langue : "fr";
    const result = await env.AI.run(LISTEN_MODEL, { audio, language, task: "transcribe", vad_filter: true });
    const text = String(result?.text || "").trim();
    if (!text) throw new Error("Je n'ai pas compris : réessaie.");
    return { texte: text.slice(0, 4000) };
  }
  const text = String(args.texte || "").replace(/[*#_`>]/g, "").replace(/\s+/g, " ").trim().slice(0, 600);
  if (!text) throw new Error("Rien à lire.");
  const result = await env.AI.run(SPEAK_MODEL, { prompt: text, lang: "fr" });
  const audio = typeof result?.audio === "string" ? result.audio : "";
  if (!audio) throw new Error("Voix indisponible pour l'instant.");
  return { mime: "audio/mpeg", audio };
}

async function runTool(name, args, env) {
  if (VOICE_TOOLS.has(name)) return runVoice(name, args, env);
  const get = graph(env);
  if (name === "ld_verifier_connexion") {
    const { page, ig } = await accounts(get);
    return {
      page: { nom: page.name, abonnes: page.followers_count ?? page.fan_count ?? null },
      instagram: ig ? { utilisateur: ig.username, abonnes: ig.followers_count ?? null, publications: ig.media_count ?? null } : "Aucun compte Instagram professionnel relié à cette Page",
    };
  }
  if (name === "ld_instagram_compte") {
    const days = clamp(args.jours, 1, 30, 7);
    const { ig } = await accounts(get);
    if (!ig) throw new Error("Aucun compte Instagram professionnel n'est relié à la Page Facebook.");
    const p = periods(days);
    const [current, previous] = await Promise.all([
      metricSet(get, ig.id, IG_METRICS, p.current, { metric_type: "total_value" }),
      metricSet(get, ig.id, IG_METRICS, p.previous, { metric_type: "total_value" }),
    ]);
    return {
      compte: ig.username, abonnes: ig.followers_count ?? null, publications: ig.media_count ?? null,
      periode: { du: dateOf(p.current.since), au: dateOf(p.current.until), jours: days, chiffres: current },
      periode_precedente: { du: dateOf(p.previous.since), au: dateOf(p.previous.until), chiffres: previous },
      note: "Certaines métriques ne sont disponibles qu'à partir de 100 abonnés ; Meta garde ces données 90 jours.",
    };
  }
  if (name === "ld_instagram_publications") {
    const n = clamp(args.nombre, 1, 12, 8);
    const { ig } = await accounts(get);
    if (!ig) throw new Error("Aucun compte Instagram professionnel n'est relié à la Page Facebook.");
    const media = await get(`${ig.id}/media`, { fields: "id,caption,media_type,media_product_type,timestamp,permalink,like_count,comments_count", limit: String(n) });
    const items = await Promise.all((media.data || []).slice(0, n).map(async (m) => {
      let stats = null, erreur = null;
      for (const metric of IG_MEDIA_METRICS) {
        try {
          const body = await get(`${m.id}/insights`, { metric });
          stats = Object.fromEntries((body.data || []).map((d) => [d.name, readMetric({ data: [d] })]));
          break;
        } catch (err) { erreur = err.message; }
      }
      return {
        date: m.timestamp, type: m.media_product_type || m.media_type, lien: m.permalink,
        legende: String(m.caption || "").slice(0, 300), jaime: m.like_count ?? null, commentaires: m.comments_count ?? null,
        statistiques: stats || { erreur },
      };
    }));
    return { compte: ig.username, publications: items };
  }
  if (name === "ld_facebook_page") {
    const days = clamp(args.jours, 1, 30, 7);
    const { page } = await accounts(get);
    const p = periods(days);
    const [current, previous] = await Promise.all([
      metricSet(get, page.id, FB_METRICS, p.current),
      metricSet(get, page.id, FB_METRICS, p.previous),
    ]);
    return {
      page: page.name, abonnes: page.followers_count ?? page.fan_count ?? null,
      periode: { du: dateOf(p.current.since), au: dateOf(p.current.until), jours: days, chiffres: current },
      periode_precedente: { du: dateOf(p.previous.since), au: dateOf(p.previous.until), chiffres: previous },
    };
  }
  if (name === "ld_facebook_publications") {
    const n = clamp(args.nombre, 1, 12, 8);
    const { page } = await accounts(get);
    const posts = await get(`${page.id}/posts`, { fields: "id,message,created_time,permalink_url,shares,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)", limit: String(n) });
    return {
      page: page.name,
      publications: (posts.data || []).slice(0, n).map((x) => ({
        date: x.created_time, lien: x.permalink_url, texte: String(x.message || "").slice(0, 300),
        reactions: x.reactions?.summary?.total_count ?? null, commentaires: x.comments?.summary?.total_count ?? null, partages: x.shares?.count ?? 0,
      })),
    };
  }
  throw new Error("Outil inconnu : " + name);
}

/* ---------- Protocole ---------- */

async function handleMessage(msg, env) {
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return rpcError(msg?.id, -32600, "Requête invalide");
  const isNotification = msg.id === undefined || msg.id === null;
  if (isNotification) return null;
  const { id, method, params = {} } = msg;
  if (method === "initialize") {
    const asked = String(params.protocolVersion || "");
    return rpcResult(id, {
      protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "little-dream-stats", title: "Little Dream Stats", version: "1.0.0" },
      instructions: "Statistiques Facebook et Instagram de Little Dream Photography, en lecture seule.",
    });
  }
  if (method === "ping") return rpcResult(id, {});
  if (method === "tools/list") return rpcResult(id, { tools: TOOLS });
  if (method === "tools/call") {
    const tool = TOOLS.find((t) => t.name === params.name);
    if (!tool) return rpcError(id, -32602, "Outil inconnu : " + params.name);
    if (!env.META_PAGE_TOKEN && !VOICE_TOOLS.has(tool.name)) return rpcResult(id, { isError: true, content: [{ type: "text", text: "Le jeton Meta (META_PAGE_TOKEN) n'est pas configuré sur le worker." }] });
    try {
      const data = await runTool(tool.name, params.arguments || {}, env);
      return rpcResult(id, { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data });
    } catch (err) {
      return rpcResult(id, { isError: true, content: [{ type: "text", text: (VOICE_TOOLS.has(tool.name) ? "" : "Meta : ") + err.message }] });
    }
  }
  return rpcError(id, -32601, "Méthode inconnue : " + method);
}

export async function handleJarvisMcp(request, env, path) {
  const token = path.slice("/mcp/".length);
  if (!env.JARVIS_MCP_TOKEN || !safeEqual(token, env.JARVIS_MCP_TOKEN)) return new Response("Not found", { status: 404 });
  if (request.method === "DELETE") return new Response(null, { status: 204 });
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
  const body = await request.json().catch(() => undefined);
  if (body === undefined) return Response.json(rpcError(null, -32700, "JSON invalide"), { status: 400 });
  const batch = Array.isArray(body);
  const replies = (await Promise.all((batch ? body : [body]).map((m) => handleMessage(m, env)))).filter(Boolean);
  if (!replies.length) return new Response(null, { status: 202 });
  return Response.json(batch ? replies : replies[0]);
}

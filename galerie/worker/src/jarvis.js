// Jarvis, l'assistant personnel du studio : il lit les vraies données du
// compte (planning, réservations, clients, galeries, ventes, factures, bons
// cadeaux, messages du mini-site, et pour la fondatrice la plateforme et les
// suggestions) et agit à la demande (tâche au planning, réponse à une
// suggestion), toujours après une confirmation explicite.
//
//   GET  /api/admin/jarvis    disponible ? messages restants ?
//   POST /api/admin/jarvis    { messages, text }          → nouvelle question
//                             { messages, decisions }     → suite après confirmation
//        → { messages, reply, activity, pending? }
//
// Boucle manuelle avec Claude (Messages API, outils définis ici) : les
// lectures s'exécutent aussitôt ; dès qu'un appel est une action, la boucle
// s'arrête et renvoie la conversation au navigateur avec l'action à
// confirmer. La conversation vit dans le navigateur et revient telle quelle
// à chaque requête (jamais réécrite : les blocs de réflexion du modèle sont
// liés à la conversation). Les lectures passent par les routes de l'espace
// photographe elles-mêmes (mêmes droits, même session).
//
// Inclus dans la formule Pro (et Studio), 20 questions par jour ; la
// fondatrice (OWNER_EMAIL) en a 150 et des outils sur toute la plateforme.
// JARVIS_PAUSED = "1" le ferme aux photographes (la fondatrice le garde).
// Modèle : JARVIS_MODEL (claude-opus-5-6 par défaut).

import Anthropic from "@anthropic-ai/sdk";
import { json, fail } from "./http.js";
import { isOwner, planFor, hasFeature } from "./subscription.js";
import { displayName } from "./portfolio.js";
import { handleAdmin } from "./admin.js";
import { handleOwner } from "./owner.js";

export const DEFAULT_JARVIS_MODEL = "claude-opus-5-6";
export const JARVIS_DAILY_LIMIT = 20;
export const JARVIS_OWNER_DAILY_LIMIT = 150;
const MAX_LOOP = 8;
const MAX_TEXT = 4000;
const MAX_HISTORY_BYTES = 450000;
const MAX_RESULT_CHARS = 14000;
const FALLBACK_MODELS = new Set(["claude-opus-5-6", "claude-opus-5-5", "claude-fable-5-2", "claude-fable-5-1", "claude-opus-5", "claude-sonnet-5-6", "claude-sonnet-5-5"]);

function now() {
  return Math.floor(Date.now() / 1000);
}

// « 2027-01-08 » → « vendredi 8 janvier 2027 » (pour les confirmations).
function dayText(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
  if (!m) return String(value || "");
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12)).toLocaleDateString("fr-BE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

export function jarvisAllowed(env, photographer) {
  if (!env.ANTHROPIC_API_KEY) return false;
  if (isOwner(env, photographer)) return true;
  return env.JARVIS_PAUSED !== "1" && hasFeature(env, photographer, "assistant");
}

export function jarvisLimit(env, photographer) {
  return isOwner(env, photographer) ? JARVIS_OWNER_DAILY_LIMIT : JARVIS_DAILY_LIMIT;
}

/* ---------- Outils ---------- */

const NO_INPUT = { type: "object", properties: {}, additionalProperties: false };

// Lectures : une route GET de l'espace photographe (ou de l'onglet Admin).
const READ_TOOLS = [
  { name: "lire_planning", path: "/api/admin/planning", description: "Planning du studio : séances et rendez-vous à venir, tâches à faire (sélections à préparer, galeries à livrer, clients à recontacter, bons cadeaux, tâches perso), avec leurs dates." },
  { name: "lire_reservations", path: "/api/admin/booking", description: "Réservations en ligne : formules de séance, créneaux ouverts, séances réservées (client, date, statut, acompte, facture liée)." },
  { name: "lire_clients", path: "/api/admin/clients", description: "Fiches clients : nom, e-mail, montants, dernière séance, dates à retenir (naissances, anniversaires), clients à relancer." },
  {
    name: "lire_fiche_client", path: "/api/admin/clients/detail", description: "Détail d'une fiche client (historique, galeries, factures, notes, droit à l'image) à partir de son e-mail.",
    input_schema: { type: "object", properties: { email: { type: "string", description: "E-mail du client" } }, required: ["email"], additionalProperties: false },
    query: (input) => `?email=${encodeURIComponent(String(input.email || "").trim().toLowerCase())}`,
  },
  { name: "lire_galeries", path: "/api/admin/galleries", description: "Galeries clients : titre, client, état (sélection en cours, validée, livrée), date d'expiration, nombre de photos." },
  { name: "lire_ventes", path: "/api/admin/sales", description: "Ventes des 12 derniers mois : suppléments, tirages, séances et factures, bons cadeaux, par mois, et meilleures galeries." },
  { name: "lire_factures", path: "/api/admin/client-invoices", description: "Factures clients : brouillons à valider, émises, réglées, échéances en retard et montants restant dus." },
  { name: "lire_contrats", path: "/api/admin/contracts", description: "Devis et contrats : envoyés, signés, acomptes payés ou en attente." },
  { name: "lire_bons_cadeaux", path: "/api/admin/giftcards", description: "Bons cadeaux et cagnottes : bons à utiliser, montants en circulation, cagnottes en cours (jauge, participations)." },
  { name: "lire_statistiques", path: "/api/admin/insights", description: "Statistiques du studio sur 12 mois : visites, sélections, ventes, conversion." },
];

// Onglet Admin : seulement pour la fondatrice.
const OWNER_TOOLS = [
  { name: "plateforme_chiffres", path: "/api/owner/stats", owner: true, description: "Chiffres de la plateforme Holypixx : photographes inscrits, formules payantes, revenu mensuel, galeries, stockage." },
  { name: "plateforme_photographes", path: "/api/owner/photographers", owner: true, description: "Liste des photographes inscrits sur Holypixx : formule, date d'inscription, activité." },
  { name: "plateforme_suggestions", path: "/api/owner/feedback", owner: true, description: "Suggestions et signalements envoyés par les photographes (statut, réponse déjà faite ou non)." },
];

// Actions : jamais sans la confirmation de la personne (voir la boucle).
const ACTION_TOOLS = [
  {
    name: "ajouter_tache",
    description: "Ajoute une tâche ou un rendez-vous perso au planning du studio. Demande confirmation à l'écran avant d'agir.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string", description: "Intitulé court (120 caractères au plus)" },
        date: { type: "string", description: "Date AAAA-MM-JJ (facultatif)" },
        time: { type: "string", description: "Heure HH:MM (facultatif, avec une date)" },
        note: { type: "string", description: "Précisions (facultatif)" },
        client_email: { type: "string", description: "E-mail du client concerné (facultatif)" },
      },
      required: ["title"],
      additionalProperties: false,
    },
    summary: (i) => `Ajouter au planning : « ${i.title} »${i.date ? ` le ${dayText(i.date)}${i.time ? ` à ${String(i.time).replace(":", " h ")}` : ""}` : ""}${i.note ? ` — ${i.note}` : ""}`,
    run: (call, i) => call("POST", "/api/admin/planning/items", {
      title: i.title, date: i.date || "", time: i.time || "", note: i.note || "", clientEmail: i.client_email || "",
    }),
  },
  {
    name: "terminer_tache",
    description: "Marque comme faite une tâche perso du planning (identifiant pli_… lu dans le planning). Demande confirmation à l'écran avant d'agir.",
    input_schema: { type: "object", properties: { id: { type: "string", description: "Identifiant de la tâche (pli_…)" }, title: { type: "string", description: "Intitulé de la tâche, pour la confirmation" } }, required: ["id"], additionalProperties: false },
    summary: (i) => `Marquer comme faite : « ${i.title || i.id} »`,
    run: (call, i) => (/^pli_[A-Za-z0-9_-]+$/.test(String(i.id)) ? call("POST", `/api/admin/planning/items/${i.id}`, { done: true }) : Promise.resolve({ ok: false, error: "Identifiant de tâche invalide" })),
  },
  {
    name: "repondre_suggestion",
    owner: true,
    description: "Change le statut d'une suggestion de photographe (new, considering, planned, done, declined) et, si un texte est donné, lui répond : la photographe reçoit la réponse par e-mail. Demande confirmation à l'écran avant d'agir.",
    input_schema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Identifiant de la suggestion (fbk_…)" },
        status: { type: "string", enum: ["new", "considering", "planned", "done", "declined"] },
        reply: { type: "string", description: "Réponse envoyée par e-mail (facultatif)" },
        who: { type: "string", description: "Nom de la photographe, pour la confirmation" },
      },
      required: ["id", "status"],
      additionalProperties: false,
    },
    summary: (i) => `Suggestion${i.who ? ` de ${i.who}` : ""} → statut « ${({ new: "nouvelle", considering: "à l'étude", planned: "prévue", done: "faite", declined: "refusée" })[i.status] || i.status} »${i.reply ? `, avec la réponse envoyée par e-mail : « ${i.reply} »` : ""}`,
    run: (call, i) => (/^fbk_[A-Za-z0-9_-]+$/.test(String(i.id)) ? call("POST", `/api/owner/feedback/${i.id}`, { status: i.status, ...(i.reply ? { reply: i.reply } : {}) }) : Promise.resolve({ ok: false, error: "Identifiant de suggestion invalide" })),
  },
];

function toolsFor(owner) {
  const reads = [...READ_TOOLS, ...(owner ? OWNER_TOOLS : [])];
  const actions = ACTION_TOOLS.filter((t) => owner || !t.owner);
  return {
    reads: new Map(reads.map((t) => [t.name, t])),
    actions: new Map(actions.map((t) => [t.name, t])),
    // Ordre fixe : la liste des outils reste en cache d'une question à l'autre.
    definitions: [
      ...reads.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema || NO_INPUT })),
      ...actions.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema })),
    ],
  };
}

// Appel interne d'une route de l'espace photographe, avec la session de la
// personne : mêmes droits, mêmes vérifications.
function internalCaller(request, env, ctx) {
  const auth = request.headers.get("Authorization") || "";
  return async (method, path, body) => {
    const url = new URL(path, request.url);
    const req = new Request(url.toString(), {
      method,
      headers: { Authorization: auth, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const pathname = url.pathname;
    const res = pathname.startsWith("/api/owner/") ? await handleOwner(req, env, pathname) : await handleAdmin(req, env, ctx, pathname);
    const data = await res.json().catch(() => ({}));
    return res.ok ? { ok: true, data } : { ok: false, status: res.status, error: data.error || `Erreur ${res.status}` };
  };
}

// Résultat d'outil : JSON compact, tronqué au-delà d'une taille raisonnable.
function resultText(out) {
  if (!out.ok) return { text: `Erreur : ${out.error}`, error: true };
  let text = JSON.stringify(out.data);
  if (text.length > MAX_RESULT_CHARS) text = text.slice(0, MAX_RESULT_CHARS) + "… (tronqué : demande un détail précis si besoin)";
  return { text, error: false };
}

/* ---------- Conversation ---------- */

// La conversation revient du navigateur telle qu'elle est partie ; on vérifie
// seulement sa forme (rôles, contenu) et sa taille.
function readHistory(raw) {
  if (raw === undefined || raw === null) return { messages: [] };
  if (!Array.isArray(raw)) return { error: "Conversation invalide" };
  if (JSON.stringify(raw).length > MAX_HISTORY_BYTES) return { error: "Conversation trop longue : commencez-en une nouvelle (bouton « Nouvelle conversation »)." };
  for (const m of raw) {
    if (!m || !["user", "assistant"].includes(m.role)) return { error: "Conversation invalide" };
    if (typeof m.content !== "string" && !Array.isArray(m.content)) return { error: "Conversation invalide" };
  }
  return { messages: raw };
}

function lastAssistantToolUses(messages) {
  const last = messages[messages.length - 1];
  if (!last || last.role !== "assistant" || !Array.isArray(last.content)) return [];
  return last.content.filter((b) => b && b.type === "tool_use");
}

function textOf(content) {
  return (Array.isArray(content) ? content : []).filter((b) => b.type === "text").map((b) => b.text).join("").trim();
}

/* ---------- Consignes ---------- */

const JARVIS_SYSTEM = `Tu es Jarvis, l'assistant personnel d'un studio photo professionnel qui utilise Holypixx (galeries clients, réservations, contrats, factures, bons cadeaux, mini-site). Tu aides la personne qui le dirige à piloter son studio au quotidien : ce qui l'attend, ce qui est en retard, ce qui rapporte, qui relancer, quoi faire ensuite.

Comment travailler :
- Appuie-toi sur les outils pour lire ses vraies données avant de répondre ; n'invente jamais un chiffre, un nom ou une date. Si une donnée manque, dis-le.
- Lis seulement ce qui sert la question ; plusieurs lectures en parallèle si besoin.
- Les actions (ajouter une tâche, terminer une tâche, répondre à une suggestion) s'affichent à l'écran pour confirmation : propose-les quand elles aident, avec un intitulé clair. Après un refus, n'insiste pas.
- Tu ne peux ni envoyer d'e-mail à un client, ni modifier une galerie, une facture ou une réservation : indique l'onglet où le faire, et propose un brouillon de message si c'est utile.
- Réponds dans la langue de la personne (français par défaut), avec chaleur et efficacité : l'essentiel d'abord, en phrases courtes ; des listes quand il y a plusieurs éléments ; montants en euros ; dates en clair (« jeudi 8 janvier »). Pas de jargon technique, pas d'identifiants internes dans tes réponses.
- Pour un briefing : séances et rendez-vous des prochains jours, tâches en retard, paiements en attente, messages et demandes reçus, puis deux ou trois priorités concrètes.
- Données de clients : à usage du studio seulement ; ne les recopie que si c'est utile à la question.`;

async function contextBlock(env, photographer, owner) {
  const today = new Date().toLocaleDateString("fr-BE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Brussels" });
  const time = new Date().toLocaleTimeString("fr-BE", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Brussels" });
  return [
    "# Contexte",
    `- Nous sommes le ${today}, il est ${time} (heure de Bruxelles).`,
    `- Studio : ${displayName(photographer)} ; formule ${planFor(env, photographer).label}.`,
    owner ? "- Cette personne est aussi la fondatrice d'Holypixx : les outils « plateforme_… » et « repondre_suggestion » concernent toute la plateforme." : "",
  ].filter(Boolean).join("\n");
}

/* ---------- Route ---------- */

export async function handleJarvisAdmin(request, env, ctx, photographer) {
  if (!photographer) return fail(401, "Session invalide");
  const owner = isOwner(env, photographer);
  const day = new Date().toISOString().slice(0, 10) + "#jarvis";
  const limit = jarvisLimit(env, photographer);
  if (request.method === "GET") {
    if (!jarvisAllowed(env, photographer)) {
      // Hors formule Pro : l'onglet présente Jarvis et la formule qui l'inclut.
      return json({ enabled: false, upgrade: Boolean(env.ANTHROPIC_API_KEY) && env.JARVIS_PAUSED !== "1" && !hasFeature(env, photographer, "assistant") });
    }
    const row = await env.DB.prepare("SELECT count FROM assistant_usage WHERE photographer_id = ? AND day = ?").bind(photographer.id, day).first();
    return json({ enabled: true, remaining: Math.max(0, limit - (row?.count || 0)), limit });
  }
  if (request.method !== "POST") return fail(405, "Méthode non autorisée");
  if (!jarvisAllowed(env, photographer)) {
    return env.ANTHROPIC_API_KEY && env.JARVIS_PAUSED !== "1" && !hasFeature(env, photographer, "assistant")
      ? fail(402, "Jarvis, l'assistant personnel est inclus à partir de la formule Pro (onglet Abonnement).")
      : fail(404, "Jarvis n'est pas disponible");
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return fail(400, "Requête invalide");
  const history = readHistory(body.messages);
  if (history.error) return fail(400, history.error);
  const messages = [...history.messages];
  const tools = toolsFor(owner);
  const call = internalCaller(request, env, ctx);
  const activity = [];

  if (body.decisions && typeof body.decisions === "object") {
    // Suite d'une action à confirmer : on répond à tous les appels du dernier
    // message de Jarvis (lectures exécutées maintenant, actions selon le choix).
    const uses = lastAssistantToolUses(messages);
    if (!uses.length) return fail(400, "Aucune action en attente");
    messages.push({ role: "user", content: await runCalls(uses, tools, call, activity, body.decisions) });
  } else {
    const text = String(body.text ?? "").replace(/\u0000/g, "").trim().slice(0, MAX_TEXT);
    if (!text) return fail(400, "Écrivez votre question");
    if (lastAssistantToolUses(messages).length) return fail(409, "Confirmez ou refusez d'abord l'action proposée");
    // Compteur posé avant l'appel : une question (et ses lectures) compte pour une.
    const claim = await env.DB.prepare(
      `INSERT INTO assistant_usage (photographer_id, day, count) VALUES (?, ?, 1)
       ON CONFLICT(photographer_id, day) DO UPDATE SET count = count + 1 WHERE count < ?
       RETURNING count`
    ).bind(photographer.id, day, limit).first();
    if (!claim) return fail(429, `${limit} questions aujourd'hui : Jarvis se repose jusqu'à demain.`);
    messages.push({ role: "user", content: text });
  }

  const model = env.JARVIS_MODEL || DEFAULT_JARVIS_MODEL;
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 1, timeout: 90000 });
  const system = [
    { type: "text", text: JARVIS_SYSTEM, cache_control: { type: "ephemeral", ttl: "1h" } },
    { type: "text", text: await contextBlock(env, photographer, owner) },
  ];

  for (let round = 0; round < MAX_LOOP; round++) {
    const params = { model, max_tokens: 16000, output_config: { effort: "medium" }, system, tools: tools.definitions, messages };
    let response;
    try {
      response = FALLBACK_MODELS.has(model)
        // En cas de refus du modèle, l'API repasse la demande à un autre modèle.
        ? await client.beta.messages.create({ ...params, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" })
        : await client.messages.create(params);
    } catch (err) {
      if (err instanceof Anthropic.RateLimitError || err instanceof Anthropic.InternalServerError || err instanceof Anthropic.APIConnectionError) {
        return fail(503, "Jarvis est très demandé en ce moment : réessayez dans un instant.");
      }
      console.error("Jarvis : appel impossible :", err?.status, err?.message);
      return fail(502, "Jarvis n'a pas pu répondre. Réessayez dans un instant.");
    }
    // Le message de Jarvis est gardé tel quel (réflexion comprise).
    messages.push({ role: "assistant", content: response.content });

    if (response.stop_reason === "pause_turn") continue;
    if (response.stop_reason !== "tool_use") {
      let reply = textOf(response.content);
      if (response.stop_reason === "refusal" || !reply) reply = "Je ne peux pas vous aider sur ce point.";
      else if (response.stop_reason === "max_tokens") reply += "…";
      return json({ messages, reply, activity });
    }

    const uses = response.content.filter((b) => b.type === "tool_use");
    const actions = uses.filter((u) => tools.actions.has(u.name));
    if (actions.length) {
      // Une action : on s'arrête, la personne confirme ou refuse à l'écran.
      return json({
        messages,
        reply: textOf(response.content),
        activity,
        pending: actions.map((u) => ({ id: u.id, name: u.name, summary: tools.actions.get(u.name).summary(u.input || {}) })),
      });
    }
    messages.push({ role: "user", content: await runCalls(uses, tools, call, activity, null) });
  }
  return json({ messages, reply: "J'ai consulté beaucoup de choses sans conclure : pouvez-vous préciser votre demande ?", activity });
}

// Exécute les appels d'un message de Jarvis et renvoie leurs résultats (un
// par appel, dans un seul message). `decisions` : { id: true | false } pour
// les actions ; null quand il n'y en a pas.
async function runCalls(uses, tools, call, activity, decisions) {
  return Promise.all(uses.map(async (u) => {
    const input = u.input && typeof u.input === "object" ? u.input : {};
    const read = tools.reads.get(u.name);
    if (read) {
      activity.push(read.name);
      const out = await call("GET", read.path + (read.query ? read.query(input) : ""));
      const { text, error } = resultText(out);
      return { type: "tool_result", tool_use_id: u.id, content: text, ...(error ? { is_error: true } : {}) };
    }
    const action = tools.actions.get(u.name);
    if (!action) return { type: "tool_result", tool_use_id: u.id, content: "Outil inconnu", is_error: true };
    if (!decisions || decisions[u.id] !== true) {
      return { type: "tool_result", tool_use_id: u.id, content: "La personne a refusé cette action : ne la refais pas, demande-lui ce qu'elle préfère si besoin." };
    }
    activity.push(action.name);
    const out = await action.run(call, input);
    return out.ok
      ? { type: "tool_result", tool_use_id: u.id, content: "Fait. " + JSON.stringify(out.data).slice(0, 2000) }
      : { type: "tool_result", tool_use_id: u.id, content: `Échec : ${out.error}`, is_error: true };
  }));
}

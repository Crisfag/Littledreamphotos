// Connecteur MCP privé de Jarvis (statistiques Meta de Little Dream), sans
// réseau : une fausse API Graph répond. Adresse protégée par le jeton,
// poignée de main MCP, liste des outils (lecture seule), statistiques
// Instagram et Facebook sur deux périodes, métrique retirée par Meta qui
// n'empêche pas les autres, publications, erreurs de Meta rendues lisibles.
//
//   node tests/jarvismcp.test.mjs

import worker from "../src/index.js";

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined ? "  — " + detail : ""}`);
}

const aiCalls = [];
const r2 = new Map();
const TILES = { async put(k, v, o) { r2.set(k, { v, o }); }, async get(k) { const x = r2.get(k); return x ? { body: x.v } : null; }, async delete(k) { r2.delete(k); } };
const igPosts = [];
const env = { AUTH_SECRET: "a", TOKEN_SECRET: "b", JARVIS_MCP_TOKEN: "jeton-secret-123", META_PAGE_TOKEN: "EAApage", META_PAGE_TOKEN_HOLYPIXX: "EAAholy", TILES, PUBLIC_API_ORIGIN: "https://galerie-protegee.example.workers.dev",
  AI: { async run(model, input) { aiCalls.push({ model, input }); return /whisper/.test(model) ? { text: " Fais-moi mon briefing. " } : { audio: "SUQzBAAAAAAA" }; } } };
const calls = [];
let pageWithoutIg = false;
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(String(url));
  if (init.method === "POST") for (const [k, v] of new URLSearchParams(String(init.body))) u.searchParams.set(k, v);
  if (u.hostname !== "graph.facebook.com") throw new Error("Appel inattendu : " + url);
  calls.push(u);
  const path = u.pathname.replace(/^\/v\d+\.\d+\//, "");
  const ok = (body) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  const bad = (message, code) => new Response(JSON.stringify({ error: { message, code } }), { status: 400 });
  if (u.searchParams.get("access_token") === "EAAholy") {
    if (path === "me") return ok({ id: "pageH", name: "Holypixx", instagram_business_account: { id: "igH", username: "holypixx.app", followers_count: 812, media_count: 40 } });
    if (path === "igH/insights") return ok({ data: [{ name: u.searchParams.get("metric"), total_value: { value: 77 } }] });
    if (path === "igH/media" && init.method === "POST") { igPosts.push(Object.fromEntries(u.searchParams)); return ok({ id: "c" + igPosts.length }); }
    if (/^c\d+$/.test(path)) return ok({ status_code: "FINISHED", id: path });
    if (path === "igH/media_publish") { igPosts.push({ publish: u.searchParams.get("creation_id") }); return ok({ id: "media99" }); }
    if (path === "media99") return ok({ permalink: "https://instagram.com/p/holy" });
    return bad("Unknown path " + path, 803);
  }
  if (u.searchParams.get("access_token") !== "EAApage") return bad("Invalid OAuth access token", 190);
  if (path === "me") return ok({ id: "page1", name: "Little Dream Photography", followers_count: 1520, instagram_business_account: pageWithoutIg ? undefined : { id: "ig1", username: "little_dream_photography", followers_count: 2310, media_count: 412 } });
  if (path === "ig1/insights") {
    const metric = u.searchParams.get("metric");
    if (metric === "follows_and_unfollows") return bad("(#100) metric[0] must be one of the following values: reach, views", 100);
    const older = Number(u.searchParams.get("until")) < Date.now() / 1000 - 86400;
    return ok({ data: [{ name: metric, period: "day", total_value: { value: older ? 100 : 150 } }] });
  }
  if (path === "page1/insights") {
    const metric = u.searchParams.get("metric");
    return ok({ data: [{ name: metric, period: "day", values: [{ value: 10 }, { value: 20 }, { value: 5 }] }] });
  }
  if (path === "ig1/media") return ok({ data: [
    { id: "m1", caption: "Séance naissance", media_type: "CAROUSEL_ALBUM", timestamp: "2026-12-20T18:00:00+0000", permalink: "https://instagram.com/p/1", like_count: 120, comments_count: 8 },
    { id: "m2", caption: "Mini-séances de Noël", media_type: "VIDEO", media_product_type: "REELS", timestamp: "2026-12-18T18:00:00+0000", permalink: "https://instagram.com/p/2", like_count: 300, comments_count: 22 },
  ] });
  if (path === "m1/insights" || path === "m2/insights") {
    const metric = u.searchParams.get("metric");
    if (path === "m1/insights" && metric.includes("views")) return bad("(#100) metric views not supported", 100);
    return ok({ data: metric.split(",").map((name) => ({ name, period: "lifetime", values: [{ value: 42 }] })) });
  }
  if (path === "page1/posts") return ok({ data: [{ id: "p1", message: "Nouvelles dates disponibles", created_time: "2026-12-19T10:00:00+0000", permalink_url: "https://facebook.com/p1", shares: { count: 3 }, reactions: { summary: { total_count: 57 } }, comments: { summary: { total_count: 4 } } }] });
  return bad("Unknown path " + path, 803);
};

async function mcp(body, token = "jeton-secret-123", method = "POST") {
  const req = new Request("https://galerie-protegee.example.workers.dev/mcp/" + token, {
    method, headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: method === "POST" ? JSON.stringify(body) : undefined,
  });
  const res = await worker.fetch(req, env, { waitUntil() {} });
  const text = await res.text();
  let parsed = null; try { parsed = text ? JSON.parse(text) : null; } catch (e) { parsed = text; }
  return { status: res.status, body: parsed, type: res.headers.get("content-type") };
}
const call = (name, args = {}, id = 9) => mcp({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });

/* ---------- Accès ---------- */
let r = await mcp({ jsonrpc: "2.0", id: 1, method: "tools/list" }, "mauvais-jeton");
check("mauvais jeton : 404, rien n'est révélé", r.status === 404 && calls.length === 0);
r = await mcp(null, "jeton-secret-123", "GET");
check("GET refusé (pas de flux serveur)", r.status === 405);

/* ---------- Poignée de main ---------- */
r = await mcp({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "claude-ai", version: "1" } } });
check("initialize : version du client reprise, outils annoncés", r.status === 200 && r.body.result.protocolVersion === "2025-06-18" && r.body.result.capabilities.tools && r.body.result.serverInfo.name === "little-dream-stats" && /json/.test(r.type));
r = await mcp({ jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "1999-01-01" } });
check("version inconnue : la plus récente est proposée", r.body.result.protocolVersion === "2025-06-18");
r = await mcp({ jsonrpc: "2.0", method: "notifications/initialized" });
check("notification : 202 sans corps", r.status === 202 && r.body === null);
r = await mcp({ jsonrpc: "2.0", id: 3, method: "tools/list" });
const names = r.body.result.tools.map((t) => t.name);
const writers = r.body.result.tools.filter((t) => t.annotations.readOnlyHint === false).map((t) => t.name).sort().join();
check("onze outils, seuls le dépôt d'image et la publication écrivent", names.length === 11 && writers === "ig_publier,jarvis_televerser_image" && names.includes("ld_instagram_compte"));
r = await mcp({ jsonrpc: "2.0", id: 4, method: "inconnu" });
check("méthode inconnue : erreur JSON-RPC", r.body.error.code === -32601);

/* ---------- Outils ---------- */
r = await call("ld_verifier_connexion");
const conn = r.body.result.structuredContent;
check("connexion : Page et compte Instagram relié", conn.page.nom === "Little Dream Photography" && conn.instagram.utilisateur === "little_dream_photography" && conn.instagram.abonnes === 2310);

calls.length = 0;
r = await call("ld_instagram_compte", { jours: 7 });
const ig = r.body.result.structuredContent;
check("Instagram : deux périodes de 7 jours, valeurs totales", ig.periode.jours === 7 && ig.periode.chiffres.reach === 150 && ig.periode_precedente.chiffres.reach === 100 && ig.abonnes === 2310);
check("une métrique retirée par Meta renvoie son erreur sans bloquer les autres", typeof ig.periode.chiffres.follows_and_unfollows.erreur === "string" && ig.periode.chiffres.views === 150);
const insightCall = calls.find((u) => u.pathname.endsWith("ig1/insights"));
check("requêtes Instagram : période du jour, total, dates since/until", insightCall.searchParams.get("metric_type") === "total_value" && insightCall.searchParams.get("period") === "day" && Number(insightCall.searchParams.get("until")) - Number(insightCall.searchParams.get("since")) === 7 * 86400);
r = await call("ld_instagram_compte", { jours: 400 });
check("durée bornée à 30 jours", r.body.result.structuredContent.periode.jours === 30);

r = await call("ld_instagram_publications", { nombre: 5 });
const posts = r.body.result.structuredContent.publications;
check("publications Instagram : chiffres de chaque publication, repli sans « views » si Meta refuse", posts.length === 2 && posts[0].statistiques.reach === 42 && posts[0].statistiques.views === undefined && posts[1].statistiques.views === 42 && posts[1].type === "REELS");

r = await call("ld_facebook_page", { jours: 14 });
const fb = r.body.result.structuredContent;
check("Page Facebook : somme des valeurs du jour, abonnés", fb.periode.chiffres.page_media_view === 35 && fb.abonnes === 1520 && fb.periode.jours === 14);

r = await call("ld_facebook_publications");
const fp = r.body.result.structuredContent.publications;
check("publications Facebook : réactions, commentaires, partages", fp[0].reactions === 57 && fp[0].commentaires === 4 && fp[0].partages === 3);

pageWithoutIg = true;
r = await call("ld_instagram_compte");
check("sans compte Instagram relié : message clair, isError", r.body.result.isError === true && /Instagram/.test(r.body.result.content[0].text));
pageWithoutIg = false;

const saved = env.META_PAGE_TOKEN; env.META_PAGE_TOKEN = "expiré";
r = await call("ld_verifier_connexion");
check("jeton refusé par Meta : erreur lisible", r.body.result.isError === true && /Invalid OAuth/.test(r.body.result.content[0].text));
env.META_PAGE_TOKEN = saved;

r = await mcp([{ jsonrpc: "2.0", id: 11, method: "ping" }, { jsonrpc: "2.0", method: "notifications/initialized" }, { jsonrpc: "2.0", id: 12, method: "tools/list" }]);
check("lot JSON-RPC : une réponse par requête, rien pour la notification", Array.isArray(r.body) && r.body.length === 2 && r.body[0].id === 11);

/* ---------- Voix ---------- */
r = await call("jarvis_transcrire", { audio: "A".repeat(4000), langue: "fr" });
check("transcription : Whisper en français, texte nettoyé", r.body.result.structuredContent.texte === "Fais-moi mon briefing." && aiCalls[0].model.includes("whisper") && aiCalls[0].input.language === "fr");
r = await call("jarvis_transcrire", { audio: "AAA" });
check("enregistrement trop court : message clair", r.body.result.isError === true && /rien entendu/.test(r.body.result.content[0].text));
r = await call("jarvis_transcrire", { audio: "A".repeat(1_500_000) });
check("enregistrement trop long : refusé", r.body.result.isError === true && /trop long/.test(r.body.result.content[0].text));
r = await call("jarvis_voix", { texte: "**Bonjour** Cris, voici ton briefing." });
check("voix : MP3 en base64, texte sans Markdown", r.body.result.structuredContent.audio === "SUQzBAAAAAAA" && aiCalls.at(-1).input.prompt === "Bonjour Cris, voici ton briefing.");
const savedTok = env.META_PAGE_TOKEN; delete env.META_PAGE_TOKEN;
r = await call("jarvis_voix", { texte: "Test" });
check("la voix marche même sans jeton Meta", !r.body.result.isError);
env.META_PAGE_TOKEN = savedTok;

/* ---------- Holypixx et Yuniid ---------- */
r = await call("ig_compte", { marque: "holypixx", jours: 7 });
check("stats Instagram Holypixx avec son propre jeton", r.body.result.structuredContent.marque === "holypixx" && r.body.result.structuredContent.periode.chiffres.reach === 77 && r.body.result.structuredContent.compte === "holypixx.app");
r = await call("ig_compte", { marque: "yuniid" });
check("Yuniid sans jeton : message clair", r.body.result.isError && /META_PAGE_TOKEN_YUNIID/.test(r.body.result.content[0].text));
r = await call("ig_publier", { marque: "littledream", images: ["x"], legende: "x" });
check("Little Dream : publication refusée par le serveur", r.body.result.isError && /lecture seule/.test(r.body.result.content[0].text));
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...new Array(400).fill(7)]).toString("base64");
r = await call("jarvis_televerser_image", { image: Buffer.from("PNGdata".repeat(60)).toString("base64") });
check("dépôt : autre chose qu'un JPEG refusé", r.body.result.isError && /JPEG/.test(r.body.result.content[0].text));
r = await call("jarvis_televerser_image", { image: jpeg });
const url1 = r.body.result.structuredContent.url;
check("dépôt : JPEG gardé dans R2, adresse publique aléatoire", /^https:\/\/galerie-protegee\.example\.workers\.dev\/jarvis-media\/[a-f0-9]{32}\.jpg$/.test(url1) && r2.size === 1);
const mediaRes = await worker.fetch(new Request(url1), env, { waitUntil() {} });
check("l'image est servie à Instagram (JPEG)", mediaRes.status === 200 && mediaRes.headers.get("content-type") === "image/jpeg");
const missing = await worker.fetch(new Request("https://galerie-protegee.example.workers.dev/jarvis-media/" + "0".repeat(32) + ".jpg"), env, { waitUntil() {} });
check("image inconnue : 404", missing.status === 404);
r = await call("ig_publier", { marque: "holypixx", images: ["https://ailleurs.example/photo.jpg"], legende: "x" });
check("publication : image venue d'ailleurs refusée", r.body.result.isError && /déposées/.test(r.body.result.content[0].text));
r = await call("ig_publier", { marque: "holypixx", images: [url1], legende: "Nouveau : Jarvis ✨" });
const pub = r.body.result.structuredContent;
check("publication d'une image : conteneur, publication, lien, image effacée", pub.publie && pub.lien === "https://instagram.com/p/holy" && igPosts[0].image_url === url1 && igPosts[0].caption === "Nouveau : Jarvis ✨" && igPosts[1].publish === "c1" && r2.size === 0);
igPosts.length = 0;
const u2 = (await call("jarvis_televerser_image", { image: jpeg })).body.result.structuredContent.url;
const u3 = (await call("jarvis_televerser_image", { image: jpeg })).body.result.structuredContent.url;
r = await call("ig_publier", { marque: "holypixx", images: [u2, u3], legende: "Carrousel" });
check("carrousel : deux éléments, conteneur CAROUSEL avec la légende, publié", r.body.result.structuredContent.publie && igPosts[0].is_carousel_item === "true" && igPosts[1].is_carousel_item === "true" && igPosts[2].media_type === "CAROUSEL" && igPosts[2].children === "c1,c2" && igPosts[2].caption === "Carrousel" && igPosts[3].publish === "c3");

const failed = checks.filter((c) => !c.ok);
console.log(failed.length ? `\n${failed.length} vérification(s) en échec.` : `\n${checks.length} vérifications, toutes passent.`);
process.exit(failed.length ? 1 : 0);

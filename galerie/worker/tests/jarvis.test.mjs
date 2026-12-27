// Jarvis sans réseau, sur une vraie base SQLite (schema.sql), avec un faux
// Claude qui joue un scénario : lecture du planning par les vraies routes
// de l'espace photographe, réponse ; action proposée (tâche au planning),
// mise en attente, confirmation puis exécution ; refus ; question bloquée tant
// qu'une action attend ; formule Pro (20 questions par jour, sans les outils
// de la plateforme), présentation de la formule ailleurs ; conversation
// renvoyée telle quelle (aucune réécriture de l'historique).
//
//   node tests/jarvis.test.mjs

import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { signToken } from "../src/auth.js";
import { handleAdmin } from "../src/admin.js";

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined ? "  — " + detail : ""}`);
}

function fakeD1(db) {
  const statement = (sql, args = []) => ({
    bind: (...values) => statement(sql, values),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
  });
  return { prepare: (sql) => statement(sql), batch: async (list) => { for (const st of list) await st.run(); } };
}
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const db = new DatabaseSync(":memory:");
db.exec(await readFile(join(root, "schema.sql"), "utf8"));
const env = { DB: fakeD1(db), AUTH_SECRET: "auth", TOKEN_SECRET: "secret", OWNER_EMAIL: "cris@x.be", ANTHROPIC_API_KEY: "sk-ant-test", PUBLIC_SITE_ORIGIN: "https://www.holypixx.com" };
const t = Math.floor(Date.now() / 1000);
db.prepare(`INSERT INTO photographers (id, email, password_hash, password_salt, created_at, studio_name, first_name, plan, plan_status)
            VALUES ('ph', 'cris@x.be', 'x', 'x', ?, 'Little Dream', 'Cris', 'pro', 'active')`).run(t);
db.prepare(`INSERT INTO photographers (id, email, password_hash, password_salt, created_at, studio_name, plan, plan_status)
            VALUES ('ph2', 'autre@x.be', 'x', 'x', ?, 'Autre', 'pro', 'active')`).run(t);
db.prepare(`INSERT INTO photographers (id, email, password_hash, password_salt, created_at, studio_name, plan, plan_status)
            VALUES ('ph3', 'essentiel@x.be', 'x', 'x', ?, 'Essentiel', 'essentiel', 'active')`).run(t);
const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
db.prepare("INSERT INTO planning_items (id, photographer_id, title, date, time, note, client_email, duration_min, starts_at, done_at, created_at) VALUES ('pli_rdv1', 'ph', 'Repérage au parc', ?, '10:00', '', '', 60, NULL, NULL, ?)").run(tomorrow, t);

// Faux Claude : chaque appel prend la réponse suivante du scénario et garde la requête.
const requests = [];
let script = [];
globalThis.fetch = async (url, init) => {
  if (!String(url).includes("api.anthropic.com")) throw new Error("Appel inattendu : " + url);
  const body = JSON.parse(init.body);
  requests.push(body);
  const next = script.shift();
  if (!next) throw new Error("Scénario épuisé");
  const message = { id: "msg_" + requests.length, type: "message", role: "assistant", model: body.model, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 10 }, ...next };
  return new Response(JSON.stringify(message), { status: 200, headers: { "content-type": "application/json", "request-id": "req_" + requests.length } });
};

const token = async (sub) => signToken(env.AUTH_SECRET, { typ: "photographer", sub, exp: t + 3600 });
async function jarvis(body, sub = "ph", method = "POST") {
  const req = new Request("https://w/api/admin/jarvis", {
    method,
    headers: { Authorization: `Bearer ${await token(sub)}`, "content-type": "application/json" },
    body: method === "POST" ? JSON.stringify(body) : undefined,
  });
  const res = await handleAdmin(req, env, { waitUntil() {} }, "/api/admin/jarvis");
  return { status: res.status, body: await res.json() };
}

/* ---------- Disponibilité ---------- */

let r = await jarvis(null, "ph", "GET");
check("fondatrice : Jarvis disponible, avec son quota du jour", r.body.enabled === true && r.body.remaining === 150);
r = await jarvis(null, "ph2", "GET");
check("photographe en formule Pro : Jarvis ouvert, 20 questions par jour", r.body.enabled === true && r.body.remaining === 20 && r.body.limit === 20);
r = await jarvis(null, "ph3", "GET");
check("formule Essentiel : pas ouvert, l'onglet présente la formule Pro", r.body.enabled === false && r.body.upgrade === true);
r = await jarvis({ text: "Bonjour" }, "ph3");
check("formule Essentiel : la question est refusée avec la formule qui l'inclut", r.status === 402 && /formule Pro/.test(r.body.error));
env.JARVIS_PAUSED = "1";
r = await jarvis(null, "ph2", "GET");
const paused = r.body.enabled === false && !r.body.upgrade;
r = await jarvis(null, "ph", "GET");
check("JARVIS_PAUSED coupe Jarvis aux photographes, pas à la fondatrice", paused && r.body.enabled === true);
delete env.JARVIS_PAUSED;

/* ---------- Lecture du planning, puis réponse ---------- */

script = [
  { content: [{ type: "text", text: "Je regarde votre planning." }, { type: "tool_use", id: "tu_1", name: "lire_planning", input: {} }], stop_reason: "tool_use" },
  { content: [{ type: "text", text: "Demain à 10 h : **repérage au parc**." }], stop_reason: "end_turn" },
];
r = await jarvis({ messages: [], text: "Qu'est-ce qui m'attend demain ?" });
check("réponse finale avec l'activité « planning »", r.status === 200 && r.body.reply.includes("repérage au parc") && r.body.activity.join() === "lire_planning", JSON.stringify(r.body).slice(0, 200));
const firstCall = requests[0];
check("Claude reçoit les outils (lectures, actions, outils de la fondatrice), les consignes en cache et la date du jour",
      firstCall.tools.some((x) => x.name === "lire_planning") && firstCall.tools.some((x) => x.name === "ajouter_tache") && firstCall.tools.some((x) => x.name === "plateforme_chiffres") &&
      firstCall.system[0].cache_control && /Nous sommes le/.test(firstCall.system[1].text) && firstCall.output_config.effort === "medium");
const toolResult = requests[1].messages[2].content[0];
check("le planning est lu par la vraie route de l'espace photographe (même session)",
      toolResult.type === "tool_result" && toolResult.tool_use_id === "tu_1" && toolResult.content.includes("Repérage au parc") && !toolResult.is_error, toolResult.content.slice(0, 120));
let conversation = r.body.messages;
check("conversation renvoyée : question, appel, résultat, réponse", conversation.length === 4 && conversation[1].content[1].type === "tool_use" && conversation[3].role === "assistant");

/* ---------- Action proposée : mise en attente, confirmée ---------- */

script = [
  { content: [{ type: "text", text: "Je vous propose de l'ajouter." }, { type: "tool_use", id: "tu_2", name: "ajouter_tache", input: { title: "Rappeler Léa pour l'album", date: tomorrow, time: "14:00" } }], stop_reason: "tool_use" },
];
r = await jarvis({ messages: conversation, text: "Ajoute-moi de rappeler Léa demain à 14 h." });
check("une action ne s'exécute pas : elle attend, avec un résumé clair",
      r.body.pending?.length === 1 && r.body.pending[0].name === "ajouter_tache" && /Rappeler Léa pour l'album/.test(r.body.pending[0].summary) && /14 h 00/.test(r.body.pending[0].summary) &&
      db.prepare("SELECT COUNT(*) AS n FROM planning_items WHERE title LIKE 'Rappeler%'").get().n === 0);
check("l'historique envoyé n'est jamais réécrit (le début est identique)", JSON.stringify(r.body.messages.slice(0, 4)) === JSON.stringify(conversation));
conversation = r.body.messages;
r = await jarvis({ messages: conversation, text: "Autre chose" });
check("tant que l'action attend, une nouvelle question est refusée", r.status === 409);

script = [{ content: [{ type: "text", text: "C'est noté dans votre planning." }], stop_reason: "end_turn" }];
r = await jarvis({ messages: conversation, decisions: { tu_2: true } });
const task = db.prepare("SELECT * FROM planning_items WHERE title = 'Rappeler Léa pour l''album'").get();
check("confirmée : la tâche est ajoutée au planning, Jarvis le dit", Boolean(task) && task.date === tomorrow && task.time === "14:00" && r.body.reply.includes("noté") && r.body.activity.includes("ajouter_tache"));
const confirmResult = requests[requests.length - 1].messages.at(-1).content[0];
check("le résultat de l'action est renvoyé à Claude", confirmResult.tool_use_id === "tu_2" && confirmResult.content.startsWith("Fait."));
conversation = r.body.messages;

/* ---------- Action refusée ---------- */

script = [
  { content: [{ type: "tool_use", id: "tu_3", name: "terminer_tache", input: { id: "pli_rdv1", title: "Repérage au parc" } }], stop_reason: "tool_use" },
  { content: [{ type: "text", text: "Très bien, je la laisse." }], stop_reason: "end_turn" },
];
r = await jarvis({ messages: conversation, text: "Le repérage est fait." });
check("terminer une tâche : à confirmer aussi", r.body.pending?.[0]?.name === "terminer_tache");
r = await jarvis({ messages: r.body.messages, decisions: { tu_3: false } });
check("refusée : rien ne change, Claude le sait", db.prepare("SELECT done_at FROM planning_items WHERE id = 'pli_rdv1'").get().done_at === null &&
      /refusé/.test(requests[requests.length - 1].messages.at(-1).content[0].content) && r.body.reply.includes("laisse"));

/* ---------- Garde-fous ---------- */

r = await jarvis({ messages: "pas une liste", text: "x" });
check("conversation mal formée : refusée", r.status === 400);
r = await jarvis({ messages: [], text: "   " });
check("question vide : refusée", r.status === 400);
r = await jarvis({ messages: [{ role: "user", content: "x".repeat(460000) }], text: "x" });
check("conversation trop longue : on propose d'en commencer une nouvelle", r.status === 400 && /nouvelle/.test(r.body.error));
script = [{ content: [], stop_reason: "refusal" }];
r = await jarvis({ messages: [], text: "Question hors sujet" });
check("refus du modèle : message poli, sans erreur", r.status === 200 && r.body.reply.length > 0);
db.prepare("UPDATE assistant_usage SET count = 150 WHERE photographer_id = 'ph'").run();
r = await jarvis({ messages: [], text: "Encore une ?" });
check("fondatrice : 150 questions par jour au plus", r.status === 429 && /^150 questions/.test(r.body.error));

/* ---------- Photographe en formule Pro ---------- */

script = [{ content: [{ type: "text", text: "Rien de prévu demain." }], stop_reason: "end_turn" }];
r = await jarvis({ messages: [], text: "Qu'est-ce qui m'attend demain ?" }, "ph2");
const proCall = requests.at(-1);
check("photographe Pro : réponse, sans les outils de la plateforme ni la mention de la fondatrice",
      r.status === 200 && proCall.tools.some((x) => x.name === "lire_planning") && proCall.tools.some((x) => x.name === "ajouter_tache") &&
      !proCall.tools.some((x) => /^plateforme_|repondre_suggestion/.test(x.name)) && !/fondatrice/.test(JSON.stringify(proCall.system)));
r = await jarvis(null, "ph2", "GET");
check("photographe Pro : la question est décomptée", r.body.remaining === 19);
db.prepare("UPDATE assistant_usage SET count = 20 WHERE photographer_id = 'ph2'").run();
r = await jarvis({ messages: [], text: "Encore une ?" }, "ph2");
check("photographe Pro : 20 questions par jour au plus", r.status === 429 && /^20 questions/.test(r.body.error));

const failed = checks.filter((c) => !c.ok);
console.log(failed.length ? `\n${failed.length} vérification(s) en échec.` : `\n${checks.length} vérifications, toutes passent.`);
process.exit(failed.length ? 1 : 0);

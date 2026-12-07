// Photos HD téléchargées : e-mail au photographe (une fois par galerie), en
// français, anglais ou néerlandais, et lecture du détail des téléchargements
// dans le journal d'accès. Sans réseau (base SQLite en mémoire).
//
//   node tests/hddownload.test.mjs

import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { buildHdDownloadedEmail } from "../src/notify.js";
import { downloadsOf } from "../src/delivery.js";

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined ? "  — " + detail : ""}`);
}

const p = { galleryTitle: "Séance Martin", clientName: "Léa Martin", how: "zip", fileCount: 48, adminUrl: "https://admin.test/#/g/martin" };
const fr = buildHdDownloadedEmail({ ...p, lang: "fr" });
const en = buildHdDownloadedEmail({ ...p, lang: "en" });
const nl = buildHdDownloadedEmail({ ...p, lang: "nl" });
check("français : sujet et ZIP de 48 fichiers", fr.subject === "Photos HD téléchargées : Séance Martin" && fr.text.includes("en ZIP (48 fichiers)") && fr.text.includes("Léa Martin"), fr.text.split("\n")[0]);
check("anglais, sans français", en.subject.startsWith("HD photos downloaded") && !/téléchargé|galerie|photos HD/.test(en.text), en.text.split("\n")[0]);
check("néerlandais", nl.subject.startsWith("HD-foto's gedownload") && nl.text.includes("als ZIP (48 bestanden)"), nl.text.split("\n")[0]);
check("une photo à l'unité", buildHdDownloadedEmail({ ...p, how: "file", fileCount: 1, lang: "fr" }).text.includes("une première photo HD, à l'unité"));
check("sans nom de client : « Votre client »", buildHdDownloadedEmail({ ...p, clientName: "", lang: "fr" }).text.startsWith("Votre client"));
check("titre échappé dans le HTML", buildHdDownloadedEmail({ ...p, galleryTitle: "<b>x</b>", lang: "fr" }).html.includes("&lt;b&gt;x"));
check("langue inconnue : français", buildHdDownloadedEmail({ ...p, lang: "de" }).subject.startsWith("Photos HD"));

const db = new DatabaseSync(":memory:");
db.exec(await readFile(join(dirname(fileURLToPath(import.meta.url)), "..", "schema.sql"), "utf8"));
const env = { DB: { prepare: (sql) => { const st = (args) => ({ bind: (...v) => st(v), all: async () => ({ results: db.prepare(sql).all(...(args || [])) }) }); return st([]); } } };
const log = (detail, ts) => db.prepare("INSERT INTO access_log (gallery_id, event, detail, ts) VALUES ('g1', 'download', ?, ?)").run(detail, ts);
let w = await downloadsOf(env, { id: "g1", hd_downloaded_at: null }, 3);
check("aucun téléchargement", w.firstAt === null && w.zipCount === 0 && w.filesDownloaded === 0 && w.fileCount === 3);
log("ZIP (3 fichiers)", 100); log("a.jpg", 200); log("a.jpg", 250); log("b.jpg", 300); log("ZIP (3 fichiers)", 400);
w = await downloadsOf(env, { id: "g1", hd_downloaded_at: 100 }, 3);
check("ZIP lancé 2 fois, 2 photos distinctes sur 3 à l'unité, premier et dernier", w.firstAt === 100 && w.zipCount === 2 && w.lastZipAt === 400 && w.filesDownloaded === 2 && w.lastAt === 400, JSON.stringify(w));
w = await downloadsOf(env, { id: "g1", hd_downloaded_at: 50 }, 3);
check("journal effacé ou plus récent : la date gardée sur la galerie fait foi", w.firstAt === 50);

const failed = checks.filter((c) => !c.ok).length;
console.log(`\n${checks.length} vérifications, ${failed ? failed + " en échec" : "toutes passent"}.`);
process.exit(failed ? 1 : 0);

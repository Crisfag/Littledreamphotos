// Récap des nouveautés par e-mail (worker/src/digest.js) :
//   - contenu de l'e-mail (fonction pure) : FR/EN/NL, type, « Essayer »,
//     crédit de la suggestion, grand encart « Une idée ? », désinscription ;
//   - propriétaire : rythme, aperçu, test, « Envoyer maintenant » ; réservé ;
//   - désinscription en un clic (page FR/EN/NL) et réglage dans Paramètres ;
//   - écrans : section de l'onglet Admin (aperçu dans la page), interrupteur
//     dans Paramètres (en néerlandais).
// En local, Resend n'est pas configuré : les envois échouent proprement et
// rien n'est marqué envoyé.
//
//   npm run dev:local                                         (depuis worker/)
//   GALERIE_API=http://127.0.0.1:8788 GALERIE_FORENSIC_KEY=… \
//     node admin-server.mjs                                  (depuis tools/)
//   node tests/recapnouveautes.test.mjs

import { chromium } from "playwright";
import { join, dirname } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { WorkerClient } from "../lib/client.mjs";
import { createTestAccount, localSql } from "./lib/testAccount.mjs";
import { buildDigestEmail } from "../../worker/src/digest.js";

const BASE = process.env.ADMIN_BASE || "http://127.0.0.1:4000";
const API = process.env.GALERIE_API || "http://127.0.0.1:8788";
const EXECUTABLE = process.env.CHROMIUM_PATH || undefined;
const SHOTS = process.env.SHOTS || "";

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined ? "  — " + detail : ""}`);
}
const WORKER_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "worker");
function querySql(sql) {
  const out = execFileSync("npx", ["wrangler", "d1", "execute", "galerie-protegee", "--local", "--json", "--command", sql], { cwd: WORKER_DIR, stdio: "pipe" }).toString();
  return JSON.parse(out.slice(out.indexOf("[")))[0].results;
}
const flat = (t) => String(t || "").replace(/[  ]/g, " ").replace(/\s+/g, " ");

/* ---------- Contenu de l'e-mail ---------- */

const rows = [
  { kind: "shortcut", title_fr: "Valider d'un raccourci", body_fr: "Appuyez sur Entrée.", title_en: "Confirm with a shortcut", body_en: "Press Enter.", title_nl: "", body_nl: "",
    link: "#/relances", feedback_id: "fb1", credit: 1, author_id: "p_author", author_studio: "Studio <Pixel>", published_at: 1 },
  { kind: "fix", title_fr: "Correction des dates", body_fr: "Plus de décalage.", title_en: "", body_en: "", title_nl: "Datums verbeterd", body_nl: "Geen verschuiving meer.",
    link: "", feedback_id: "", credit: 1, published_at: 2 },
];
const base = { adminUrl: "https://admin.holypixx.com", unsubscribeUrl: "https://api.example/api/public/digest/unsubscribe?t=abc" };
const fr = buildDigestEmail({ ...base, lang: "fr", name: "Anna", entries: rows, viewerId: "p_reader" });
check("FR : objet avec le nombre de nouveautés", fr.subject === "Holypixx : 2 nouveautés pour vous", fr.subject);
check("FR : types, titres, textes, « Essayer » vers l'écran", /Raccourci/.test(fr.html) && /Correction/.test(fr.html) && /Valider d&#39;un raccourci/.test(fr.html) &&
      fr.html.includes('href="https://admin.holypixx.com/#/relances"') && /Essayer/.test(fr.html));
check("FR : crédit de l'auteur, échappé", fr.html.includes("Suggestion de Studio &lt;Pixel&gt;") && !fr.html.includes("<Pixel>"));
check("FR : grand encart « Une idée ? On la réalise. » vers l'onglet", /Une idée \? On la réalise\./.test(fr.html) && /Nouveautés &amp; suggestions/.test(fr.html) &&
      fr.html.includes('href="https://admin.holypixx.com/#/suggestions"') && /quelques jours/.test(fr.html));
check("FR : lien de désinscription", fr.html.includes(base.unsubscribeUrl) && /Ne plus recevoir/.test(fr.html) && fr.text.includes(base.unsubscribeUrl));
const mineFr = buildDigestEmail({ ...base, lang: "fr", name: "", entries: rows, viewerId: "p_author" });
check("l'auteur lit « Votre suggestion, réalisée »", /Votre suggestion, réalisée/.test(mineFr.html) && /Bonjour,/.test(mineFr.html));
const nl = buildDigestEmail({ ...base, lang: "nl", name: "Anna", entries: rows, viewerId: "p_reader" });
check("NL : objet, je/jouw, encart", nl.subject === "Holypixx: 2 nieuwigheden voor jou" && /Een idee\? Wij maken het\./.test(nl.html) && /Hallo Anna/.test(nl.html), nl.subject);
check("NL : titre et texte dans la même langue (NL, sinon EN)", /Datums verbeterd/.test(nl.html) && /Geen verschuiving/.test(nl.html) && /Confirm with a shortcut/.test(nl.html) && /Press Enter/.test(nl.html) && !/Entrée/.test(nl.html));
const en = buildDigestEmail({ ...base, lang: "en", name: "Emma", entries: rows.slice(0, 1), viewerId: "x" });
check("EN : objet au singulier, encart", en.subject === "Holypixx: 1 new thing for you" && /Got an idea\? We'll build it\./.test(en.html.replace(/&#39;/g, "'")), en.subject);
const empty = buildDigestEmail({ ...base, lang: "fr", name: "Anna", entries: [], viewerId: "x" });
const many = Array.from({ length: 20 }, (_, i) => ({ ...rows[1], title_fr: `Nouveauté n° ${i + 1}`, published_at: 100 - i }));
const big = buildDigestEmail({ ...base, lang: "fr", name: "Anna", entries: many, viewerId: "x" });
check("beaucoup de nouveautés : 15 dans l'e-mail, puis « Et 5 autres »", /Nouveauté n° 15</.test(big.html) && !/Nouveauté n° 16</.test(big.html) && /Et 5 autres nouveautés dans votre espace/.test(big.html) && /Voici les 20 nouveautés/.test(big.html));
check("sans nouveauté : seulement l'invitation", empty.subject === "Holypixx : une idée pour votre studio ?" && !/<span style="display:inline-block;padding:3px 10px/.test(empty.html));

/* ---------- Propriétaire et photographes ---------- */

const OWNER_EMAIL = "fagnantchristine@gmail.com";
const OWNER_PASSWORD = "mot-de-passe-de-la-proprietaire-1234";
await fetch(`${API}/api/auth/signup`, {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ email: OWNER_EMAIL, password: OWNER_PASSWORD, studioName: "Holypixx" }),
});
const owner = new WorkerClient({ api: API, email: OWNER_EMAIL, password: OWNER_PASSWORD });
const reader = await createTestAccount(API, "recap-lecteur");
const readerClient = new WorkerClient({ api: API, ...reader });
const tag = Date.now().toString(36);
await localSql(API, "DELETE FROM platform_settings WHERE key LIKE 'digest_%'");

const forbidden = await readerClient.request("GET", "/api/owner/digest").catch((err) => err);
check("réglages du récap : réservés à la propriétaire", forbidden.status === 403);
let state = await owner.request("GET", "/api/owner/digest");
check("par défaut : toutes les semaines, jamais envoyé", state.everyDays === 7 && state.lastRunAt === null && state.recipients > 0, JSON.stringify({ e: state.everyDays, r: state.recipients }));
const created = await owner.request("POST", "/api/owner/changelog", {
  kind: "feature", link: "#/stand", title: { fr: `Stand photo ${tag}`, en: `Photo stand ${tag}`, nl: `Fotostand ${tag}` }, body: { fr: "Vendez sur place.", en: "Sell on site.", nl: "Verkoop ter plaatse." },
});
const newsId = created.entries.find((e) => e.title.fr === `Stand photo ${tag}`).id;
state = await owner.request("GET", "/api/owner/digest");
check("la nouveauté du jour est dans le prochain récap", state.pending.some((e) => e.title === `Stand photo ${tag}`));
const bad = await owner.request("POST", "/api/owner/digest", { everyDays: 5 }).catch((err) => err);
check("rythme inconnu refusé", bad.status === 400);
state = await owner.request("POST", "/api/owner/digest", { everyDays: 3, always: true });
check("rythme : tous les 3 jours, même sans nouveauté", state.everyDays === 3 && state.always === true);
const preview = await owner.request("POST", "/api/owner/digest/preview", { lang: "nl" });
check("aperçu dans la langue choisie, avec la nouveauté", /nieuwighe(id|den) voor jou/.test(preview.subject) && preview.html.includes(`Fotostand ${tag}`) && /Wij maken het/.test(preview.html), preview.subject);
const test = await owner.request("POST", "/api/owner/digest/test", { lang: "fr" });
check("e-mail de test : adressé à la propriétaire (sans Resend en local : refusé proprement)", test.to === OWNER_EMAIL && test.ok === false);
// Période : revenir en arrière (1 à 4 semaines, ou depuis une date).
const day = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
const oldNews = await owner.request("POST", "/api/owner/changelog", {
  kind: "improvement", date: day(10), title: { fr: `Planning plus clair ${tag}`, en: `Clearer planner ${tag}` }, body: { fr: "Il y a 10 jours." },
});
const oldId = oldNews.entries.find((e) => e.title.fr === `Planning plus clair ${tag}`).id;
const lastWeek = await owner.request("GET", "/api/owner/digest");
const twoWeeks = await owner.request("GET", "/api/owner/digest?since=14");
const fromDate = await owner.request("GET", "/api/owner/digest?since=" + day(12));
check("par défaut (premier récap) : 7 derniers jours, sans la nouveauté d'il y a 10 jours", !lastWeek.pending.some((e) => e.id === oldId) && lastWeek.period === "last");
check("« 2 dernières semaines » : elle y est", twoWeeks.pending.some((e) => e.id === oldId) && twoWeeks.period === "14" && twoWeeks.sinceAt < Date.now() / 1000 - 13 * 86400);
check("« depuis une date » : elle y est aussi", fromDate.pending.some((e) => e.id === oldId));
const badPeriod = await owner.request("GET", "/api/owner/digest?since=demain").catch((err) => err);
const future = await owner.request("POST", "/api/owner/digest/preview", { since: day(-3) }).catch((err) => err);
check("période invalide ou dans le futur refusée", badPeriod.status === 400 && future.status === 400);
const previewOld = await owner.request("POST", "/api/owner/digest/preview", { lang: "en", since: "21" });
check("aperçu sur 3 semaines : la nouveauté d'il y a 10 jours (en anglais)", previewOld.html.includes(`Clearer planner ${tag}`));
const sent = await owner.request("POST", "/api/owner/digest/send", { since: "14" });
check("« Envoyer maintenant » sur 2 semaines, sans Resend : erreur, pas d'envoi marqué", sent.reason === "error" && sent.period === "14" && sent.sent === 0 && sent.failed > 0 && sent.lastRunAt === null, JSON.stringify({ r: sent.reason, f: sent.failed }));
const marked = querySql("SELECT COUNT(*) AS n FROM photographers WHERE digest_sent_at IS NOT NULL")[0].n;
await localSql(API, "SELECT 1"); // attend que le Worker local réponde à nouveau
check("…et personne n'est marqué « reçu »", marked === 0, marked);

/* ---------- Désinscription ---------- */

const unsubUrl = /href="([^"]*\/api\/public\/digest\/unsubscribe\?t=[^"]+)"/.exec(preview.html)[1].replace(/&amp;/g, "&");
const unsubPath = unsubUrl.replace(/^https?:\/\/[^/]+/, "");
const page = await fetch(API + unsubPath);
const pageText = await page.text();
let me = await owner.me();
check("lien ouvert (GET) : page à confirmer, rien ne change encore", page.status === 200 && /Ne plus recevoir le récap/.test(pageText) && /<form method="post">/.test(pageText) && me.photographer.digest === true);
const oneClick = await fetch(API + unsubPath, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "List-Unsubscribe=One-Click" });
check("confirmé (POST, bouton ou un clic de la messagerie) : « C'est noté »", oneClick.status === 200 && /C&#39;est noté/.test(await oneClick.text()));
me = await owner.me();
check("…le compte est désinscrit", me.photographer.digest === false);
const forged = await fetch(API + "/api/public/digest/unsubscribe?t=abc.def");
check("lien falsifié refusé", forged.status === 400);
state = await owner.request("GET", "/api/owner/digest");
check("compté parmi les désinscrits", state.optedOut >= 1);
await owner.request("POST", "/api/admin/account/defaults", { digest: true });
me = await owner.me();
check("réabonné depuis Paramètres", me.photographer.digest === true);

/* ---------- Écrans ---------- */

const browser = await chromium.launch(EXECUTABLE ? { executablePath: EXECUTABLE } : {});
const exceptions = [];
async function open(email, password) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, serviceWorkers: "block" });
  const p = await ctx.newPage();
  p.on("pageerror", (err) => exceptions.push(String(err)));
  await p.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await p.goto(BASE, { waitUntil: "domcontentloaded" });
  await p.fill('#ad-login-form [name="email"]', email);
  await p.fill('#ad-login-form [name="password"]', password);
  await p.click("#ad-login-submit");
  await p.waitForSelector("#ad-new-gallery", { timeout: 10000 });
  return p;
}

try {
  const op = await open(OWNER_EMAIL, OWNER_PASSWORD);
  await op.goto(BASE + "/#/proprietaire");
  await op.waitForSelector("#ad-digest-owner", { timeout: 15000 });
  const section = flat(await op.textContent("#ad-digest-owner"));
  check("onglet Admin : section « Récap des nouveautés par e-mail »", /Récap des nouveautés par e-mail/.test(section) && /Une idée \? On la réalise/.test(section) && section.includes(`Stand photo ${tag}`));
  check("rythme affiché : tous les 3 jours", (await op.inputValue("#ad-digest-every")) === "3");
  await op.selectOption("#ad-digest-every", "7");
  await op.waitForFunction(() => document.querySelector("#ad-digest-every")?.value === "7" && /toutes les semaines/i.test(document.querySelector(".ad-toast, #ad-toast")?.textContent || "x"), null, { timeout: 5000 }).catch(() => {});
  check("changer le rythme l'enregistre", (await owner.request("GET", "/api/owner/digest")).everyDays === 7);
  check("période : « 7 derniers jours (premier récap) » par défaut", (await op.inputValue("#ad-digest-period")) === "last" && !flat(await op.textContent("#ad-digest-owner")).includes(`Planning plus clair ${tag}`));
  await op.selectOption("#ad-digest-period", "14");
  await op.waitForFunction((t) => (document.querySelector(".ad-digest-pending")?.textContent || "").includes(t), `Planning plus clair ${tag}`, { timeout: 5000 }).catch(() => {});
  check("« Les 2 dernières semaines » : la liste se met à jour", flat(await op.textContent(".ad-digest-pending")).includes(`Planning plus clair ${tag}`) && (await op.inputValue("#ad-digest-period")) === "14");
  await op.selectOption("#ad-digest-period", "date");
  check("« Depuis une date… » : un calendrier", await op.isVisible("#ad-digest-date"));
  await op.fill("#ad-digest-date", day(12));
  await op.dispatchEvent("#ad-digest-date", "change");
  await op.waitForFunction(() => document.querySelector("#ad-digest-period")?.value === "date" && !document.querySelector("#ad-digest-date-field").hidden && document.querySelector("#ad-digest-date").value, null, { timeout: 5000 }).catch(() => {});
  const shown = new Date(day(12) + "T12:00:00").toLocaleDateString("fr-BE", { day: "numeric", month: "short", year: "numeric" });
  check("…la date est gardée, affichée telle quelle, et la liste suit", (await op.inputValue("#ad-digest-date")) === day(12) && flat(await op.textContent(".ad-digest-count")).includes(shown) && flat(await op.textContent(".ad-digest-pending")).includes(`Planning plus clair ${tag}`));
  await op.selectOption("#ad-digest-lang", "en");
  await op.click("#ad-digest-preview");
  await op.waitForSelector("#ad-digest-frame:not([hidden])");
  const frame = op.frameLocator(".ad-digest-iframe");
  await frame.locator("text=Got an idea").first().waitFor({ timeout: 5000 });
  check("aperçu dans la page (anglais)", /Subject|Objet/.test(await op.textContent("#ad-digest-subject")) && (await frame.locator(`p:has-text("Photo stand ${tag}")`).count()) >= 1 && (await frame.locator(`p:has-text("Clearer planner ${tag}")`).count()) >= 1, await op.textContent("#ad-digest-subject"));
  if (SHOTS) {
    await op.locator("#ad-digest-owner").screenshot({ path: join(SHOTS, "recap-admin.png") });
  }

  await readerClient.request("POST", "/api/admin/account/language", { language: "nl" });
  const rp = await open(reader.email, reader.password);
  await rp.goto(BASE + "/#/parametres");
  await rp.waitForSelector("#ad-digest-toggle", { timeout: 10000 });
  check("Paramètres (NL) : interrupteur coché par défaut", flat(await rp.textContent("#ad-digest-section")).includes("Holypixx-nieuws per e-mail") && await rp.isChecked("#ad-digest-toggle"));
  await rp.uncheck("#ad-digest-toggle");
  await rp.waitForTimeout(600);
  me = await readerClient.me();
  check("décocher : désinscrit", me.photographer.digest === false);
  await rp.check("#ad-digest-toggle");
  await rp.waitForTimeout(600);
  me = await readerClient.me();
  check("recocher : réabonné", me.photographer.digest === true);
  if (SHOTS) await rp.locator("#ad-digest-section").screenshot({ path: join(SHOTS, "recap-parametres-nl.png") });
  check("aucune erreur JavaScript", exceptions.length === 0, exceptions.join(" | "));
} finally {
  await browser.close();
  await owner.request("DELETE", "/api/owner/changelog/" + encodeURIComponent(newsId)).catch(() => {});
  await owner.request("DELETE", "/api/owner/changelog/" + encodeURIComponent(oldId)).catch(() => {});
  await localSql(API, "DELETE FROM platform_settings WHERE key LIKE 'digest_%'");
  await localSql(API, "UPDATE photographers SET digest_opt_out = 0, digest_sent_at = NULL");
}

const failed = checks.filter((c) => !c.ok);
console.log(`\n${checks.length - failed.length}/${checks.length} vérifications réussies.`);
process.exit(failed.length ? 1 : 0);

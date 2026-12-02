// Salle de presse, envoi en direct, dans un vrai navigateur : la photographe
// surveille un dossier (sélecteur de dossier simulé : un vrai dossier ne
// s'ouvre pas en navigateur sans écran), seules les nouvelles photos
// partent, une fois chacune ; la légende par défaut remplit les photos sans
// légende ; le média voit « En direct », les nouvelles photos signalées sans
// recharger, les plus récentes en premier ; les alertes « nouvelles photos »
// partent au plus une fois par intervalle ; réglages du direct.
//
//   npm run dev:local -- --test-scheduled                      (depuis worker/)
//   GALERIE_API=http://127.0.0.1:8788 GALERIE_FORENSIC_KEY=… \
//     node admin-server.mjs                                    (depuis tools/)
//   node tests/pressedirect.test.mjs

import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import sharp from "sharp";
import { WorkerClient } from "../lib/client.mjs";
import { createTestAccount } from "./lib/testAccount.mjs";

const BASE = process.env.ADMIN_BASE || "http://127.0.0.1:4000";
const API = process.env.GALERIE_API || "http://127.0.0.1:8788";
const SITE_PORT = Number(process.env.SITE_PORT || 8000); // origine admise par le Worker local (CORS)
const EXECUTABLE = process.env.CHROMIUM_PATH || undefined;
const SHOTS = process.env.SHOTS || "";
const here = dirname(fileURLToPath(import.meta.url));
const WEB = join(here, "..", "..", "web");
const WORKER_DIR = join(here, "..", "..", "worker");
const ALERT_CRON = "*/15 * * * *";

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined ? "  — " + detail : ""}`);
}
const flat = (t) => String(t || "").replace(/[  ]/g, " ").replace(/\s+/g, " ");
function sql(query) {
  const out = execFileSync("npx", ["wrangler", "d1", "execute", "galerie-protegee", "--local", "--json", "--command", query], { cwd: WORKER_DIR, stdio: ["ignore", "pipe", "pipe"] });
  // wrangler peut écrire des avertissements avant le JSON.
  const text = out.toString();
  return JSON.parse(text.slice(text.search(/^\[/m)))[0]?.results || [];
}
async function cron() {
  const r = await fetch(`${API}/__scheduled?cron=${encodeURIComponent(ALERT_CRON)}`, { headers: { connection: "close" } });
  await r.text();
  // La passe tourne en arrière-plan (waitUntil) : on lui laisse le temps.
  await new Promise((resolve) => setTimeout(resolve, 2500));
}

// Site local (presse.html) branché sur le Worker local, mise à jour toutes les 2 s.
const site = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const file = join(WEB, path === "/" ? "index.html" : path);
  try {
    let body = await readFile(file);
    const ext = extname(file).slice(1);
    if (ext === "html") body = body.toString().replace(/api: "[^"]*"/, `api: "${API}", pollMs: 2000`);
    res.writeHead(200, { "content-type": { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml" }[ext] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((resolve, reject) => { site.once("error", reject); site.listen(SITE_PORT, "localhost", resolve); });

// JPEG sans légende IPTC : la légende par défaut les remplira.
const colours = ["#1d3557", "#e63946", "#2a9d8f", "#f4a261"];
const jpegs = await Promise.all(colours.map((c) => sharp({ create: { width: 1800, height: 1200, channels: 3, background: c } }).jpeg({ quality: 85 }).toBuffer()));

const account = await createTestAccount(API, "presse-direct", { plan: "pro" });
const client = new WorkerClient({ api: API, ...account });
const tag = Date.now().toString(36);
const title = `Nuit électro ${tag}`;
const created = await client.request("POST", "/api/admin/press", {
  title, eventDate: "2026-11-14", venue: "Parc de la Boverie", city: "Liège", creditLine: "Studio Test", approvalRequired: false,
});
const slug = created.slug;
const path = `/api/admin/press/${encodeURIComponent(slug)}`;
await client.request("POST", path, { liveAlertMinutes: 15, defaultCaption: "{ville}, {date} — {evenement}, {lieu}. © {credit}" });
const settings = (await client.request("GET", path)).event;
check("réglages du direct enregistrés (alertes toutes les 15 min, légende par défaut)",
      settings.liveAlertMinutes === 15 && /\{ville\}/.test(settings.defaultCaption), JSON.stringify([settings.liveAlertMinutes, settings.defaultCaption]));
const refused = await fetch(API + path, { method: "POST", headers: { authorization: `Bearer ${client.token}`, "content-type": "application/json" }, body: JSON.stringify({ liveAlertMinutes: 7 }) });
check("une fréquence d'alerte inconnue n'est pas retenue", refused.ok && (await client.request("GET", path)).event.liveAlertMinutes === 15);
await client.request("POST", `${path}/recipients`, { role: "press", name: "Marc Leroy", organisation: "Le Quotidien", email: `marc-${tag}@example.com` });
await client.request("POST", `${path}/publish`, {});

const browser = await chromium.launch(EXECUTABLE ? { executablePath: EXECUTABLE } : {});
const exceptions = [];
async function newPage(viewport = { width: 1280, height: 1000 }) {
  const ctx = await browser.newContext({ viewport, serviceWorkers: "block" });
  const page = await ctx.newPage();
  page.on("pageerror", (err) => exceptions.push(String(err)));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  return page;
}

try {
  /* ---------- La photographe surveille un dossier ---------- */

  const admin = await newPage();
  // Sélecteur de dossier simulé : un dossier « DCIM-concert » qui se remplit.
  await admin.addInitScript(() => {
    window.__liveFiles = [];
    const dir = {
      kind: "directory", name: "DCIM-concert",
      async *values() { for (const f of window.__liveFiles) yield { kind: "file", name: f.name, getFile: async () => f }; },
      requestPermission: async () => "granted",
    };
    window.showDirectoryPicker = async () => dir;
  });
  const drop = (name, buffer) => admin.evaluate(({ name, b64 }) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    window.__liveFiles.push(new File([bytes], name, { type: "image/jpeg", lastModified: Date.now() - 10000 }));
  }, { name, b64: buffer.toString("base64") });

  await admin.goto(BASE, { waitUntil: "domcontentloaded" });
  await admin.fill('#ad-login-form [name="email"]', account.email);
  await admin.fill('#ad-login-form [name="password"]', account.password);
  await admin.click("#ad-login-submit");
  await admin.waitForSelector("#ad-new-gallery", { timeout: 10000 });
  await admin.goto(`${BASE}/#/presse/${encodeURIComponent(slug)}`, { waitUntil: "domcontentloaded" });
  await admin.waitForSelector("#ad-pr-live [data-pr-live='start']", { timeout: 15000 });
  const intro = flat(await admin.textContent("#ad-pr-live"));
  check("panneau « Envoi en direct » : explication, alertes réglées à 15 min", /Photo Mechanic/.test(intro) && /toutes les 15 min/.test(intro), intro.slice(0, 200));

  await drop("ANCIENNE.jpg", jpegs[0]);
  await admin.click("#ad-pr-live [data-pr-live='start']");
  await admin.waitForSelector("#ad-pr-live-status", { timeout: 8000 });
  check("dossier surveillé, pastille « en cours »", /DCIM-concert/.test(await admin.textContent("#ad-pr-live-status")) && (await admin.locator(".ad-pr-live-dot.is-on").count()) === 1);
  if (SHOTS) await admin.locator("#ad-pr-live").screenshot({ path: join(SHOTS, "presse-direct-panneau.png") });

  await drop("CONCERT_001.jpg", jpegs[1]);
  await drop("CONCERT_002.jpg", jpegs[2]);
  await admin.waitForFunction(() => document.querySelectorAll(".ad-pr-photo").length === 2, null, { timeout: 90000 });
  await admin.waitForFunction(() => /2 photo/.test(document.getElementById("ad-pr-live-status")?.textContent || ""), null, { timeout: 15000 });
  let detail = await client.request("GET", path);
  check("seules les 2 nouvelles photos partent (celle déjà présente est ignorée)",
        detail.photos.length === 2 && detail.photos.every((p) => /CONCERT_00/.test(p.sourceName || p.hdName || "")), detail.photos.map((p) => p.sourceName || p.hdName).join(", "));
  const caption = detail.photos[0]?.caption || "";
  check("légende par défaut remplie : ville, date, événement, lieu, crédit",
        caption === `LIÈGE, 14 novembre 2026 — ${title}, Parc de la Boverie. © Studio Test`, caption);

  /* ---------- Le média voit le direct ---------- */

  const link = detail.recipients.find((r) => r.name === "Marc Leroy").link.replace(/^https?:\/\/[^/]+/, `http://localhost:${SITE_PORT}`);
  const marc = await newPage();
  await marc.goto(link, { waitUntil: "domcontentloaded" });
  await marc.waitForSelector(".pr-card", { timeout: 15000 });
  check("salle du média : pastille « En direct », 2 photos", await marc.isVisible("#pr-live") && (await marc.locator(".pr-card").count()) === 2);

  // Alertes : une première passe prévient le média des 2 photos arrivées depuis son invitation.
  const recipientId = sql(`SELECT id FROM press_recipients WHERE email = 'marc-${tag}@example.com'`)[0]?.id;
  await cron();
  let alerts = sql(`SELECT subject, lang FROM email_sends WHERE kind = 'press:alert' AND ref_id = '${recipientId}'`);
  check("alerte « nouvelles photos » envoyée au média, dans sa langue", alerts.length === 1 && /^2 nouvelles photos : Nuit électro/.test(alerts[0].subject), JSON.stringify(alerts));

  await drop("CONCERT_003.jpg", jpegs[3]);
  await admin.waitForFunction(() => document.querySelectorAll(".ad-pr-photo").length === 3, null, { timeout: 90000 });
  await marc.waitForSelector("#pr-incoming:not([hidden])", { timeout: 20000 });
  check("sans recharger, le média voit « 1 nouvelle photo »", /1 nouvelle photo/.test(flat(await marc.textContent("#pr-incoming"))));
  await marc.click("#pr-show-new");
  await marc.waitForFunction(() => document.querySelectorAll(".pr-card").length === 3);
  const firstIsFresh = await marc.evaluate(() => document.querySelector(".pr-card")?.classList.contains("is-fresh"));
  check("« Afficher » : la nouvelle photo arrive en tête, marquée « Nouveau »", firstIsFresh && (await marc.locator(".pr-fresh").count()) === 1);
  if (SHOTS) await marc.screenshot({ path: join(SHOTS, "presse-direct-media.png"), fullPage: true });

  await cron();
  alerts = sql(`SELECT subject FROM email_sends WHERE kind = 'press:alert' AND ref_id = '${recipientId}'`);
  check("pas de nouvelle alerte avant la fin de l'intervalle (15 min)", alerts.length === 1, String(alerts.length));
  // 15 minutes passent : tout ce qui a eu lieu jusqu'ici recule de 15 min
  // (publication, invitation, alerte, photos déjà signalées), la 3e photo,
  // arrivée après l'alerte, reste « nouvelle ».
  const galleryId = sql(`SELECT id FROM galleries WHERE slug = '${slug}'`)[0]?.id;
  const elapse = (photoFilter) => {
    sql(`UPDATE press_recipients SET alerted_at = alerted_at - 900, invited_at = invited_at - 900 WHERE id = '${recipientId}'`);
    sql(`UPDATE press_events SET published_at = published_at - 900 WHERE gallery_id = '${galleryId}'`);
    sql(`UPDATE photos SET created_at = created_at - 900 WHERE gallery_id = '${galleryId}' ${photoFilter}`);
  };
  elapse("AND source_name != 'CONCERT_003.jpg'");
  await cron();
  alerts = sql(`SELECT subject FROM email_sends WHERE kind = 'press:alert' AND ref_id = '${recipientId}' ORDER BY created_at`);
  check("15 min plus tard : une alerte pour la seule nouvelle photo", alerts.length === 2 && /^1 nouvelle photo : /.test(alerts[1].subject), JSON.stringify(alerts));
  elapse("");
  await cron();
  check("rien de nouveau : pas d'alerte", sql(`SELECT id FROM email_sends WHERE kind = 'press:alert' AND ref_id = '${recipientId}'`).length === 2);

  /* ---------- Une seule fois chacune, pause, arrêt ---------- */

  await admin.click("#ad-pr-live [data-pr-live='stop']");
  await admin.waitForSelector("#ad-pr-live [data-pr-live='start']");
  await admin.check("#ad-pr-live-existing");
  await admin.click("#ad-pr-live [data-pr-live='start']");
  await admin.waitForSelector("#ad-pr-live-status");
  await admin.waitForTimeout(9000);
  detail = await client.request("GET", path);
  check("rouvrir le même dossier ne renvoie rien (photos déjà envoyées retenues)", detail.photos.length === 3, String(detail.photos.length));
  await admin.click("#ad-pr-live [data-pr-live='pause']");
  await admin.waitForSelector("#ad-pr-live [data-pr-live='resume']");
  check("pause : la pastille s'éteint", (await admin.locator(".ad-pr-live-dot.is-on").count()) === 0 && /en pause/.test(await admin.textContent("#ad-pr-live")));
  await admin.click("#ad-pr-live [data-pr-live='stop']");

  /* ---------- Réglages ---------- */

  await admin.click("#ad-pr-live [data-pr-live='settings']");
  await admin.waitForSelector("#ad-pr-livefields");
  await admin.selectOption("#ad-pr-settings [name=liveAlertMinutes]", "30");
  await admin.click("#ad-pr-settings [type=submit]");
  await admin.waitForFunction(async () => true);
  await new Promise((resolve) => setTimeout(resolve, 1500));
  check("onglet Réglages : la fréquence des alertes se change", (await client.request("GET", path)).event.liveAlertMinutes === 30);
  if (SHOTS) await admin.locator("#ad-pr-livefields").screenshot({ path: join(SHOTS, "presse-direct-reglages.png") });

  /* ---------- Téléphone ---------- */

  const phone = await newPage({ width: 390, height: 844 });
  await phone.goto(BASE, { waitUntil: "domcontentloaded" });
  await phone.fill('#ad-login-form [name="email"]', account.email);
  await phone.fill('#ad-login-form [name="password"]', account.password);
  await phone.click("#ad-login-submit");
  await phone.waitForSelector("#ad-new-gallery", { timeout: 10000 });
  await phone.goto(`${BASE}/#/presse/${encodeURIComponent(slug)}`, { waitUntil: "domcontentloaded" });
  await phone.waitForSelector("#ad-pr-live", { timeout: 10000 });
  await phone.evaluate(() => { delete window.showDirectoryPicker; });
  const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check("téléphone : panneau du direct sans débordement", overflow <= 1, overflow + " px");
  if (SHOTS) await phone.locator("#ad-pr-live").screenshot({ path: join(SHOTS, "presse-direct-mobile.png") });
} catch (err) {
  check("déroulé sans exception", false, err.message.split("\n")[0]);
}

check("aucune erreur JavaScript", exceptions.length === 0, exceptions.join(" | "));
await browser.close();
site.close();
await client.request("DELETE", path).catch(() => {});
const failed = checks.filter((c) => !c.ok);
console.log(failed.length ? `\n${failed.length} vérification(s) en échec.` : `\n${checks.length} vérifications, toutes passent.`);
process.exit(failed.length ? 1 : 0);

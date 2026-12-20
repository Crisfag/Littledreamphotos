// Stand photo (vente sur place), de bout en bout, dans un vrai navigateur,
// contre admin-server.mjs, un Worker local et le site (web/) servi sur le
// port 8000 :
//   - création du stand et de ses tickets, planche à imprimer (QR) ;
//   - import d'une journée : photos de tickets (QR) suivies des photos des
//     familles, une série sans ticket rattachée à la main ; chaque ticket a
//     sa galerie, sans la photo du ticket ;
//   - la famille scanne son ticket (stand.html), laisse son e-mail ;
//     « Envoyer » ; la galerie s'ouvre avec le lien du ticket (#acces=) ;
//   - sélection comprise validée : livraison ouverte d'elle-même, avec
//     seulement la photo choisie ; payé sur place : forfait augmenté ;
//   - galeries de stand absentes de la liste des galeries ; formule Essentiel
//     sans stand ; page famille en néerlandais.
// SHOTS=<dossier> enregistre des captures.
//
//   npm run dev:local                                         (depuis worker/)
//   GALERIE_API=http://127.0.0.1:8788 GALERIE_FORENSIC_KEY=… \
//     node admin-server.mjs                                  (depuis tools/)
//   node tests/standphoto.test.mjs

import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile, mkdtemp, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import QRCode from "qrcode";
import { WorkerClient } from "../lib/client.mjs";
import { createTestAccount } from "./lib/testAccount.mjs";
import { execFileSync } from "node:child_process";

const BASE = process.env.ADMIN_BASE || "http://127.0.0.1:4000";
const API = process.env.GALERIE_API || "http://127.0.0.1:8788";
const EXECUTABLE = process.env.CHROMIUM_PATH || undefined;
const SHOTS = process.env.SHOTS || "";
const HERE = dirname(fileURLToPath(import.meta.url));
const WEB_DIR = join(HERE, "..", "..", "web");
const PHOTOS = join(HERE, "..", "..", "..", "images", "famille");

const WORKER_DIR = join(HERE, "..", "..", "worker");
function querySql(sql) {
  const out = execFileSync("npx", ["wrangler", "d1", "execute", "galerie-protegee", "--local", "--json", "--command", sql], { cwd: WORKER_DIR, stdio: "pipe" }).toString();
  return JSON.parse(out.slice(out.indexOf("[")))[0].results;
}

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined ? "  — " + detail : ""}`);
}

/* ---------- Site (web/) sur le port 8000 ---------- */

const TYPES = { html: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8", svg: "image/svg+xml", png: "image/png", woff2: "font/woff2" };
const site = createServer(async (req, res) => {
  let pathname = decodeURIComponent(req.url.split("?")[0]);
  if (!/\.[a-z0-9]+$/.test(pathname) && existsSync(join(WEB_DIR, pathname + ".html"))) pathname += ".html";
  try {
    let body = await readFile(join(WEB_DIR, pathname));
    const ext = pathname.split(".").pop();
    if (ext === "html") body = body.toString().replace(/api: "[^"]*"/, `api: "${API}"`);
    res.writeHead(200, { "content-type": TYPES[ext] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((resolve, reject) => { site.once("error", reject); site.listen(8000, "localhost", resolve); });
const SITE = "http://localhost:8000";

/* ---------- Compte et stand ---------- */

const account = await createTestAccount(API, "stand");
const client = new WorkerClient({ api: API, ...account });

const browser = await chromium.launch({ ...(EXECUTABLE ? { executablePath: EXECUTABLE } : {}), args: ["--disable-features=LocalNetworkAccessChecks"] });
const exceptions = [];
const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
page.on("pageerror", (err) => exceptions.push("admin " + String(err)));
async function shot(p, name) {
  if (SHOTS) await p.screenshot({ path: join(SHOTS, name + ".png"), fullPage: true });
}

await page.goto(BASE, { waitUntil: "domcontentloaded" });
await page.waitForSelector("#ad-login-form", { timeout: 10000 });
await page.fill('#ad-login-form [name="email"]', account.email);
await page.fill('#ad-login-form [name="password"]', account.password);
await page.click("#ad-login-submit");
await page.waitForSelector("#ad-tab-stands", { timeout: 10000 });
check("onglet « Stand photo » dans le menu", (await page.textContent("#ad-tab-stands")).includes("Stand photo"));

await page.click("#ad-tab-stands");
await page.waitForSelector("#ad-st-add", { timeout: 10000 });
check("#/stand, avec le mode d'emploi en quatre étapes", (await page.evaluate(() => location.hash)) === "#/stand" && (await page.textContent(".ad-st-how")).includes("photographiez le ticket"));
await page.click("#ad-st-add");
await page.fill('#ad-st-new [name="title"]', "Saint-Nicolas au Delhaize");
await page.fill('#ad-st-new [name="eventDate"]', "2026-12-05");
await page.fill('#ad-st-new [name="place"]', "Waterloo");
await page.fill('#ad-st-new [name="tickets"]', "4");
await page.fill('#ad-st-new [name="includedPhotos"]', "1");
await page.fill('#ad-st-new [name="extraPrice"]', "4");
check("« J'imprime une photo sur place » coché par défaut", await page.isChecked('#ad-st-new [name="printOnSite"]'));
await shot(page, "01-nouveau-stand");
await page.click('#ad-st-new button[type="submit"]');
await page.waitForSelector(".ad-st-table", { timeout: 10000 });
const rows = await page.locator(".ad-st-table tbody tr").count();
check("le stand est créé avec ses 4 tickets", rows === 4, String(rows));
const standId = decodeURIComponent((await page.evaluate(() => location.hash)).slice(8));
let detail = await client.request("GET", `/api/admin/stands/${standId}`);
const codes = detail.tickets.map((t) => t.code.replace("-", ""));
check("chaque ticket a un code de 8 caractères et l'adresse de la page famille", codes.every((c) => /^[A-Z2-9]{8}$/.test(c)) && /\/stand\?t=/.test(detail.tickets[0].url), detail.tickets[0].url);

// Planche de tickets.
const sheetHref = await page.getAttribute("#ad-st-print", "href");
const sheet = await page.evaluate(async (href) => (await fetch(href)).text(), sheetHref);
check("planche à imprimer : 4 tickets, QR, numéros, codes, mention de la photo imprimée",
      (sheet.match(/<svg/g) || []).length === 4 && sheet.includes("N° 001") && sheet.includes(detail.tickets[3].code) && sheet.includes("Votre photo imprimée vous est remise sur place"));

/* ---------- La journée : photos de tickets et des familles ---------- */

const dir = await mkdtemp(join(tmpdir(), "stand-"));
async function ticketPhoto(url, name) {
  const qr = await QRCode.toBuffer(url, { width: 520, margin: 2 });
  const file = join(dir, name);
  await sharp({ create: { width: 2000, height: 1400, channels: 3, background: { r: 236, g: 230, b: 220 } } })
    .composite([{ input: qr, left: 740, top: 440 }]).jpeg({ quality: 88 }).toFile(file);
  return file;
}
async function familyPhoto(n, name) {
  const file = join(dir, name);
  await sharp(join(PHOTOS, `famille-${String(n).padStart(2, "0")}.jpeg`)).resize({ width: 1600 }).jpeg({ quality: 85 }).toFile(file);
  return file;
}
const day = [
  await familyPhoto(1, "IMG_0001.jpg"),                       // avant tout ticket : sans ticket
  await ticketPhoto(detail.tickets[0].url, "IMG_0002.jpg"),  // ticket 1
  await familyPhoto(2, "IMG_0003.jpg"),
  await familyPhoto(3, "IMG_0004.jpg"),
  await familyPhoto(4, "IMG_0005.jpg"),
  await ticketPhoto(detail.tickets[1].url, "IMG_0006.jpg"),  // ticket 2
  await familyPhoto(5, "IMG_0007.jpg"),
  await familyPhoto(6, "IMG_0008.jpg"),
];
await page.setInputFiles("#ad-st-files", day);
await page.waitForSelector("#ad-st-import-go", { timeout: 60000 });
const planText = await page.textContent(".ad-st-plan");
check("lecture : 2 tickets reconnus dans les 8 fichiers", planText.includes("2 tickets reconnus") && planText.includes("8 fichiers lus"), planText.slice(0, 80));
const groups = await page.locator(".ad-st-group").count();
check("trois séries : une sans ticket, puis n° 001 (3 photos) et n° 002 (2 photos)", groups === 3 &&
      (await page.textContent(".ad-st-group >> nth=0")).includes("Sans ticket") &&
      /n° 001[\s\S]*3 photos/.test(await page.textContent(".ad-st-group >> nth=1")) &&
      /n° 002[\s\S]*2 photos/.test(await page.textContent(".ad-st-group >> nth=2")));
check("par défaut, la série sans ticket n'est pas importée", (await page.textContent("#ad-st-import-go")).includes("Importer 5 photos dans 2 galeries"));
await page.selectOption('[data-st-group="0"]', "3");
check("rattachée au ticket n° 003 d'un choix", (await page.textContent("#ad-st-import-go")).includes("Importer 6 photos dans 3 galeries"));
await shot(page, "02-plan-import");
await page.click("#ad-st-import-go");
await page.waitForFunction(() => !document.querySelector(".ad-st-plan") && document.querySelector(".ad-st-table"), null, { timeout: 240000 });
detail = await client.request("GET", `/api/admin/stands/${standId}`);
const byNo = (n) => detail.tickets.find((t) => t.number === n);
check("chaque ticket a sa galerie, sans la photo du ticket : 3, 2 et 1 photos",
      byNo(1).photoCount === 3 && byNo(2).photoCount === 2 && byNo(3).photoCount === 1 && byNo(4).photoCount === 0,
      detail.tickets.map((t) => t.photoCount).join(","));
const g1 = await client.request("GET", `/api/admin/galleries/${byNo(1).slug}`);
check("galerie du ticket : titre du stand et n°, forfait d'1 photo, 4 € la photo en plus",
      g1.gallery.title === "Saint-Nicolas au Delhaize · n° 001" && g1.gallery.included_photos === 1 && g1.gallery.extra_photo_price_cents === 400, g1.gallery.title);
const delivery1 = await client.request("GET", `/api/admin/galleries/${byNo(1).slug}/delivery`);
check("chaque photo garde son fichier HD (3 fichiers, livraison fermée)", delivery1.files.length === 3 && !delivery1.open && delivery1.files.every((f) => f.photoId), String(delivery1.files.length));
const list = await client.request("GET", "/api/admin/galleries");
const listed = JSON.stringify(list);
check("les galeries du stand ne remplissent pas la liste des galeries", !listed.includes(byNo(1).slug) && !listed.includes(byNo(2).slug));

/* ---------- La famille scanne son ticket ---------- */

const family = await browser.newPage({ viewport: { width: 390, height: 844 } });
family.on("pageerror", (err) => exceptions.push("famille " + String(err)));
await family.goto(`${SITE}/stand?t=${codes[0]}`, { waitUntil: "load" });
await family.waitForSelector("#st-form", { timeout: 10000 });
let text = await family.textContent("#st-root");
check("page famille : studio, stand, n° 001, photo imprimée, 1 photo comprise, 4 € la photo en plus",
      text.includes("Saint-Nicolas au Delhaize") && text.includes("N° 001") && text.includes("Vous repartez avec votre photo imprimée") &&
      text.includes("1 photo numérique comprise") && /4,00\s€ l'une/.test(text.replace(/ /g, " ")), text.slice(0, 200));
check("la case « nouvelles du studio » n'est pas cochée", !(await family.isChecked('#st-form [name="marketing"]')));
await shot(family, "03-famille-ticket");
await family.fill('#st-form [name="email"]', "famille-martin@test.invalid");
await family.fill('#st-form [name="name"]', "Famille Martin");
await family.check('#st-form [name="marketing"]');
await family.click('#st-form button[type="submit"]');
await family.waitForSelector("#st-edit", { timeout: 10000 });
text = await family.textContent("#st-root");
check("inscrite : « C'est noté », photos pas encore envoyées", text.includes("C'est noté") && text.includes("dès que vos photos seront prêtes"));

detail = await client.request("GET", `/api/admin/stands/${standId}`);
check("côté photographe : nom, e-mail et accord pour les nouvelles du studio", byNo(1).clientName === "Famille Martin" && byNo(1).clientEmail === "famille-martin@test.invalid" && byNo(1).marketing);
const clients = JSON.stringify(await client.request("GET", "/api/admin/clients"));
check("une fiche client est créée", clients.includes("famille-martin@test.invalid"));

/* ---------- Envoyer les galeries ---------- */

await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForSelector("#ad-st-send", { timeout: 10000 });
check("bouton « Envoyer 1 galerie » (la seule famille inscrite avec des photos)", (await page.textContent("#ad-st-send")).includes("Envoyer 1 galerie"));
await page.click("#ad-st-send");
await page.waitForFunction(() => document.querySelector("#ad-st-send").disabled, null, { timeout: 15000 });
detail = await client.request("GET", `/api/admin/stands/${standId}`);
check("galerie envoyée à la famille, stand publié", Boolean(byNo(1).invitedAt) && Boolean(detail.stand.publishedAt));

await family.reload({ waitUntil: "load" });
await family.waitForSelector("#st-open", { timeout: 10000 });
const galleryHref = await family.getAttribute("#st-open", "href");
check("page famille : « Vos photos sont prêtes », lien avec le code du ticket", (await family.textContent("#st-root")).includes("Vos photos sont prêtes") && galleryHref.includes("#acces=" + codes[0]), galleryHref);
await family.click("#st-open");
await family.waitForSelector(".gp-thumb, #gp-grid figure, #gp-grid [data-photo-id]", { timeout: 20000 }).catch(() => {});
await family.waitForFunction(() => document.getElementById("gp-login") && document.getElementById("gp-login").hidden, null, { timeout: 20000 }).then(() => {}, () => {});
const opened = await family.evaluate(() => ({ loginHidden: document.getElementById("gp-login").hidden, hash: location.hash }));
check("la galerie s'ouvre sans retaper le code, et le code quitte l'adresse", opened.loginHidden && !opened.hash.includes("acces"), JSON.stringify(opened));
await shot(family, "04-galerie-famille");

/* ---------- Sélection comprise : livraison d'elle-même ---------- */

const login = await fetch(`${API}/api/gallery/${byNo(1).slug}/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: codes[0] }) }).then((r) => r.json());
const auth = { "content-type": "application/json", authorization: `Bearer ${login.token}` };
check("le code du ticket est le mot de passe de la galerie : 3 photos, pas la photo du ticket", Boolean(login.token) && login.photos.length === 3, String(login.photos?.length));
await fetch(`${API}/api/gallery/${byNo(1).slug}/select`, { method: "POST", headers: auth, body: JSON.stringify({ photoId: login.photos[1].id, selected: true }) });
await fetch(`${API}/api/gallery/${byNo(1).slug}/validate`, { method: "POST", headers: auth, body: "{}" });
const again = await fetch(`${API}/api/gallery/${byNo(1).slug}/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: codes[0] }) }).then((r) => r.json());
check("sélection comprise validée : livraison ouverte, avec la seule photo choisie",
      Boolean(again.gallery.delivery) && again.gallery.delivery.files.length === 1, JSON.stringify(again.gallery.delivery && again.gallery.delivery.files.length));
const link = await fetch(`${API}/api/gallery/${byNo(1).slug}/delivery/link`, { method: "POST", headers: auth, body: JSON.stringify({ fileId: delivery1.files.find((f) => f.photoId && f.photoId !== login.photos[1].id).id }) });
check("une photo non choisie ne se télécharge pas", link.status === 404, String(link.status));

/* ---------- Payé sur place ---------- */

await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForSelector('[data-st-edit="2"]', { timeout: 10000 });
await page.click('[data-st-edit="2"]');
await page.fill('[data-st-paid="2"] [name="amount"]', "10");
await page.fill('[data-st-paid="2"] [name="photos"]', "2");
await page.click('[data-st-paid="2"] button[type="submit"]');
await page.waitForFunction(() => !document.querySelector("[data-st-paid]"), null, { timeout: 10000 });
const g2 = await client.request("GET", `/api/admin/galleries/${byNo(2).slug}`);
const row2 = await page.textContent(".ad-st-table tbody tr >> nth=1");
check("payé sur place (10 €, 2 photos) : noté, et la galerie compte 3 photos comprises", g2.gallery.included_photos === 3 && /10,00\s€ · 2 photos/.test(row2.replace(/ /g, " ")), row2.replace(/\s+/g, " ").slice(0, 120));
await shot(page, "05-stand-familles");

/* ---------- Inscription après l'envoi : galerie aussitôt ---------- */

const late = await fetch(`${API}/api/stand/${codes[1]}/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "famille-dubois@test.invalid", lang: "nl" }) }).then((r) => r.json());
detail = await client.request("GET", `/api/admin/stands/${standId}`);
check("famille inscrite après l'envoi : galerie envoyée aussitôt, lien direct", Boolean(byNo(2).invitedAt) && late.ready && late.galleryUrl.includes("#acces="));

/* ---------- Langues, formule ---------- */

const nl = await browser.newPage({ viewport: { width: 390, height: 844 } });
nl.on("pageerror", (err) => exceptions.push("famille-nl " + String(err)));
await nl.goto(`${SITE}/stand?t=${codes[3]}&lang=nl`, { waitUntil: "load" });
await nl.waitForSelector("#st-form", { timeout: 10000 });
text = await nl.textContent("#st-root");
check("page famille en néerlandais", text.includes("Ontvang je foto's") && text.includes("Je gaat naar huis met je afgedrukte foto") && !text.includes("Recevez"), text.slice(0, 120));
await nl.goto(`${SITE}/stand?t=ZZZZZZZZ&lang=nl`, { waitUntil: "load" });
await nl.waitForSelector("#st-code", { timeout: 10000 });
check("code inconnu : message clair et champ pour le retaper", (await nl.textContent("#st-root")).includes("hoort bij geen enkel ticket"));

const essential = await createTestAccount(API, "stand-essentiel", { plan: "essentiel" });
const eClient = new WorkerClient({ api: API, ...essential });
const eCreate = await eClient.request("POST", "/api/admin/stands", { title: "Marché de Noël", tickets: 30 });
const eList = await eClient.request("GET", "/api/admin/stands");
check("formule Essentiel : le stand photo est inclus", eList.enabled !== false && Boolean(eCreate.id || eCreate.stand), JSON.stringify(eCreate).slice(0, 120));
const free = await createTestAccount(API, "stand-gratuit", { plan: null });
const fClient = new WorkerClient({ api: API, ...free });
const fList = await fClient.request("GET", "/api/admin/stands");
const fCreate = await fClient.request("POST", "/api/admin/stands", { title: "x" }).catch((err) => err);
check("formule gratuite : pas de stand (liste vide, création refusée, « à partir de la formule Essentiel »)", fList.enabled === false && /formule Essentiel/.test(String(fCreate.message)), fCreate.message);
const usage = await client.request("GET", "/api/admin/subscription").catch(() => null);
const standGalleries = (querySql(`SELECT COUNT(*) AS n FROM galleries g JOIN photographers p ON p.id = g.photographer_id WHERE p.email = '${account.email}' AND g.stand_ticket_id != ''`))[0]?.n || 0;
check("les galeries des familles ne comptent pas dans la limite de galeries actives", usage && standGalleries > 0 && usage.usage.activeGalleries === 0, `${usage?.usage?.activeGalleries} active(s), ${standGalleries} galerie(s) de stand`);

check("aucune erreur JavaScript", exceptions.length === 0, exceptions.join(" | "));
await browser.close();
site.close();

const failed = checks.filter((c) => !c.ok).length;
console.log(`\n${checks.length} vérifications, ${failed ? failed + " en échec" : "toutes passent"}.`);
process.exit(failed ? 1 : 0);

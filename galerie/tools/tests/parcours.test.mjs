// Parcours complet d'une séance réservée, dans un vrai navigateur :
// réservation → fiche client et case de l'agenda (Planning) avec ce qui
// reste à faire → contrat retouché pour ce client → infos de séance avec un
// catalogue (robes) → le client coche ses choix sur sa page → le studio les
// voit (suivi, Planning) → contrat signé → la séance passée, sa galerie est
// créée d'office le soir même et le Planning propose de la personnaliser.
//
//   npm run dev:local -- --test-scheduled                    (depuis worker/)
//   GALERIE_API=http://127.0.0.1:8788 GALERIE_FORENSIC_KEY=… \
//     node admin-server.mjs                                  (depuis tools/)
//   node tests/parcours.test.mjs

import { chromium } from "playwright";
import sharp from "sharp";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { WorkerClient } from "../lib/client.mjs";
import { createTestAccount, localSql } from "./lib/testAccount.mjs";

const BASE = process.env.ADMIN_BASE || "http://127.0.0.1:4000";
const API = process.env.GALERIE_API || "http://127.0.0.1:8788";
const SITE_PORT = Number(process.env.SITE_PORT || 8000); // seule origine locale autorisée par le Worker
const EXECUTABLE = process.env.CHROMIUM_PATH || undefined;
const SHOTS = process.env.SCREENSHOT_DIR || "";
const WEB = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "web");

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined && !ok ? "  — " + detail : ""}`);
}
function dayAhead(days) {
  return new Date(Date.now() + days * 86400000).toLocaleDateString("en-CA", { timeZone: "Europe/Brussels" });
}
async function webp(color) {
  return sharp({ create: { width: 400, height: 500, channels: 3, background: color } }).webp({ quality: 70 }).toBuffer();
}

// Le site (pages client), avec l'adresse du Worker local.
const site = createServer(async (req, res) => {
  const path = new URL(req.url, "http://x").pathname.replace(/^\/+/, "") || "index.html";
  try {
    let body = await readFile(join(WEB, path));
    const ext = extname(path).slice(1);
    if (ext === "html") body = body.toString().replace(/api: "[^"]*"/, `api: "${API}"`);
    res.writeHead(200, { "content-type": { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", woff2: "font/woff2" }[ext] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((resolve, reject) => { site.once("error", reject); site.listen(SITE_PORT, "localhost", resolve); });

const account = await createTestAccount(API, "parcours");
const client = new WorkerClient({ api: API, ...account });
const RUN = Date.now().toString(36);
const SOPHIE = `sophie.${RUN}@test.invalid`;

/* ---------- Le studio prépare : catalogue, formule, créneau ---------- */

let admin = await client.request("POST", "/api/admin/booking/catalogs", { title: "Robes de grossesse", intro: "Toutes nos robes sont fournies, du 34 au 46." });
const catalogId = admin.catalogId;
const dresses = [["Robe longue ivoire", "#e9e2d0"], ["Robe bordeaux", "#7a2234"], ["Robe bleu nuit", "#1d2a4d"]];
for (const [title, color] of dresses) {
  const image = await client.request("PUT", "/api/admin/booking/catalog-images", await webp(color), true);
  admin = await client.request("POST", `/api/admin/booking/catalogs/${catalogId}/items`, { title, note: title.includes("ivoire") ? "Taille unique, ajustable" : "", imageId: image.imageId });
}
const catalog = admin.catalogs.find((c) => c.id === catalogId);
check("catalogue : 3 robes avec leur photo, dans l'ordre", catalog.items.length === 3 && catalog.items.every((i) => i.imageId) && catalog.items[0].title === "Robe longue ivoire");

admin = await client.request("POST", "/api/admin/booking/offers", { title: "Séance grossesse", durationMin: 60, priceCents: 22000, depositCents: 0, prep: "Arrivez 10 minutes avant", catalogIds: [catalogId] });
const offer = admin.offers.find((o) => o.title === "Séance grossesse");
check("formule : le catalogue est proposé d'office", offer.catalogIds.length === 1 && offer.catalogIds[0] === catalogId);
admin = await client.request("POST", "/api/admin/booking/slots", { offerIds: [offer.id], date: dayAhead(9), times: ["10:00"] });
const slot = admin.slots.find((s) => s.offerId === offer.id);
admin = await client.request("POST", `/api/admin/booking/slots/${slot.id}/book`, { name: "Sophie Laurent", email: SOPHIE, phone: "0470 98 76 54", notify: false });
const booking = admin.bookings.find((b) => b.clientEmail === SOPHIE);
const detail = await client.request("GET", `/api/admin/clients/detail?email=${encodeURIComponent(SOPHIE)}`);
check("réservation : la fiche client est créée", Boolean(detail.client && detail.client.recordId));

let planning = await client.request("GET", "/api/admin/planning");
let event = planning.events.find((e) => e.bookingId === booking.id);
check("Planning : la séance est dans l'agenda, contrat et infos à envoyer, sans acompte",
      Boolean(event) && event.flow.contract === "todo" && !event.flow.infoSentAt && event.flow.deposit === "none", JSON.stringify(event && event.flow));
check("Planning : tâche « contrat et infos à envoyer »",
      planning.tasks.some((t) => t.key === `bkp:${booking.id}` && t.needContract && t.needInfo));

const browser = await chromium.launch(EXECUTABLE ? { executablePath: EXECUTABLE } : {});
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
const exceptions = [];
page.on("pageerror", (err) => exceptions.push(String(err)));
await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
const card = () => page.locator(`.ad-bk-session[data-booking="${booking.id}"]`);
async function toastText() {
  await page.waitForSelector(".ad-toast", { timeout: 10000 });
  return page.locator(".ad-toast").last().textContent();
}
async function openPlanning() {
  await page.goto(`${BASE}/#/planning`, { waitUntil: "domcontentloaded" });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".ad-pl-layout", { timeout: 15000 });
}

try {
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.fill('#ad-login-form [name="email"]', account.email);
  await page.fill('#ad-login-form [name="password"]', account.password);
  await page.click("#ad-login-submit");
  await page.waitForSelector("#ad-new-gallery", { timeout: 10000 });

  /* ---------- Planning : la case de la séance et la tâche ---------- */
  await openPlanning();
  const flags = await page.textContent(`.ad-pl-event:has([data-pl-booking="${booking.id}"]) .ad-pl-flags`);
  check("case de l'agenda : contrat à envoyer, sans acompte, infos à envoyer",
        flags.includes("Contrat à envoyer") && flags.includes("Sans acompte") && flags.includes("Infos à envoyer"), flags);
  check("tâche : « Nouvelle réservation : contrat et infos à envoyer »",
        (await page.textContent(".ad-pl-todo")).includes("Nouvelle réservation : contrat et infos à envoyer"));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/parcours-1-planning.png`, fullPage: true });

  /* ---------- Contrat retouché pour ce client ---------- */
  await page.click(`.ad-pl-task [data-pl-booking="${booking.id}"][data-pl-flow="contract"]`);
  await page.waitForSelector('.ad-flow-panel[data-flow-form="contract"]', { timeout: 10000 });
  const terms = await page.inputValue('.ad-flow-panel [name="terms"]');
  check("« Envoyer le contrat » depuis le Planning : la fenêtre du contrat, texte prérempli", terms.length > 100, terms.slice(0, 80));
  await page.fill('.ad-flow-panel [name="terms"]', terms + "\n\nClause particulière : deux robes du studio sont comprises dans la séance.");
  if (SHOTS) await card().screenshot({ path: `${SHOTS}/parcours-2-contrat.png` });
  await page.click('.ad-flow-panel [type="submit"]');
  check("contrat envoyé", /Contrat envoyé à sophie/.test(await toastText()));
  admin = await client.request("GET", "/api/admin/booking");
  const contractId = admin.bookings.find((b) => b.id === booking.id).followUp.contract.id;
  const contracts = await client.request("GET", "/api/admin/contracts");
  const sent = contracts.contracts.find((c) => c.id === contractId);
  check("le contrat envoyé porte le texte retouché", Boolean(sent) && String(sent.terms).includes("Clause particulière : deux robes"), sent && String(sent.terms).slice(-120));

  /* ---------- Infos de séance avec le catalogue ---------- */
  await card().locator('[data-step="prep"] [data-flow="prep"]').click();
  await page.waitForSelector('.ad-flow-panel[data-flow-form="prep"]');
  check("infos de séance : le catalogue de la formule est déjà coché",
        await page.isChecked(`.ad-flow-panel [name="catalogIds"][value="${catalogId}"]`));
  if (SHOTS) await card().screenshot({ path: `${SHOTS}/parcours-3-infos.png` });
  await page.click('.ad-flow-panel [type="submit"]');
  await page.waitForFunction(() => [...document.querySelectorAll(".ad-toast")].some((t) => /Infos de séance/.test(t.textContent)), null, { timeout: 10000 }).catch(() => {});
  const infoToast = await page.locator(".ad-toast").allTextContents();
  check("infos et catalogue envoyés", infoToast.some((t) => /Infos de séance et catalogue envoyés à sophie/.test(t)), infoToast.join(" | "));
  admin = await client.request("GET", "/api/admin/booking");
  let followUp = admin.bookings.find((b) => b.id === booking.id).followUp;
  check("suivi : catalogue envoyé, lien de la page du client", followUp.catalogIds[0] === catalogId && /catalogue\.html\?t=/.test(followUp.catalogUrl), followUp.catalogUrl);

  /* ---------- Le client choisit ---------- */
  const token = new URL(followUp.catalogUrl).searchParams.get("t");
  const visitor = await browser.newPage({ viewport: { width: 390, height: 844 } });
  visitor.on("pageerror", (err) => exceptions.push(String(err)));
  await visitor.goto(`http://localhost:${SITE_PORT}/catalogue.html?t=${token}`, { waitUntil: "domcontentloaded" });
  await visitor.waitForSelector(".cg-card", { timeout: 10000 });
  check("page du client : les 3 robes en photo, avec le mot d'introduction",
        (await visitor.locator(".cg-card img").count()) === 3 && (await visitor.textContent(".cg-intro")).includes("du 34 au 46"));
  await visitor.locator(".cg-card").nth(0).click();
  await visitor.locator(".cg-card").nth(2).click();
  check("deux robes touchées : le compteur suit", (await visitor.textContent("#cg-count")).includes("2 choix"));
  await visitor.fill('#cg-send [name="note"]', "Je fais du 38.");
  if (SHOTS) await visitor.screenshot({ path: `${SHOTS}/parcours-4-catalogue-client.png`, fullPage: true });
  await visitor.click("#cg-submit");
  await visitor.waitForSelector(".cg-banner-ok", { timeout: 10000 });
  check("choix envoyés : le client le voit", (await visitor.textContent("#cg-banner")).includes("envoyés au studio"));
  // En anglais, avec le lien ?lang=en.
  await visitor.goto(`http://localhost:${SITE_PORT}/catalogue.html?t=${token}&lang=en`, { waitUntil: "domcontentloaded" });
  await visitor.waitForSelector(".cg-card", { timeout: 10000 });
  const enState = [await visitor.textContent(".cg-head h1"), await visitor.locator('.cg-card[aria-pressed="true"]').count(), await visitor.textContent("#cg-submit")];
  check("page du client en anglais, choix repris", enState[0] === "Choose your favourites" && enState[1] === 2 && enState[2] === "Update my choices", JSON.stringify(enState));
  const stranger = await fetch(`${API}/api/booking-catalog/${"x".repeat(24)}`);
  check("lien inventé : refusé (404)", stranger.status === 404);

  admin = await client.request("GET", "/api/admin/booking");
  followUp = admin.bookings.find((b) => b.id === booking.id).followUp;
  check("suivi : les choix du client et son mot", followUp.catalogPicks.map((p) => p.title).join(",") === "Robe longue ivoire,Robe bleu nuit" && followUp.catalogNote === "Je fais du 38.",
        JSON.stringify(followUp.catalogPicks));
  await page.goto(`${BASE}/#/reservations`, { waitUntil: "domcontentloaded" });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".ad-bk-session", { timeout: 15000 });
  const prepStep = await card().locator('[data-step="prep"]').textContent();
  check("carte de la séance : « 2 choix reçus » et les robes choisies", prepStep.includes("2 choix reçus") && prepStep.includes("Robe bleu nuit") && prepStep.includes("Je fais du 38."), prepStep);

  // Contrat signé (comme le ferait le client).
  await localSql(API, `UPDATE contracts SET status = 'signed', signed_at = strftime('%s','now') WHERE id = '${contractId}'`);
  planning = await client.request("GET", "/api/admin/planning");
  event = planning.events.find((e) => e.bookingId === booking.id);
  check("Planning : contrat signé, infos envoyées, catalogue reçu ; la tâche disparaît",
        event.flow.contract === "paid" && Boolean(event.flow.infoSentAt) && event.flow.catalogPicks === 2 && !planning.tasks.some((t) => t.key === `bkp:${booking.id}`),
        JSON.stringify(event.flow));
  await openPlanning();
  const flagsAfter = await page.textContent(`.ad-pl-event:has([data-pl-booking="${booking.id}"]) .ad-pl-flags`);
  check("case de l'agenda : contrat signé, infos envoyées, 2 choix reçus",
        flagsAfter.includes("Contrat signé") && flagsAfter.includes("Infos envoyées") && flagsAfter.includes("2 choix reçus"), flagsAfter);
  if (SHOTS) await page.locator(`.ad-pl-event:has([data-pl-booking="${booking.id}"])`).screenshot({ path: `${SHOTS}/parcours-5-case-agenda.png` });

  /* ---------- Après la séance : la galerie est prête ---------- */
  check("réglage : galerie automatique désactivée par défaut", admin.autoSessionGallery === false);
  await page.goto(`${BASE}/#/reservations`, { waitUntil: "domcontentloaded" });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#ad-bk-autogal", { timeout: 15000 });
  check("case « Créer la galerie automatiquement » décochée au départ", !(await page.isChecked("#ad-bk-autogal")));
  await page.check("#ad-bk-autogal");
  check("le photographe l'active", /créée automatiquement/.test(await toastText()));
  admin = await client.request("GET", "/api/admin/booking");
  check("réglage enregistré : activé", admin.autoSessionGallery === true);
  await localSql(API, `UPDATE bookings SET starts_at = strftime('%s','now') - 7200 WHERE id = '${booking.id}'`);
  const run = await fetch(`${API}/__scheduled?cron=${encodeURIComponent("*/30 7-18 * * *")}`);
  check("passe planifiée lancée", run.ok, String(run.status));
  let gallery = null;
  for (let i = 0; i < 20 && !gallery; i++) {
    await new Promise((r) => setTimeout(r, 500));
    admin = await client.request("GET", "/api/admin/booking");
    gallery = admin.bookings.find((b) => b.id === booking.id).followUp.gallery;
  }
  followUp = admin.bookings.find((b) => b.id === booking.id).followUp;
  check("galerie créée d'office après la séance, rattachée, au nom du client",
        Boolean(gallery) && followUp.galleryAuto && gallery.title === "Séance grossesse — Sophie Laurent" && /^sophie-laurent-\d{4}-\d{2}-\d{2}(-[a-z0-9]+)?$/.test(gallery.slug), JSON.stringify(gallery));
  planning = await client.request("GET", "/api/admin/planning");
  check("Planning : « Galerie prête : personnalisez-la », plus de « créer la galerie »",
        planning.tasks.some((t) => t.key === `gla:${booking.id}` && t.slug === gallery.slug) && !planning.tasks.some((t) => t.key === `gal:${booking.id}`));
  await fetch(`${API}/__scheduled?cron=${encodeURIComponent("*/30 7-18 * * *")}`);
  await new Promise((r) => setTimeout(r, 1500));
  const galleries = await client.request("GET", "/api/admin/galleries");
  check("une seule galerie, même si la passe repasse", (galleries.galleries || galleries).filter((g) => g.title === "Séance grossesse — Sophie Laurent").length === 1);

  // Réglage coupé : rien de créé pour la séance suivante.
  admin = await client.request("POST", "/api/admin/booking/settings", { autoSessionGallery: false });
  check("réglage : galerie automatique coupée", admin.autoSessionGallery === false);
  admin = await client.request("POST", "/api/admin/booking/slots", { offerIds: [offer.id], date: dayAhead(10), times: ["15:00"] });
  const slot2 = admin.slots.find((s) => s.offerId === offer.id && !s.bookingId);
  admin = await client.request("POST", `/api/admin/booking/slots/${slot2.id}/book`, { name: "Marc Petit", email: `marc.${RUN}@test.invalid`, notify: false });
  const booking2 = admin.bookings.find((b) => b.clientEmail === `marc.${RUN}@test.invalid`);
  await localSql(API, `UPDATE bookings SET starts_at = strftime('%s','now') - 7200 WHERE id = '${booking2.id}'`);
  await fetch(`${API}/__scheduled?cron=${encodeURIComponent("*/30 7-18 * * *")}`);
  await new Promise((r) => setTimeout(r, 1500));
  admin = await client.request("GET", "/api/admin/booking");
  check("réglage coupé : pas de galerie créée d'office", !admin.bookings.find((b) => b.id === booking2.id).followUp.gallery);

  await page.goto(`${BASE}/#/reservations`, { waitUntil: "domcontentloaded" });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#ad-bk-catalogs", { timeout: 15000 });
  check("onglet Réservations : section Catalogues avec la robe et la formule liée",
        (await page.textContent("#ad-bk-catalogs")).includes("Robes de grossesse") && (await page.textContent("#ad-bk-catalogs")).includes("proposé avec Séance grossesse"));
  if (SHOTS) {
    await page.click('#ad-bk-catalogs [data-cat-box] summary');
    await page.locator("#ad-bk-catalogs").screenshot({ path: `${SHOTS}/parcours-6-catalogues.png` });
  }
  /* ---------- En anglais et en néerlandais ---------- */
  // Contenu du studio (noms, mots du client) retiré : seuls comptent les libellés.
  const FRENCH = /\b(votre|vos|les|des|avec|pour|une|sont|Enregistrer|Supprimer|Créer|Ajouter|Modifier|Retirer|Aucune?|séance|choix|envoyées?|contrat)\b|[àâéèêçùô«»]/;
  const STUDIO = ["Robes de grossesse", "Toutes nos robes sont fournies, du 34 au 46.", "Robe longue ivoire", "Taille unique, ajustable", "Robe bordeaux", "Robe bleu nuit",
    "Séance grossesse — Sophie Laurent", "Séance grossesse", "Je fais du 38.", "Suite de tests — parcours"];
  const leftovers = (text) => STUDIO.reduce((t, x) => t.split(x).join(""), text).replace(/één|Eén|[Pp]rivé\S*/g, "").split("\n").filter((l) => FRENCH.test(l)).slice(0, 6);
  const WANT = {
    en: { catalogs: "Add items", flags: "Info sent", prep: "Session info", task: "Gallery ready" },
    nl: { catalogs: "Items toevoegen", flags: "Info verstuurd", prep: "Shootinfo", task: "Galerij klaar" },
  };
  for (const lang of ["en", "nl"]) {
    await page.evaluate((l) => fetch("/local/account/language", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ language: l }) }), lang);
    await page.goto(`${BASE}/#/reservations`, { waitUntil: "domcontentloaded" });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector("#ad-bk-catalogs", { timeout: 15000 });
    await page.click("#ad-bk-catalogs [data-cat-box] summary");
    let text = await page.innerText("#ad-bk-catalogs") + "\n" + await page.innerText("#ad-bk-upcoming") + "\n" + await page.innerText(`.ad-bk-session[data-booking="${booking.id}"]`);
    check(`${lang} : catalogues, galerie automatique et suivi traduits`, text.includes(WANT[lang].catalogs) && text.includes(WANT[lang].prep) && leftovers(text).length === 0,
          leftovers(text).join(" | "));
    await openPlanning();
    text = await page.innerText(".ad-pl-layout");
    check(`${lang} : Planning (case de la séance, tâches) traduit`, text.includes(WANT[lang].task) && leftovers(text).length === 0, leftovers(text).join(" | "));
  }
  await page.evaluate(() => fetch("/local/account/language", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ language: "fr" }) }));

  check("aucune erreur JavaScript", exceptions.length === 0, exceptions.join(" | "));
} finally {
  await browser.close();
  site.close();
}

const failed = checks.filter((c) => !c.ok).length;
console.log(`\n${checks.length - failed}/${checks.length} vérifications réussies`);
if (failed) process.exit(1);

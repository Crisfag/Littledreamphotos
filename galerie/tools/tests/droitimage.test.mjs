// Droit à l'image, dans un vrai navigateur : le client autorise (ou non) la
// diffusion de photos de sa séance en signant son contrat (cases
// facultatives, figées sur le contrat) et dans sa galerie (« Partager vos
// photos ? », modifiable, en néerlandais aussi) ; le photographe voit la
// décision et ses preuves sur la fiche client et la carte de la galerie,
// note un accord papier ou un retrait, et peut ne plus poser la question
// dans les galeries.
//
//   npm run dev:local                                         (depuis worker/)
//   GALERIE_API=http://127.0.0.1:8788 GALERIE_FORENSIC_KEY=… \
//     node admin-server.mjs                                  (depuis tools/)
//   node tests/droitimage.test.mjs

import { chromium } from "playwright";
import sharp from "sharp";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { WorkerClient } from "../lib/client.mjs";
import { processPhoto } from "../lib/pipeline.mjs";
import { createTestAccount } from "./lib/testAccount.mjs";

const BASE = process.env.ADMIN_BASE || "http://127.0.0.1:4000";
const API = process.env.GALERIE_API || "http://127.0.0.1:8788";
const SITE_PORT = Number(process.env.SITE_PORT || 8000);
const EXECUTABLE = process.env.CHROMIUM_PATH || undefined;
const SHOTS = process.env.SCREENSHOT_DIR || "";
const WEB = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "web");

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined && !ok ? "  — " + detail : ""}`);
}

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

const account = await createTestAccount(API, "droit-image");
const client = new WorkerClient({ api: API, ...account });
const RUN = Date.now().toString(36);
const CAMILLE = `camille.${RUN}@test.invalid`;
const LOTTE = `lotte.${RUN}@test.invalid`;

// Un contrat envoyé à Camille.
let contracts = await client.request("POST", "/api/admin/contracts", { clientName: "Camille Dubois", clientEmail: CAMILLE, title: "Séance famille", lines: [{ label: "Séance 1 h", amountCents: 18000 }], send: true });
const contract = contracts.contracts.find((c) => c.clientEmail === CAMILLE);
const token = new URL(contract.url).searchParams.get("t");
check("conditions par défaut : article « Droit à l'image » avec les cases et le retrait", /cases « Droit à l'image »/.test(contract.terms) && /retiré à tout moment/.test(contract.terms));

// Une galerie en néerlandais pour Lotte, avec une photo.
const slug = `droit-image-${RUN}`;
const created = await client.createGallery({ slug, title: "Gezin Peeters", clientName: "Lotte Peeters", clientEmail: LOTTE, password: "mot-de-passe-droit", language: "nl" });
const img = await sharp({ create: { width: 1200, height: 800, channels: 3, background: "#c9b8a8" } }).jpeg().toBuffer();
const { photo, tiles } = await processPhoto(img, { galleryId: created.id, forensicKey: "cle-droit", watermarkText: "Test", position: 0 });
await client.addPhoto(slug, photo);
for (const tile of tiles) await client.putTile(photo.id, tile.level, tile.col, tile.row, tile.buffer);

const browser = await chromium.launch(EXECUTABLE ? { executablePath: EXECUTABLE } : {});
const exceptions = [];
const visitor = await browser.newPage({ viewport: { width: 1000, height: 1000 } });
visitor.on("pageerror", (err) => exceptions.push(String(err)));
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
page.on("pageerror", (err) => exceptions.push(String(err)));
await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
await visitor.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());

try {
  /* ---------- Contrat : cases facultatives à la signature ---------- */
  await visitor.goto(`http://localhost:${SITE_PORT}/contrat.html?t=${token}`, { waitUntil: "domcontentloaded" });
  await visitor.waitForSelector("#ct-consent", { timeout: 10000 });
  check("signature : six usages proposés, dont publicité payante et presse",
        (await visitor.locator('#ct-consent [name="scope"]').count()) === 6 && (await visitor.textContent("#ct-consent")).includes("publicités payantes") && (await visitor.textContent("#ct-consent")).includes("la presse"));
  check("signature : bloc « Droit à l'image (facultatif) », au nom du studio, rien de coché",
        (await visitor.textContent("#ct-consent")).includes("Droit à l'image") && (await visitor.textContent("#ct-consent-studio")).length > 0 &&
        (await visitor.locator('#ct-consent [name="scope"]:checked').count()) === 0 && await visitor.isHidden("#ct-consent-minors"));
  await visitor.check('#ct-consent [value="social"]');
  await visitor.check('#ct-consent [value="website"]');
  check("un usage coché : la mention sur les enfants apparaît", await visitor.isVisible("#ct-consent-minors"));
  await visitor.check('#ct-sign-form [name="accept"]');
  await visitor.fill('#ct-sign-form [name="signerName"]', "Camille Dubois");
  await visitor.click("#ct-sign-submit");
  check("sans la mention « enfants » : refus clair, rien n'est signé", /enfants/.test(await visitor.textContent("#ct-sign-error")));
  await visitor.check('#ct-consent [name="minors"]');
  if (SHOTS) await visitor.locator("#ct-sign").screenshot({ path: `${SHOTS}/droit-image-contrat.png` });
  await visitor.click("#ct-sign-submit");
  await visitor.waitForSelector("#ct-consent-given", { timeout: 10000 });
  check("contrat signé : le choix est rappelé au client", /réseaux sociaux, site web et portfolio/.test(await visitor.textContent("#ct-consent-given")));
  contracts = await client.request("GET", "/api/admin/contracts");
  const signed = contracts.contracts.find((c) => c.id === contract.id);
  check("le choix est figé sur le contrat", signed.status === "signed" && signed.imageConsent.scopes.join() === "social,website" && signed.imageConsent.minors);
  let detail = await client.request("GET", `/api/admin/clients/detail?email=${encodeURIComponent(CAMILLE)}`);
  check("fiche client : diffusion autorisée, source « contrat », texte gardé comme preuve",
        detail.imageConsent.current.granted && detail.imageConsent.current.source === "contract" &&
        /J'autorise .* réseaux sociaux du studio, site web et portfolio/.test(detail.imageConsent.current.statement) && /accord de l'autre parent/.test(detail.imageConsent.current.statement),
        detail.imageConsent.current && detail.imageConsent.current.statement);

  /* ---------- Galerie : « Partager vos photos ? » (en néerlandais) ---------- */
  await visitor.goto(`http://localhost:${SITE_PORT}/galerie.html?g=${slug}`, { waitUntil: "domcontentloaded" });
  await visitor.fill("#gp-password", "mot-de-passe-droit");
  await visitor.click("#gp-submit");
  await visitor.waitForSelector("#gp-consent:not([hidden])", { timeout: 15000 });
  check("galerie (NL) : une ligne discrète avant la validation, en néerlandais",
        (await visitor.textContent("#gp-consent")).includes("Je foto's delen?") && !(await visitor.locator("#gp-consent input").count()));
  await visitor.click("#gp-consent .gp-consent-link");
  await visitor.waitForSelector("#gp-consent input", { timeout: 5000 });
  check("« Kiezen » : six usages (dont publicité payante et presse), rien de coché, en néerlandais",
        (await visitor.locator('#gp-consent .gp-consent-list input').count()) === 6 && (await visitor.textContent("#gp-consent")).includes("betaalde advertenties") && (await visitor.textContent("#gp-consent")).includes("in de pers") && (await visitor.locator("#gp-consent input:checked").count()) === 0 &&
        (await visitor.textContent("#gp-consent")).includes("op mijn sociale media"));
  await visitor.locator("#gp-consent .gp-consent-list input").first().check();
  await visitor.click("#gp-consent .gp-validate-btn");
  check("sans la mention « enfants » : message en néerlandais", /kinderen/.test(await visitor.textContent(".gp-consent-status")));
  await visitor.locator("#gp-consent .gp-consent-minors input").check();
  if (SHOTS) await visitor.locator("#gp-consent").screenshot({ path: `${SHOTS}/droit-image-galerie-nl.png` });
  await visitor.click("#gp-consent .gp-validate-btn");
  await visitor.waitForFunction(() => /Bedankt/.test(document.getElementById("gp-consent").textContent), null, { timeout: 10000 });
  check("choix enregistré : « Bedankt! … sociale media »", /sociale media/.test(await visitor.textContent("#gp-consent")));
  detail = await client.request("GET", `/api/admin/clients/detail?email=${encodeURIComponent(LOTTE)}`);
  check("fiche de Lotte : autorisé dans sa galerie, texte en néerlandais",
        detail.imageConsent.current.source === "gallery" && detail.imageConsent.current.scopes.join() === "social" && /Ik geef .* toestemming/.test(detail.imageConsent.current.statement));
  await visitor.click("#gp-consent .gp-consent-link");
  await visitor.click("#gp-consent .gp-consent-actions .gp-consent-link");
  await visitor.waitForFunction(() => /liever niets/.test(document.getElementById("gp-consent").textContent), null, { timeout: 10000 });
  detail = await client.request("GET", `/api/admin/clients/detail?email=${encodeURIComponent(LOTTE)}`);
  check("elle change d'avis : plus de diffusion, l'historique garde les deux réponses",
        !detail.imageConsent.current.granted && detail.imageConsent.history.length === 2);

  /* ---------- Espace photographe ---------- */
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.fill('#ad-login-form [name="email"]', account.email);
  await page.fill('#ad-login-form [name="password"]', account.password);
  await page.click("#ad-login-submit");
  await page.waitForSelector("#ad-new-gallery", { timeout: 10000 });
  await page.goto(`${BASE}/#/clients/${encodeURIComponent(CAMILLE)}`, { waitUntil: "domcontentloaded" });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".ad-ic", { timeout: 15000 });
  const block = await page.textContent(".ad-ic");
  check("fiche client : « Diffusion autorisée », usages, source et preuves",
        block.includes("Diffusion autorisée") && block.includes("Réseaux sociaux") && block.includes("Site web et portfolio") && block.includes("à la signature du contrat") && block.includes("Preuves (1)"), block.slice(0, 300));
  if (SHOTS) { await page.click(".ad-ic-proofs summary"); await page.locator(".ad-ic").screenshot({ path: `${SHOTS}/droit-image-fiche.png` }); }

  // Accord papier pour un autre client, puis retrait.
  const PAUL = `paul.${RUN}@test.invalid`;
  await client.request("POST", "/api/admin/clients", { email: PAUL, name: "Paul Martin", create: true });
  const noNote = await client.request("POST", "/api/admin/clients/image-consent", { email: PAUL, scopes: ["print"] }).then(() => 200, (e) => e.status || 400);
  check("accord noté par le studio : l'origine est demandée", noNote === 400, String(noNote));
  await page.goto(`${BASE}/#/clients/${encodeURIComponent(PAUL)}`, { waitUntil: "domcontentloaded" });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".ad-ic", { timeout: 15000 });
  check("sans réponse : « Pas encore de réponse »", (await page.textContent(".ad-ic")).includes("Pas encore de réponse"));
  await page.click(".ad-ic-record summary");
  await page.check('#ad-ic-form [value="print"]');
  await page.fill('#ad-ic-form [name="note"]', "formulaire papier signé le 12 mars");
  await page.click('#ad-ic-form [type="submit"]');
  await page.waitForFunction(() => /Diffusion autorisée/.test(document.querySelector(".ad-ic")?.textContent || ""), null, { timeout: 10000 });
  check("accord papier noté : autorisé, « noté par vous (formulaire papier…) »", (await page.textContent(".ad-ic")).includes("noté par vous (formulaire papier signé le 12 mars)"));
  await page.click(".ad-ic-record summary");
  await page.click("#ad-ic-withdraw");
  await page.click("#ad-confirm-ok").catch(() => {});
  await page.waitForFunction(() => /Pas de diffusion/.test(document.querySelector(".ad-ic")?.textContent || ""), null, { timeout: 10000 });
  check("retrait noté : « Pas de diffusion »", true);

  // Carte de la galerie de Lotte : plus de badge (elle a retiré) ; on lui redonne l'accord.
  await client.request("POST", "/api/admin/clients/image-consent", { email: LOTTE, scopes: ["social", "website"], note: "accord par e-mail" });
  const list = await client.request("GET", "/api/admin/galleries");
  check("liste des galeries : l'autorisation du client y est", (list.galleries.find((g) => g.slug === slug) || {}).image_consent === "social,website");
  await page.goto(`${BASE}/#/`, { waitUntil: "domcontentloaded" });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".ad-card", { timeout: 15000 });
  check("carte de la galerie : badge « 📷 Diffusion OK »", (await page.textContent(`.ad-card:has-text("Gezin Peeters")`)).includes("Diffusion OK"));

  // Paramètres : ne plus poser la question dans les galeries ; la loi expliquée.
  await page.goto(`${BASE}/#/parametres`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#ad-image-rights", { timeout: 15000 });
  const law = await page.textContent("#ad-image-law");
  check("Paramètres : « Ce que dit la loi » cite le RGPD, le CDE belge, le Code civil français et la loi de 2024",
        /2016\/679/.test(law) && /XI\.174/.test(law) && /article 9 du Code civil/i.test(law) && /2024-120/.test(law));
  await page.uncheck("#ad-consent-gallery");
  await page.waitForSelector(".ad-toast", { timeout: 10000 });
  const session = await (await fetch(`${API}/api/gallery/${slug}/login`, { method: "POST", headers: { "content-type": "application/json", origin: `http://localhost:${SITE_PORT}` }, body: JSON.stringify({ password: "mot-de-passe-droit" }) })).json();
  check("question coupée : la galerie ne la pose plus", session.gallery.imageConsent === null);
  const forged = await fetch(`${API}/api/gallery/${slug}/image-consent`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${session.token}` }, body: JSON.stringify({ scopes: ["nimporte"] }) });
  check("usage inconnu ignoré (enregistré comme « rien »)", forged.ok && !(await forged.json()).current.granted);
  check("aucune erreur JavaScript", exceptions.length === 0, exceptions.join(" | "));
} finally {
  await browser.close();
  site.close();
}

const failed = checks.filter((c) => !c.ok).length;
console.log(`\n${checks.length - failed}/${checks.length} vérifications réussies`);
if (failed) process.exit(1);

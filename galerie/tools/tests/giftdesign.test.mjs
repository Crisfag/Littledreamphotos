// Éditeur de mise en page des bons cadeaux, de bout en bout dans de vrais
// navigateurs : partir d'un modèle, modifier un texte (champs du bon),
// police, taille, couleur, déplacer à la souris, annuler et rétablir,
// ajouter un texte, un champ, une image, une image de fond ; enregistrer ;
// même mise en page que le serveur (PDF) ; émettre un bon avec le modèle et
// le voir sur sa page en ligne ; changer la mise en page d'un bon ;
// dupliquer, modèle par défaut, supprimer ; anglais, néerlandais, téléphone.
//
//   npm run dev:local                                         (depuis worker/)
//   GALERIE_API=http://127.0.0.1:8788 GALERIE_FORENSIC_KEY=… \
//     node admin-server.mjs                                  (depuis tools/)
//   node tests/giftdesign.test.mjs

import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { WorkerClient } from "../lib/client.mjs";
import { createTestAccount } from "./lib/testAccount.mjs";

const BASE = process.env.ADMIN_BASE || "http://127.0.0.1:4000";
const API = process.env.GALERIE_API || "http://127.0.0.1:8788";
const EXECUTABLE = process.env.CHROMIUM_PATH || undefined;
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const WEB_DIR = join(REPO_ROOT, "galerie", "web");
const PHOTO = join(REPO_ROOT, "images", "famille", "famille-01.jpeg");
const SITE_PORT = Number(process.env.SITE_PORT || 8000);
const SHOTS = process.env.SCREENSHOT_DIR || "";

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined ? "  — " + detail : ""}`);
}

const account = await createTestAccount(API, "modeles-bons");
const client = new WorkerClient({ api: API, ...account });

const TYPES = { html: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8" };
const site = createServer(async (req, res) => {
  let pathname = req.url.split("?")[0];
  if (!pathname.includes(".")) pathname += ".html";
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
await new Promise((resolve, reject) => { site.once("error", reject); site.listen(SITE_PORT, "localhost", resolve); });

const browser = await chromium.launch({ ...(EXECUTABLE ? { executablePath: EXECUTABLE } : {}), args: ["--disable-features=LocalNetworkAccessChecks"] });
const exceptions = [];
const admin = await browser.newPage({ viewport: { width: 1400, height: 950 } });
admin.on("pageerror", (err) => exceptions.push("admin: " + String(err)));
admin.on("dialog", (d) => d.accept());
await admin.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());

const editorState = () => admin.evaluate(() => JSON.parse(JSON.stringify(document.querySelector(".ge-root").geState.doc)));
const boardPoint = async (x, y) => {
  const box = await admin.locator("#ge-board svg").boundingBox();
  const page = await admin.evaluate(() => { const v = document.querySelector("#ge-board svg").viewBox.baseVal; return { w: v.width, h: v.height }; });
  return { x: box.x + x * box.width / page.w, y: box.y + y * box.height / page.h };
};
const clickElement = async (el) => {
  const p = await boardPoint(el.x + Math.min(20, el.w / 2), el.y + el.h / 2);
  await admin.mouse.click(p.x, p.y);
};
async function setLanguage(lang) {
  await admin.click("#ad-tab-settings");
  await admin.waitForSelector("#ad-ui-language", { timeout: 10000 });
  await admin.selectOption("#ad-ui-language", lang);
  await admin.waitForFunction((l) => document.documentElement.lang === l, lang, { timeout: 10000 });
  await admin.waitForTimeout(400);
}

try {
  await admin.goto(BASE, { waitUntil: "domcontentloaded" });
  await admin.fill('#ad-login-form [name="email"]', account.email);
  await admin.fill('#ad-login-form [name="password"]', account.password);
  await admin.click("#ad-login-submit");
  await admin.waitForSelector("#ad-new-gallery", { timeout: 10000 });
  await admin.goto(`${BASE}/#/bons-cadeaux`, { waitUntil: "domcontentloaded" });
  await admin.waitForSelector("#ad-gift-design-new", { timeout: 10000 });
  check("Bons cadeaux : section « Modèles de bon » et « Nouveau modèle »", /Modèles de bon/.test(await admin.textContent("#ad-gift-designs")));

  /* ---------- Partir d'un modèle ---------- */

  await admin.click("#ad-gift-design-new");
  await admin.waitForSelector(".ge-start-card", { timeout: 15000 });
  check("cinq départs proposés, avec leur aperçu", (await admin.locator(".ge-start-card svg").count()) === 5);
  if (SHOTS) await admin.screenshot({ path: join(SHOTS, "modele-01-depart.png") });
  await admin.click('[data-starter="0"]');
  await admin.waitForSelector("#ge-board svg text");
  await admin.waitForFunction(() => document.fonts.check('20px "hpx-greatvibes-regular"'), null, { timeout: 15000 });
  let doc = await editorState();
  check("« Élégant » ouvert dans l'éditeur, nom prérempli", doc.elements.length > 10 && (await admin.inputValue("#ge-name")) === "Élégant");

  // Même mise en page que le serveur, ligne par ligne.
  const parity = await admin.evaluate(async (d) => {
    const res = await fetch("/local/giftcards/designs/preview", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ doc: d, format: "layout" }) });
    const server = await res.json();
    let worst = 0;
    let lines = 0;
    for (const t of server.texts) {
      const el = d.elements.find((e) => e.id === t.id);
      const mine = window.HolypixxGiftEditor.layout(el, server.values);
      if (mine.size !== t.size || mine.lines.length !== t.lines.length) return { ok: false, id: t.id, mine, server: t };
      mine.lines.forEach((l, i) => {
        lines++;
        worst = Math.max(worst, Math.abs(l.x - t.lines[i].x), Math.abs(l.baseline - t.lines[i].baseline), l.text === t.lines[i].text ? 0 : 99);
      });
    }
    return { ok: worst < 0.02, worst, lines };
  }, doc);
  check("éditeur et PDF : mêmes lignes, mêmes positions (au centième de point)", parity.ok && parity.lines > 8, JSON.stringify(parity).slice(0, 200));

  /* ---------- Modifier un texte ---------- */

  const titleEl = doc.elements.find((e) => e.type === "text" && e.font === "greatvibes");
  await clickElement(titleEl);
  await admin.waitForSelector("#ge-p-text");
  check("clic sur le titre : ses réglages s'affichent", (await admin.inputValue("#ge-p-text")) === "Bon cadeau");
  await admin.fill("#ge-p-text", "Joyeux Noël {pour}");
  await admin.locator("#ge-p-text").dispatchEvent("change");
  doc = await editorState();
  let title = doc.elements.find((e) => e.id === titleEl.id);
  check("champ tapé en français ({pour}) enregistré comme champ du bon", title.text === "Joyeux Noël {to}", title.text);
  check("…et rempli dans l'aperçu", (await admin.locator("#ge-board svg").textContent()).includes("Joyeux Noël Léa et Tom"));
  await admin.selectOption('#ge-props select[data-prop="font"]', "playfair");
  await admin.click('#ge-props .ge-seg[data-prop="style"] [data-value="italic"]');
  await admin.click('#ge-props .ge-swatches[data-prop="color"] [data-color="#b5694a"]');
  await admin.locator('#ge-props input[data-prop="size"]').fill("34");
  await admin.locator('#ge-props input[data-prop="size"]').dispatchEvent("change");
  doc = await editorState();
  title = doc.elements.find((e) => e.id === titleEl.id);
  check("police, style, couleur, taille", title.font === "playfair" && title.style === "italic" && title.color === "#b5694a" && title.size === 34, JSON.stringify(title).slice(0, 160));

  // Glisser à la souris, puis annuler et rétablir.
  const from = await boardPoint(title.x + 10, title.y + title.h / 2);
  await admin.mouse.move(from.x, from.y);
  await admin.mouse.down();
  await admin.mouse.move(from.x + 40, from.y + 30, { steps: 6 });
  await admin.mouse.up();
  doc = await editorState();
  const moved = doc.elements.find((e) => e.id === titleEl.id);
  check("glissé à la souris : le titre a bougé", moved.x > title.x + 15 && moved.y > title.y + 10, `${title.x},${title.y} → ${moved.x},${moved.y}`);
  await admin.click('[data-ge="undo"]');
  doc = await editorState();
  check("Annuler : le titre revient", doc.elements.find((e) => e.id === titleEl.id).x === title.x);
  await admin.click('[data-ge="redo"]');
  doc = await editorState();
  check("Rétablir : il repart", doc.elements.find((e) => e.id === titleEl.id).x === moved.x);
  await admin.keyboard.press("ArrowLeft");
  doc = await editorState();
  check("flèche du clavier : ajusté d'un point", doc.elements.find((e) => e.id === titleEl.id).x === moved.x - 1);

  /* ---------- Ajouter ---------- */

  const before = doc.elements.length;
  await admin.click('[data-ge="add-text"]');
  doc = await editorState();
  check("« Texte » : un texte ajouté et sélectionné", doc.elements.length === before + 1 && (await admin.inputValue("#ge-p-text")) === "Votre texte");
  await admin.fill("#ge-p-text", "");
  await admin.click('[data-ge="fields"]');
  await admin.click('.ge-menu [data-field="value"]');
  doc = await editorState();
  check("« Champ du bon » → Valeur : inséré dans le texte sélectionné", doc.elements[doc.elements.length - 1].text === "{value}" && (await admin.inputValue("#ge-p-text")) === "{valeur}");
  await admin.keyboard.press("Escape"); // désélectionne
  await clickElement(doc.elements[doc.elements.length - 1]);
  await admin.keyboard.press("Delete");
  doc = await editorState();
  check("Suppr : l'élément sélectionné est retiré", doc.elements.length === before);

  await admin.click('[data-ge="add-ellipse"]');
  await admin.click('#ge-props .ge-swatches[data-prop="fill"] [data-color="#e8c9bd"]');
  await admin.click('[data-ge-act="back"]');
  doc = await editorState();
  check("forme ajoutée, envoyée derrière", doc.elements.some((e) => e.type === "shape" && e.shape === "ellipse" && e.fill === "#e8c9bd"));

  const fileChooser = admin.waitForEvent("filechooser");
  await admin.click('[data-ge="add-image"]');
  await (await fileChooser).setFiles(PHOTO);
  await admin.waitForFunction(() => document.querySelector(".ge-root").geState.doc.elements.some((e) => e.type === "image"), null, { timeout: 30000 });
  doc = await editorState();
  const image = doc.elements.find((e) => e.type === "image");
  check("image envoyée (JPEG), posée à ses proportions", /^gdi_/.test(image.imageId) && Math.abs(image.w / image.h - 1.5) < 0.2, `${image.w}×${image.h}`);
  await admin.waitForFunction((id) => { const img = document.querySelector(`#ge-board image[href*="${id}"]`); return img && img.getBBox().width > 0; }, image.imageId, { timeout: 10000 });
  await admin.click('[data-ge-act="delete"]');
  check("supprimée : plus rien n'est sélectionné", !(await admin.evaluate(() => document.querySelector(".ge-root").geState.selected)));
  const bgChooser = admin.waitForEvent("filechooser");
  await admin.click('[data-ge-act="bg-image"]');
  await (await bgChooser).setFiles(PHOTO);
  await admin.waitForFunction(() => Boolean(document.querySelector(".ge-root").geState.doc.background.imageId), null, { timeout: 30000 });
  await admin.locator('#ge-props input[data-prop="bgOpacity"]').fill("20");
  await admin.locator('#ge-props input[data-prop="bgOpacity"]').dispatchEvent("change");
  doc = await editorState();
  check("image de fond, opacité 20 %", /^gdi_/.test(doc.background.imageId) && doc.background.opacity === 0.2);
  if (SHOTS) await admin.screenshot({ path: join(SHOTS, "modele-02-editeur.png") });

  // Aperçu PDF de la mise en page en cours.
  const preview = await admin.evaluate(async (d) => {
    const res = await fetch("/local/giftcards/designs/preview", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ doc: d }) });
    return { status: res.status, type: res.headers.get("content-type"), size: (await res.arrayBuffer()).byteLength };
  }, doc);
  check("« Aperçu PDF » : un PDF avec polices et image de fond", preview.status === 200 && preview.type === "application/pdf" && preview.size > 60000, JSON.stringify(preview));

  /* ---------- Enregistrer ---------- */

  await admin.fill("#ge-name", "Noël doré");
  await admin.click('[data-ge="save"]');
  await admin.waitForFunction(() => /Modèle enregistré/.test(document.querySelector(".ad-toast")?.textContent || ""), null, { timeout: 10000 });
  let designs = (await client.request("GET", "/api/admin/giftcards/designs")).designs;
  check("modèle enregistré, utilisé par défaut (premier modèle)", designs.length === 1 && designs[0].name === "Noël doré" && designs[0].isDefault &&
        designs[0].doc.elements.find((e) => e.id === titleEl.id).text === "Joyeux Noël {to}");
  await admin.click('[data-ge="close"]');
  await admin.waitForFunction(() => !document.querySelector(".ge-root"), null, { timeout: 5000 });
  await admin.waitForSelector('[data-design-thumb] svg', { timeout: 15000 });
  check("liste des modèles : aperçu, nom, « Par défaut »",
        /Noël doré/.test(await admin.textContent("#ad-gift-designs")) && /Par défaut/.test(await admin.textContent("#ad-gift-designs .ad-gd-card")));

  // Rouvrir : mêmes réglages ; fermer sans rien changer ne demande rien.
  await admin.click("[data-design-edit]");
  await admin.waitForSelector("#ge-board svg text");
  check("« Modifier » : le modèle se rouvre tel quel", (await editorState()).elements.find((e) => e.id === titleEl.id).font === "playfair");
  await admin.click('[data-ge="close"]');
  await admin.waitForFunction(() => !document.querySelector(".ge-root"), null, { timeout: 5000 });

  /* ---------- Un bon émis avec le modèle ---------- */

  await admin.click("#ad-gift-manual-toggle");
  await admin.waitForSelector('#ad-gift-manual [name="designId"]');
  check("bon à la main : choix de la mise en page, modèle par défaut choisi",
        (await admin.locator('#ad-gift-manual [name="designId"] option').count()) === 2 && (await admin.inputValue('#ad-gift-manual [name="designId"]')) === designs[0].id);
  await admin.fill('#ad-gift-manual [name="amount"]', "150");
  await admin.fill('#ad-gift-manual [name="fromName"]', "Mamie Jeanne");
  await admin.fill('#ad-gift-manual [name="toName"]', "Léa");
  await admin.fill('#ad-gift-manual [name="message"]', "Avec tout notre amour");
  await admin.click('#ad-gift-manual [type="submit"]');
  await admin.waitForSelector(".ad-gift-table tbody tr", { timeout: 10000 });
  const cards = (await client.request("GET", "/api/admin/giftcards")).cards;
  const card = cards[0];
  check("bon émis dans le modèle", card.designed === true);

  const voucher = await browser.newPage({ viewport: { width: 1200, height: 1000 } });
  voucher.on("pageerror", (err) => exceptions.push("bon: " + String(err)));
  await voucher.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const code = card.code.replace("-", "");
  await voucher.goto(`http://localhost:${SITE_PORT}/bon-cadeau?c=${code}&apercu=1`, { waitUntil: "domcontentloaded" });
  await voucher.waitForSelector("#gc-design:not([hidden]) svg", { timeout: 15000 });
  await voucher.waitForFunction(() => document.fonts.check('20px "hpx-playfair-italic"'), null, { timeout: 15000 });
  const designText = await voucher.textContent("#gc-design svg");
  check("page du bon : le bon dans sa mise en page (« Joyeux Noël Léa »), polices chargées", designText.includes("Joyeux Noël Léa") && designText.includes(card.code));
  check("…image de fond affichée", await voucher.evaluate(() => { const img = document.querySelector("#gc-design svg image"); return Boolean(img && img.getBBox().width > 100); }));
  check("…le petit mot n'est pas répété sous le bon", await voucher.isHidden("#gc-message"));
  if (SHOTS) await voucher.screenshot({ path: join(SHOTS, "modele-03-page-du-bon.png"), fullPage: true });
  const pdf = await voucher.evaluate(async (c) => {
    const res = await fetch(document.getElementById("gc-pdf").href);
    return { status: res.status, size: (await res.arrayBuffer()).byteLength };
  }, code);
  check("PDF du bon téléchargeable dans sa mise en page", pdf.status === 200 && pdf.size > 60000, JSON.stringify(pdf));

  // Changer la mise en page d'un bon déjà émis.
  const row = admin.locator(".ad-gift-table tbody tr", { hasText: card.code });
  await row.locator("[data-gift-design]").click();
  await admin.waitForSelector("#ad-gift-design");
  await admin.selectOption('#ad-gift-design [name="designId"]', "");
  await admin.click('#ad-gift-design [type="submit"]');
  await admin.waitForFunction(() => !document.getElementById("ad-gift-design"), null, { timeout: 10000 });
  await voucher.reload({ waitUntil: "domcontentloaded" });
  await voucher.waitForSelector("#gc-card:not([hidden])", { timeout: 15000 });
  check("« Mise en page » → présentation classique : la page du bon revient à l'affichage d'origine", await voucher.isHidden("#gc-design"));

  /* ---------- Dupliquer, par défaut, supprimer ---------- */

  await admin.click("[data-design-dup]");
  await admin.waitForFunction(() => document.querySelectorAll(".ad-gd-card[data-design-card]").length === 2, null, { timeout: 10000 });
  const copyCard = admin.locator(".ad-gd-card[data-design-card]", { hasText: "(copie)" });
  await copyCard.locator("[data-design-default]").click();
  await admin.waitForFunction(() => [...document.querySelectorAll(".ad-gd-card[data-design-card]")].some((c) => /\(copie\)/.test(c.textContent) && /Par défaut/.test(c.textContent)), null, { timeout: 10000 });
  designs = (await client.request("GET", "/api/admin/giftcards/designs")).designs;
  check("« Dupliquer » puis « Par défaut » sur la copie", designs.length === 2 && designs.find((x) => x.isDefault).name === "Noël doré (copie)");
  await copyCard.locator("[data-design-delete]").click();
  await admin.click("#ad-confirm-ok");
  await admin.waitForFunction(() => document.querySelectorAll(".ad-gd-card[data-design-card]").length === 1, null, { timeout: 10000 });
  check("« Supprimer » après confirmation", (await client.request("GET", "/api/admin/giftcards/designs")).designs.length === 1);

  /* ---------- Anglais, néerlandais ---------- */

  for (const [lang, field, save, add] of [["en", "{to}", "Save the design", "Card field"], ["nl", "{voor}", "Ontwerp opslaan", "Veld van de bon"]]) {
    await setLanguage(lang);
    await admin.goto(`${BASE}/#/bons-cadeaux`, { waitUntil: "domcontentloaded" });
    await admin.waitForSelector("[data-design-edit]", { timeout: 10000 });
    await admin.click("[data-design-edit]");
    await admin.waitForSelector("#ge-board svg text");
    const t = (await editorState()).elements.find((e) => e.id === titleEl.id);
    await clickElement(t);
    await admin.waitForSelector("#ge-p-text");
    const ui = await admin.innerText(".ge-root");
    const leftovers = ["Enregistrer", "Champ du bon", "Texte", "Police", "Couleur", "Taille", "Supprimer", "Dupliquer", "Fermer", "Aperçu"].filter((w) => ui.includes(w));
    check(`${lang.toUpperCase()} : éditeur traduit, champ affiché ${field}`,
          ui.includes(save) && ui.includes(add) && (await admin.inputValue("#ge-p-text")).includes(field) && !leftovers.length, leftovers.join(", "));
    if (SHOTS) await admin.screenshot({ path: join(SHOTS, `modele-04-${lang}.png`) });
    await admin.click('[data-ge="close"]');
  }
  await setLanguage("fr");

  /* ---------- Téléphone ---------- */

  await admin.setViewportSize({ width: 390, height: 844 });
  await admin.goto(`${BASE}/#/bons-cadeaux`, { waitUntil: "domcontentloaded" });
  await admin.waitForSelector("[data-design-edit]", { timeout: 10000 });
  check("téléphone : liste des modèles sans défilement horizontal", await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await admin.click("[data-design-edit]");
  await admin.waitForSelector("#ge-board svg text");
  await admin.waitForTimeout(400);
  const t = (await editorState()).elements.find((e) => e.id === titleEl.id);
  await clickElement(t);
  await admin.waitForSelector("#ge-p-text");
  check("téléphone : l'éditeur tient dans l'écran, toucher sélectionne",
        await admin.evaluate(() => document.querySelector(".ge-root").scrollWidth <= innerWidth + 1) && (await admin.locator("#ge-board svg").boundingBox()).width > 340);
  if (SHOTS) await admin.screenshot({ path: join(SHOTS, "modele-05-telephone.png"), fullPage: false });
} finally {
  check("aucune exception JavaScript", exceptions.length === 0, exceptions.join(" | "));
  await browser.close();
  site.close();
}

const failed = checks.filter((c) => !c.ok);
console.log(failed.length ? `\n${failed.length} vérification(s) en échec.` : `\n${checks.length} vérifications, toutes passent.`);
process.exit(failed.length ? 1 : 0);

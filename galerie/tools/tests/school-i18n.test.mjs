// Onglet « Écoles & clubs » en anglais et en néerlandais, dans un vrai
// navigateur, contre le vrai Worker local : liste des établissements, fiche
// (années, groupes, fiches parents, gamme et prix, composition labo,
// commandes, part de l'établissement, envois au labo), import et
// regroupement par enfant, présentation du module ; aucun reste de
// français, rien ne déborde sur téléphone.
//
//   npm run dev:local                      (depuis worker/)
//   node admin-server.mjs                  (depuis tools/, GALERIE_API=http://127.0.0.1:8788)
//   node tests/school-i18n.test.mjs        (depuis tools/ ; SHOTS=dossier pour les captures)

import { chromium } from "playwright";
import sharp from "sharp";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WorkerClient } from "../lib/client.mjs";
import { createTestAccount, localSql } from "./lib/testAccount.mjs";

const BASE = process.env.ADMIN_BASE || "http://127.0.0.1:4000";
const API = process.env.GALERIE_API || "http://127.0.0.1:8788";
const EXECUTABLE = process.env.CHROMIUM_PATH || undefined;
const SHOTS = process.env.SHOTS || "";

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined ? "  — " + detail : ""}`);
}

// Restes de français (et d'anglais dans la vue néerlandaise), comme dans
// dashboard-english et dashboard-nederlands.
const FRENCH_EN = /\b(votre|vos|les|des|avec|pour|une|sont|Enregistrer|Supprimer|Créer|Galeries?|Paramètres|Abonnement|Facturation|Boutique|Ajouter|Modifier|Aucune?)\b|[àâéèêçùô«»]/;
const FRENCH_NL = /\b(votre|vos|les|des|avec|pour|une|sont|Enregistrer|Supprimer|Créer|Galeries?|Paramètres|Facturation|Boutique|Ajouter|Modifier|Aucune?)\b|[àâçù«»]/;
const ENGLISH = /\b(the|your|you|with|and|Save|Delete|Create|Add|Edit|Settings|Galleries|Subscription|Billing|Sign out|Shop)\b/;
let dataTexts = [];
function leftovers(text, lang) {
  let t = text.replace(/Français|English|Nederlands/g, "");
  for (const d of dataTexts) t = t.split(d).join("");
  return t.split("\n").filter((line) => (lang === "en" ? FRENCH_EN.test(line) : FRENCH_NL.test(line) || ENGLISH.test(line))).slice(0, 8);
}

/* ---------- Un établissement complet, un club, une crèche ---------- */

const account = await createTestAccount(API, "ecole-i18n", { plan: "studio" });
const client = new WorkerClient({ api: API, ...account });
await client.login();
const RUN = Date.now().toString(36);
const school = await client.request("POST", "/api/admin/school/schools", { kind: "ecole", name: "Riverside", address: "Main Street 4, 4000 Liege", contactName: "Ann Lee" });
const yearId = school.yearId;
const { ids: [groupId] } = await client.request("POST", `/api/admin/school/years/${yearId}/groups`, { names: ["P1", "P2"] });
await client.request("POST", `/api/admin/school/years/${yearId}/starter-products`, {});
await client.request("POST", `/api/admin/school/years/${yearId}`, { status: "open", orderDeadline: "2030-06-04", lateDeadline: "2030-07-01", familyReminders: true });
await client.request("POST", `/api/admin/school/years/${yearId}/share`, { mode: "per_item", value: "1,50" });
await client.request("POST", "/api/admin/school/schools", { kind: "club", name: "FC Northside" });
await client.request("POST", "/api/admin/school/schools", { kind: "creche", name: "Little Stars" });
const shop = await client.request("GET", `/api/admin/school/years/${yearId}/shop`);
const product = (n) => shop.products.find((p) => p.name === n);
await client.request("POST", `/api/admin/school/products/${product("Pochette Classique").id}/lab`, {
  items: [{ idproduct: 1033, idpaper: 1, quantity: 1, label: "Planche 13×18 n°1033" }, { idproduct: 163, idpaper: 2, quantity: 2, label: "Planche 9×13 n°163" }],
});
// Les noms et descriptions de la gamme de départ sont des données du
// photographe : ils restent tels quels.
dataTexts = shop.products.flatMap((p) => [p.name, p.description]).filter(Boolean).sort((a, b) => b.length - a.length);

await localSql(API, `INSERT INTO families (id, email, created_at) VALUES ('fam_i18n_${RUN}', 'parent-${RUN}@test.invalid', 0)`);
const paidAt = Math.floor(Date.now() / 1000);
const order = (id, delivery) => `INSERT INTO school_orders (id, year_id, family_id, email, delivery, shipping_cents, amount_cents, fee_cents, status, stripe_session_id, created_at, paid_at)
  VALUES ('${id}', '${yearId}', 'fam_i18n_${RUN}', 'parent-${RUN}@test.invalid', '${delivery}', 0, 4600, 100, 'paid', 'cs_${id}', ${paidAt}, ${paidAt})`;
const line = (id, orderId, p, kid) => `INSERT INTO school_order_lines (id, order_id, child_id, group_id, product_id, photo_id, kind, name, description, price_cents, quantity)
  VALUES ('${id}', '${orderId}', '${kid}', '${groupId}', '${p.id}', 'ph_${id}', '${p.kind}', '${p.name}', '', ${p.priceCents}, 1)`;
await localSql(API, [
  order(`io1_${RUN}`, "school"), order(`io2_${RUN}`, "home"),
  line(`il1_${RUN}`, `io1_${RUN}`, product("Pochette Classique"), `kid1_${RUN}`),
  line(`il2_${RUN}`, `io1_${RUN}`, product("Tirage 13×18"), `kid2_${RUN}`),
  line(`il3_${RUN}`, `io2_${RUN}`, product("Tirage 13×18"), `kid1_${RUN}`),
].join("; "));
await client.request("POST", `/api/admin/school/years/${yearId}/batches`, { delivery: "school" });

// Photos d'une classe : 2 enfants (poses à 2 s d'écart), une sans heure.
const dir = await mkdtemp(join(tmpdir(), "holypixx-ecole-i18n-"));
const files = [];
async function shot(name, color, time) {
  let img = sharp({ create: { width: 600, height: 800, channels: 3, background: color } }).jpeg({ quality: 70 });
  if (time) img = img.withExif({ IFD0: { DateTime: time }, IFD2: { DateTimeOriginal: time } });
  const path = join(dir, name);
  await writeFile(path, await img.toBuffer());
  files.push(path);
}
await shot("IMG_0001.jpg", "#c98", "2026:10:07 09:00:00");
await shot("IMG_0002.jpg", "#c98", "2026:10:07 09:00:02");
await shot("IMG_0003.jpg", "#89c", "2026:10:07 09:01:00");
await shot("IMG_0004.jpg", "#89c", "2026:10:07 09:01:02");
await shot("no-time.jpg", "#777", null);

/* ---------- Navigateur ---------- */

const browser = await chromium.launch({
  ...(EXECUTABLE ? { executablePath: EXECUTABLE } : {}),
  args: ["--disable-features=LocalNetworkAccessChecks"],
});
const exceptions = [];

async function open(lang, viewport, who = account) {
  const context = await browser.newContext({ viewport, serviceWorkers: "block" });
  const page = await context.newPage();
  page.on("pageerror", (err) => exceptions.push(String(err)));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.fill('#ad-login-form [name="email"]', who.email);
  await page.fill('#ad-login-form [name="password"]', who.password);
  await page.click("#ad-login-submit");
  await page.waitForSelector("#ad-app:not([hidden])", { timeout: 15000 });
  await page.evaluate(async (l) => fetch("/local/account/language", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ language: l }) }), lang);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#ad-app:not([hidden])", { timeout: 15000 });
  // Le premier écran finit de s'afficher avant qu'on change d'écran.
  await page.waitForLoadState("networkidle");
  return { context, page };
}

// Texte de la vue, sans le bandeau d'inscription à la newsletter néerlandaise.
async function viewText(page) {
  return page.evaluate(() => {
    const clone = document.getElementById("ad-view").cloneNode(true);
    clone.querySelectorAll("#ad-nl-news, input, textarea").forEach((n) => n.remove());
    document.body.appendChild(clone);
    const text = clone.innerText;
    clone.remove();
    return text;
  });
}
async function noOverflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
}
async function capture(page, name) {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, name + ".png"), fullPage: true });
}
async function goto(page, hash, selector) {
  await page.evaluate((h) => { location.hash = h; }, hash);
  await page.waitForSelector(selector, { timeout: 30000, state: "attached" });
}

const EXPECT = {
  en: { list: "Schools, nurseries and clubs", kinds: ["School", "Sports club", "Nursery"], detail: ["School year", "Classes · ", "Parent cards", "Range and prices", "Orders · ", "School share", "Sending to the lab", "Print folder", "Lab: 1× Photo sheet 13×18 no. 1033 glossy + 2× Photo sheet 9×13 no. 163 lustre"],
    lab: ["BePhoto prints:", "Photo sheets laid out by the lab", "Lab cost ≈"], group: ["Drop the photos of class P1", "Children (2)", "To sort (1)", "Class photo"], teaser: /The module (is|will be) included in these plans:/ },
  nl: { list: "Scholen, kinderopvang en clubs", kinds: ["School", "Sportclub", "Kinderopvang"], detail: ["Schooljaar", "Klassen · ", "Oudersfiches", "Aanbod en prijzen", "Bestellingen · ", "Aandeel van de school", "Naar het labo", "Fotomapje", "Labo: 1× Fotovel 13×18 nr. 1033 glanzend + 2× Fotovel 9×13 nr. 163 zijdeglans"],
    lab: ["drukt BePhoto af:", "Fotovellen opgemaakt door het labo", "Labokosten ≈"], group: ["Sleep de foto's van klas P1", "Kinderen (2)", "Te sorteren (1)", "Klasfoto"], teaser: /De module (zit|komt) in deze formules:/ },
};

for (const lang of ["en", "nl"]) {
  const want = EXPECT[lang];
  const { context, page } = await open(lang, { width: 1300, height: 1000 });

  // Liste des établissements, et formulaire d'ajout.
  await goto(page, "#/scolaire", ".ad-grid");
  await page.click("#ad-sc-new");
  await page.waitForSelector("#ad-sc-form");
  let text = await viewText(page);
  check(`${lang} · liste : titre, types d'établissement et formulaire traduits`,
        text.includes(want.list) && want.kinds.every((k) => text.includes(k)) && leftovers(text, lang).length === 0, leftovers(text, lang).join(" | "));
  await capture(page, `${lang}-01-list`);

  // Fiche complète.
  await goto(page, `#/scolaire/${encodeURIComponent(school.id)}/${encodeURIComponent(yearId)}`, ".ad-sc-labacct");
  await page.waitForSelector(".ad-sc-share-docs");
  text = await viewText(page);
  check(`${lang} · fiche : années, groupes, fiches parents, gamme, commandes, part, envois au labo`,
        want.detail.every((k) => text.includes(k)) && leftovers(text, lang).length === 0,
        want.detail.filter((k) => !text.includes(k)).join(" / ") + " " + leftovers(text, lang).join(" | "));
  await page.click('[data-product] [data-lab-product]');
  await page.waitForSelector("[data-lab-cost]");
  await page.click(".ad-sc-lab-row .ad-vsel-btn");
  await page.waitForSelector(".ad-vsel-pop:not([hidden])");
  text = await viewText(page);
  check(`${lang} · composition labo : planches et coût traduits`,
        want.lab.every((k) => text.includes(k)) && leftovers(text, lang).length === 0,
        want.lab.filter((k) => !text.includes(k)).join(" / ") + " " + leftovers(text, lang).join(" | "));
  await capture(page, `${lang}-02-detail`);
  await page.keyboard.press("Escape");

  // Groupe : import et regroupement par enfant.
  await goto(page, `#/scolaire/groupe/${encodeURIComponent(groupId)}`, "#ad-sc-drop");
  if (lang === "en") {
    await page.setInputFiles("#ad-sc-files", files);
    await page.waitForSelector(".ad-sc-child", { timeout: 60000 });
    await page.waitForSelector(".ad-sc-unsorted");
  }
  await page.click(".ad-sc-unsorted [data-photo]");
  text = await viewText(page);
  check(`${lang} · groupe : import, enfants, photos à trier, sélection`,
        want.group.every((k) => text.includes(k)) && leftovers(text, lang).length === 0,
        want.group.filter((k) => !text.includes(k)).join(" / ") + " " + leftovers(text, lang).join(" | "));
  await capture(page, `${lang}-03-group`);
  await context.close();

  // Téléphone : rien ne déborde.
  const phone = await open(lang, { width: 390, height: 844 });
  await goto(phone.page, `#/scolaire/${encodeURIComponent(school.id)}/${encodeURIComponent(yearId)}`, ".ad-sc-labacct");
  await phone.page.waitForSelector(".ad-sc-share-docs");
  const detailFits = await noOverflow(phone.page);
  await capture(phone.page, `${lang}-04-phone-detail`);
  await goto(phone.page, `#/scolaire/groupe/${encodeURIComponent(groupId)}`, ".ad-sc-child");
  const groupFits = await noOverflow(phone.page);
  await capture(phone.page, `${lang}-05-phone-group`);
  check(`${lang} · sur téléphone, fiche et groupe tiennent dans la largeur`, detailFits && groupFits, `${detailFits} ${groupFits}`);
  await phone.context.close();
}

// Présentation du module, pour un compte sans le scolaire.
const free = await createTestAccount(API, "ecole-i18n-free", { plan: "" });
for (const lang of ["en", "nl"]) {
  const { context, page } = await open(lang, { width: 1300, height: 1000 }, free);
  try {
    await goto(page, "#/scolaire", ".ad-sc-teaser");
  } catch (err) {
    console.log(page.url(), (await page.innerText("body")).slice(0, 400));
    throw err;
  }
  const text = await viewText(page);
  check(`${lang} · présentation du module traduite`, EXPECT[lang].teaser.test(text) && leftovers(text, lang).length === 0, leftovers(text, lang).join(" | "));
  await capture(page, `${lang}-06-teaser`);
  await context.close();
}

check("aucune exception JavaScript", exceptions.length === 0, exceptions.join(" | "));

await browser.close();
await rm(dir, { recursive: true, force: true });
const failed = checks.filter((c) => !c.ok);
console.log(failed.length ? `\n${failed.length} vérification(s) en échec sur ${checks.length}.` : `\n${checks.length} vérifications, toutes passent.`);
process.exit(failed.length ? 1 : 0);

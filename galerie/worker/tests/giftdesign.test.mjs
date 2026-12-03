// Bons cadeaux personnalisés, sans réseau, sur une vraie base SQLite
// (schema.sql) et un faux R2 : validation d'un modèle, mise en page des
// textes (champs remplis, lignes vides retirées, réduction pour tenir dans
// la boîte), même calcul que l'éditeur, PDF avec polices et images, modèles
// du photographe (création, par défaut, copie, suppression), modèle recopié
// dans le bon (vente en ligne, à la main, changement), page du bon en SVG,
// images et polices servies.
//
//   node tests/giftdesign.test.mjs

import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import {
  normalizeDesign, layoutText, fillFields, buildDesignedPdf, renderDesignSvg, fontMetrics, textWidth, GIFT_FONTS,
} from "../src/giftdesign.js";
import { PDFDocument, PDFName } from "pdf-lib";
import { handleGiftAdmin, handleGiftPublic, handleGiftShop, serveGiftFont, giftValues, qrMatrix } from "../src/giftcards.js";

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined ? "  — " + detail : ""}`);
}
const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/* ---------- Fonctions pures ---------- */

check("champs : remplis ; ligne dont tous les champs sont vides retirée ; « · » orphelins retirés",
      fillFields("Pour {to}\n« {message} »\n{duration} · {package} · {value}\nTexte libre {inconnu}", { to: "Léa", message: "", duration: "", package: "20 photos", value: "220 €" }) ===
      "Pour Léa\n20 photos · 220 €\nTexte libre {inconnu}");

const m = fontMetrics("playfair-regular");
check("largeurs des polices : « A » mesuré, espacement des lettres ajouté", textWidth(m, "AA", 10, 0) > 10 && Math.abs(textWidth(m, "AA", 10, 1) - textWidth(m, "AA", 10, 0) - 2) < 1e-9);
check("toutes les familles ont leurs fichiers", GIFT_FONTS.every((f) => f.styles.every((s) => fontMetrics(`${f.key}-${s}`))));

const title = { type: "text", id: "t", x: 40, y: 40, w: 200, h: 40, text: "Un bon cadeau pour {to}", font: "playfair", style: "italic", size: 30, color: "#222222",
  align: "center", valign: "top", lineHeight: 1.2, spacing: 0, upper: false, opacity: 1 };
let lay = layoutText(title, { to: "Léa et Tom" });
check("texte trop long pour sa boîte : la taille baisse jusqu'à tenir", lay.size < 30 && lay.lines.length * lay.size * 1.2 <= 40.01, `${lay.size} pt, ${lay.lines.length} ligne(s)`);
check("centré : chaque ligne au milieu de la boîte", lay.lines.every((l) => Math.abs(l.x + l.width / 2 - 140) < 0.02));
lay = layoutText({ ...title, text: "court", size: 20, h: 100, valign: "middle", align: "right" }, {});
check("aligné à droite et centré verticalement", Math.abs(lay.lines[0].x + lay.lines[0].width - 240) < 0.02 && lay.lines[0].baseline > 80);
lay = layoutText({ ...title, text: "émoji 😍 et ŒUVRE", upper: true, h: 200 }, {});
check("caractère absent de la police retiré, majuscules", lay.lines.map((l) => l.text).join(" ") === "ÉMOJI ET ŒUVRE", lay.lines.map((l) => l.text).join("|"));

let norm = normalizeDesign({ orientation: "portrait", background: { color: "#ABCDEF", imageId: "../x" }, elements: [
  { type: "text", text: "x".repeat(2000), font: "comic", size: 999, color: "red", align: "justify" },
  { type: "image", imageId: "pas-bon" },
  { type: "image", imageId: "gdi_abcdefgh12", fit: "contain" },
  { type: "shape", shape: "line" },
  { type: "qr", w: 5 },
  { type: "script", x: 1 },
] });
const d = norm.doc;
check("validation : couleurs, police, taille, alignement, image et éléments inconnus écartés",
      d.orientation === "portrait" && d.background.color === "#abcdef" && d.background.imageId === "" && d.elements.length === 4 &&
      d.elements[0].text.length === 800 && d.elements[0].font === "montserrat" && d.elements[0].size === 160 && d.elements[0].color === "#222222" &&
      d.elements[0].align === "left" && d.elements[1].fit === "contain" && d.elements[2].stroke === "#222222" && d.elements[3].w === 30);
check("trop d'éléments : refusé", Boolean(normalizeDesign({ elements: Array.from({ length: 61 }, () => ({ type: "qr" })) }).error));

// L'éditeur recopie exactement le calcul du serveur.
const block = (text) => text.slice(text.indexOf("// DÉBUT DU CALCUL PARTAGÉ"), text.indexOf("// FIN DU CALCUL PARTAGÉ")).split("\n").map((l) => l.trim()).join("\n");
const workerBlock = block(await readFile(join(root, "src", "giftdesign.js"), "utf8"));
const editorBlock = block(await readFile(join(root, "..", "tools", "admin", "gift-editor.js"), "utf8"));
check("éditeur et serveur : même calcul de mise en page (bloc partagé identique)", workerBlock.length > 1500 && workerBlock === editorBlock);

const values = giftValues({ studioName: "Studio Julie", studioEmail: "julie@x.be", studioPhone: "", code: "ABCD2345", typedUrl: "julie.holypixx.com/bon-cadeau",
  amountCents: 22000, offerTitle: "Séance naissance", durationMin: 90, tierLabel: "", tierPhotos: 20, fromName: "Mamie", toName: "Léa", message: "", validUntil: 1824000000 });
const sp = (s) => String(s).replace(/[\u00a0\u202f]/g, " ");
check("valeurs des champs depuis le bon", sp(values.value) === "220,00 €" && values.code === "ABCD-2345" && values.package === "20 photos" && values.duration === "1 h 30" && values.message === "" && values.phone === "");

/* ---------- PDF et SVG ---------- */

const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEUlEQVR42mP8z8DwnwEJMDEgAQBOFAICJbs5XgAAAABJRU5ErkJggg==", "base64"));
const fullDoc = normalizeDesign({ orientation: "landscape", background: { color: "#f7f1ea", imageId: "gdi_background01" }, elements: [
  { type: "shape", shape: "rect", x: 14, y: 14, w: 567, h: 391, stroke: "#b08d57", strokeWidth: 0.8, radius: 10 },
  { type: "shape", shape: "ellipse", x: 400, y: 30, w: 80, h: 80, fill: "#e8c9bd", opacity: 0.6 },
  { type: "shape", shape: "line", x: 40, y: 200, w: 300, h: 4, stroke: "#333333", strokeWidth: 0.8 },
  { type: "image", imageId: "gdi_logo000001", x: 40, y: 330, w: 60, h: 60, fit: "contain" },
  { type: "image", imageId: "gdi_disparue01", x: 120, y: 330, w: 60, h: 60 },
  { ...title, text: "Bon cadeau pour {to}", spacing: 1.5 },
  { type: "text", x: 40, y: 220, w: 300, h: 30, text: "{value} · {code}", font: "montserrat", style: "bold", size: 12, upper: true, color: "#b08d57" },
  { type: "qr", x: 450, y: 250, w: 100, color: "#222222", background: "#ffffff" },
] }).doc;
const loads = [];
const pdf = await buildDesignedPdf(fullDoc, values, { qrMatrix: qrMatrix("https://julie.holypixx.com/bon-cadeau?c=ABCD2345"), loadImage: async (id) => { loads.push(id); return id === "gdi_disparue01" ? null : PNG; } });
// Polices embarquées dans un PDF (noms des polices de la page).
async function pdfFonts(bytes) {
  const doc = await PDFDocument.load(bytes);
  const page = doc.getPages()[0];
  const fonts = page.node.Resources().lookup(PDFName.of("Font"));
  return fonts ? fonts.keys().map((k) => String(fonts.lookup(k).lookup(PDFName.of("BaseFont")))) : [];
}
const pdfNames = (await pdfFonts(pdf)).join(" ");
check("PDF : une page A5, polices du modèle embarquées, images chargées (une image disparue est ignorée)",
      Buffer.from(pdf.subarray(0, 5)).toString() === "%PDF-" && /PlayfairDisplay/.test(pdfNames) && /Montserrat/.test(pdfNames) &&
      loads.sort().join(",") === "gdi_background01,gdi_disparue01,gdi_logo000001", `${pdf.length} octets`);
const svg = renderDesignSvg(fullDoc, values, { fontUrl: (k) => `https://w/api/giftfonts/${k}.ttf`, imageUrl: (i) => `https://w/img/${i}`, qr: { size: 29, path: "M0 0h1v1h-1z" } });
check("SVG : polices déclarées, textes échappés, images, QR",
      svg.includes('font-family:"hpx-playfair-italic"') && svg.includes("https://w/api/giftfonts/montserrat-bold.ttf") && sp(svg).includes("220,00 € · ABCD-2345") &&
      svg.includes("https://w/img/gdi_logo000001") && svg.includes('d="M0 0h1v1h-1z"') && !/<script/i.test(svg));
const evil = renderDesignSvg(normalizeDesign({ elements: [{ type: "text", x: 0, y: 0, w: 500, h: 50, text: "{to}" }] }).doc, { to: '<img src=x onerror="alert(1)">' }, { fontUrl: () => "", imageUrl: () => "", qr: null });
check("SVG : un nom saisi par l'acheteur ne peut pas injecter de balise", !evil.includes("<img") && evil.includes("&lt;img"));

/* ---------- Base SQLite et faux R2 ---------- */

function fakeD1(db) {
  const statement = (sql, args = []) => ({
    bind: (...v) => statement(sql, v),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
  });
  return { prepare: (sql) => statement(sql), batch: async (list) => { for (const st of list) await st.run(); } };
}
function fakeR2() {
  const store = new Map();
  return {
    store,
    async put(key, bytes) { store.set(key, new Uint8Array(bytes)); },
    async get(key) { const b = store.get(key); return b ? { arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) } : null; },
    async head(key) { return store.has(key) ? {} : null; },
    async delete(key) { store.delete(key); },
    async list({ prefix }) { return { objects: [...store.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
  };
}
const db = new DatabaseSync(":memory:");
db.exec(await readFile(join(root, "schema.sql"), "utf8"));
const env = { DB: fakeD1(db), TILES: fakeR2(), TOKEN_SECRET: "s", STRIPE_SECRET_KEY: "sk_test_faux", PUBLIC_SITE_ORIGIN: "https://www.holypixx.com", STUDIO_DOMAIN: "holypixx.com" };
const t = Math.floor(Date.now() / 1000);
const run = (sql, ...a) => db.prepare(sql).run(...a);
run(`INSERT INTO photographers (id, email, password_hash, password_salt, created_at, studio_name, stripe_account_id, stripe_charges_enabled, plan, plan_status, subdomain)
     VALUES ('ph', 'julie@x.be', 'x', 'x', ?, 'Studio Julie', 'acct_1', 1, 'pro', 'active', 'julie')`, t);
run(`INSERT INTO photographers (id, email, password_hash, password_salt, created_at, studio_name, plan, plan_status) VALUES ('ph2', 'autre@x.be', 'x', 'x', ?, 'Autre', 'pro', 'active')`, t);
run("INSERT INTO portfolios (photographer_id, handle, published, updated_at) VALUES ('ph', 'julie', 1, ?)", t);
run("INSERT INTO gift_settings (photographer_id, enabled, min_cents, validity_months, terms, updated_at) VALUES ('ph', 1, 2000, 12, '', ?)", t);
globalThis.fetch = async (url, init) => {
  if (String(url).includes("/checkout/sessions")) return { ok: true, status: 200, json: async () => ({ id: "cs_1", url: "https://checkout.stripe.test/cs_1" }) };
  if (String(url).includes("api.resend.com")) return { ok: true, status: 200, json: async () => ({}), text: async () => "" };
  throw new Error("Appel inattendu : " + url);
};
const req = (url, body, method = body !== undefined ? "POST" : "GET", ip = "1.1.1.1") =>
  new Request("https://w" + url, { method, headers: { "CF-Connecting-IP": ip, "content-type": "application/json" },
    body: body === undefined ? undefined : body instanceof Uint8Array ? body : JSON.stringify(body) });
const who = (id = "ph") => db.prepare("SELECT * FROM photographers WHERE id = ?").get(id);
const admin = (parts, body, method, id) => handleGiftAdmin(req("/api/admin/giftcards/" + parts.join("/"), body, method), env, who(id), parts);

let res = await admin(["designs", "fonts"]);
let body = await res.json();
check("éditeur : familles, largeurs des caractères, champs, formats et QR d'exemple",
      res.status === 200 && body.families.length === 7 && body.files["greatvibes-regular"].widths.length > 500 && !("b64" in body.files["greatvibes-regular"]) &&
      body.fields.includes("validity") && body.pages.portrait.h > body.pages.portrait.w && body.qr.path.startsWith("M"));

res = await admin(["designs", "images"], new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), "PUT");
check("image d'un autre format : refusée", res.status === 400);
res = await admin(["designs", "images"], PNG, "PUT");
const imageId = (await res.json()).imageId;
check("image PNG enregistrée", res.status === 201 && /^gdi_/.test(imageId) && env.TILES.store.has(`giftdesign/ph/${imageId}`));
res = await admin(["designs", "images", imageId]);
check("…et relue par l'éditeur", res.status === 200 && res.headers.get("content-type") === "image/png");
res = await admin(["designs", "images", imageId], undefined, "GET", "ph2");
check("…pas par un autre photographe", res.status === 404);

const docA = { orientation: "landscape", background: { color: "#f7f1ea" }, elements: [
  { type: "text", id: "titre", x: 40, y: 40, w: 300, h: 60, text: "Bon cadeau pour {to}", font: "greatvibes", size: 40 },
  { type: "image", id: "logo", x: 40, y: 330, w: 60, h: 60, imageId },
  { type: "qr", id: "qr", x: 450, y: 250, w: 100 },
] };
res = await admin(["designs"], { name: "", doc: docA });
check("modèle sans nom : refusé", res.status === 400);
res = await admin(["designs"], { name: "Noël doré", doc: docA });
body = await res.json();
const idA = body.savedId;
check("premier modèle : enregistré et utilisé par défaut", res.status === 200 && body.designs.length === 1 && body.designs[0].isDefault && body.designs[0].doc.elements.length === 3);
res = await admin(["designs"], { name: "Minimal", doc: { ...docA, background: { color: "#ffffff" } } });
const idB = (await res.json()).savedId;
res = await admin(["designs", idB], { name: "Minimal blanc" });
body = await res.json();
check("renommé, le premier reste par défaut", body.designs.find((x) => x.id === idB).name === "Minimal blanc" && body.designs.find((x) => x.id === idA).isDefault);
res = await admin(["designs", idB, "default"], {});
body = await res.json();
check("« Par défaut » : un seul modèle par défaut", body.designs.filter((x) => x.isDefault).map((x) => x.id).join() === idB);
res = await admin(["designs", idA, "duplicate"], {});
body = await res.json();
check("copie d'un modèle", body.designs.some((x) => x.name === "Noël doré (copie)" && !x.isDefault));
res = await admin(["designs", idA], { name: "Autre" }, "POST", "ph2");
check("modèle d'un autre photographe : introuvable", res.status === 404);
res = await admin(["designs", "preview"], { doc: docA });
check("aperçu PDF de la mise en page", res.status === 200 && res.headers.get("content-type") === "application/pdf" && (await res.arrayBuffer()).byteLength > 20000);
res = await admin(["designs", "preview"], { doc: docA, format: "layout" });
body = await res.json();
check("aperçu : mise en page des textes avec l'exemple (pour l'éditeur)", body.texts[0].id === "titre" && body.texts[0].lines[0].text.includes("Léa et Tom"));

/* ---------- Le modèle recopié dans les bons ---------- */

res = await admin(["manual"], { fromName: "Le studio", toName: "Zoé", amount: "80", email: "zoe@x.be" });
let created = await res.json();
let card = db.prepare("SELECT * FROM gift_cards WHERE id = ?").get(created.createdId);
check("bon à la main sans choix : modèle par défaut recopié", JSON.parse(card.design_json).background.color === "#ffffff" && created.cards.find((c) => c.id === card.id).designed);
res = await admin(["manual"], { fromName: "Le studio", toName: "Paul", amount: "80", designId: idA });
card = db.prepare("SELECT * FROM gift_cards WHERE id = ?").get((await res.json()).createdId);
check("…modèle choisi", JSON.parse(card.design_json).background.color === "#f7f1ea");
res = await admin(["manual"], { fromName: "Le studio", toName: "Max", amount: "80", designId: "" });
const classic = db.prepare("SELECT * FROM gift_cards WHERE id = ?").get((await res.json()).createdId);
check("…présentation classique", classic.design_json === "");

res = await handleGiftShop(req("/api/giftcard/julie/buy", { fromName: "Mamie", toName: "Léa", amount: "50", email: "mamie@x.be", returnUrl: "https://julie.holypixx.com/" }), env, "/api/giftcard/julie/buy");
const online = db.prepare("SELECT * FROM gift_cards WHERE id = ?").get((await res.json()).giftId);
check("bon vendu en ligne : modèle par défaut", JSON.parse(online.design_json).background.color === "#ffffff");

// Modifier le modèle ne change pas un bon déjà émis.
await admin(["designs", idA], { doc: { ...docA, background: { color: "#000000" } } });
check("modèle modifié ensuite : le bon garde sa mise en page", JSON.parse(db.prepare("SELECT design_json FROM gift_cards WHERE id = ?").get(card.id).design_json).background.color === "#f7f1ea");

const pub = (path, ip = "2.2.2.2") => handleGiftPublic(req(path, undefined, "GET", ip), env, path.split("?")[0]);
res = await pub(`/api/gift/${card.code}?apercu=1`);
const voucherBody = await res.json();
const voucher = voucherBody.voucher || {};
if (!voucherBody.voucher) console.log(res.status, JSON.stringify(voucherBody));
check("page du bon : le bon dans son modèle, en SVG, polices et images sur l'adresse du Worker",
      voucher.design && voucher.design.orientation === "landscape" && voucher.design.svg.includes("Bon cadeau pour Paul") &&
      voucher.design.svg.includes("https://w/api/giftfonts/greatvibes-regular.ttf") && voucher.design.svg.includes(`https://w/api/gift/${card.code}/design-image/${imageId}`));
check("bon en présentation classique : pas de modèle", (await (await pub(`/api/gift/${classic.code}?apercu=1`)).json()).voucher.design === null);
res = await pub(`/api/gift/${card.code}/design-image/${imageId}`);
check("image du modèle servie avec le bon", res.status === 200 && res.headers.get("content-type") === "image/png");
res = await pub(`/api/gift/${classic.code}/design-image/${imageId}`);
check("…pas avec un bon qui ne l'utilise pas", res.status === 404);
res = await pub(`/api/gift/${card.code}/pdf`);
check("PDF du bon dans son modèle", res.status === 200 && /GreatVibes/.test((await pdfFonts(new Uint8Array(await res.arrayBuffer()))).join(" ")));
res = await pub(`/api/gift/${classic.code}/pdf`);
check("PDF classique inchangé (polices standard)", res.status === 200 && /Times-Italic/.test((await pdfFonts(new Uint8Array(await res.arrayBuffer()))).join(" ")));

res = await admin([classic.id, "design"], { designId: idB });
check("bon déjà émis : mis dans un modèle", res.status === 200 && JSON.parse(db.prepare("SELECT design_json FROM gift_cards WHERE id = ?").get(classic.id).design_json).background.color === "#ffffff");
res = await admin([classic.id, "design"], { designId: "inconnu" });
check("…modèle inconnu refusé", res.status === 404);
res = await admin([classic.id, "design"], { designId: "" });
check("…retour à la présentation classique", db.prepare("SELECT design_json FROM gift_cards WHERE id = ?").get(classic.id).design_json === "");

res = await admin(["designs", idB, "default"], { off: true });
body = await res.json();
check("« Ne plus utiliser par défaut » : aucun modèle par défaut", !body.designs.some((x) => x.isDefault));
res = await admin(["manual"], { fromName: "Le studio", toName: "Léon", amount: "80" });
check("…les nouveaux bons reprennent la présentation classique", db.prepare("SELECT design_json FROM gift_cards WHERE id = ?").get((await res.json()).createdId).design_json === "");
res = await admin(["designs", idA, "delete"], {});
body = await res.json();
check("modèle supprimé ; les bons émis gardent leur mise en page",
      !body.designs.some((x) => x.id === idA) && JSON.parse(db.prepare("SELECT design_json FROM gift_cards WHERE id = ?").get(card.id).design_json).elements.length === 3);

res = serveGiftFont("/api/giftfonts/caveat-bold.ttf");
check("police servie à tous (page du bon), en cache", res.status === 200 && res.headers.get("access-control-allow-origin") === "*" && (await res.arrayBuffer()).byteLength > 20000);
check("nom de police inconnu ou détourné : 404", serveGiftFont("/api/giftfonts/../../x.ttf").status === 404 && serveGiftFont("/api/giftfonts/comic-regular.ttf").status === 404);

const failed = checks.filter((c) => !c.ok);
console.log(failed.length ? `\n${failed.length} vérification(s) en échec.` : `\n${checks.length} vérifications, toutes passent.`);
process.exit(failed.length ? 1 : 0);

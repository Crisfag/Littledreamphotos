// Protection des épreuves : taille choisie dans Paramètres (standard 1600,
// réduite 1200, petite 900 px) appliquée aux photos importées, et mention
// légale du filigrane dans la langue de la galerie, sur une seule ligne qui
// tient dans la largeur de la photo.
//
//   npm run dev:local                                         (depuis worker/)
//   GALERIE_API=http://127.0.0.1:8788 GALERIE_FORENSIC_KEY=… \
//     node admin-server.mjs                                  (depuis tools/)
//   node tests/epreuves.test.mjs

import { chromium } from "playwright";
import sharp from "sharp";
import { WorkerClient } from "../lib/client.mjs";
import { createTestAccount } from "./lib/testAccount.mjs";
import { watermarkSvg, noticeFontSize, noticeRows, AI_NOTICES } from "../lib/watermark.mjs";

const BASE = process.env.ADMIN_BASE || "http://127.0.0.1:4000";
const API = process.env.GALERIE_API || "http://127.0.0.1:8788";
const EXECUTABLE = process.env.CHROMIUM_PATH || undefined;

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined && !ok ? "  — " + detail : ""}`);
}

/* ---------- Le calque du filigrane ---------- */

for (const lang of ["fr", "en", "nl"]) {
  const svg = watermarkSvg({ width: 1600, height: 1068, text: "Studio · Client", lang }).toString();
  const notice = AI_NOTICES[lang].replace(/'/g, "&apos;");
  const lines = svg.split(notice).length - 1;
  check(`${lang} : mention dans la langue de la galerie, répétée sur plusieurs lignes`, lines >= 6, String(lines));
}
check("langue inconnue : mention en français", watermarkSvg({ width: 800, height: 600, text: "x", lang: "de" }).toString().includes("Retirer ce filigrane par IA"));
// La phrase tient dans la largeur, même avec la plus large des polices
// courantes (DejaVu Sans), mesurée réellement.
for (const [w, h] of [[1600, 1068], [1068, 1600], [900, 600], [600, 900]]) {
  for (const lang of ["fr", "en", "nl"]) {
    const size = noticeFontSize(w, h, lang);
    const probe = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${size * 3}"><rect width="100%" height="100%" fill="#fff"/><text x="${w / 2}" y="${size * 2}" text-anchor="middle" font-family="DejaVu Sans" font-size="${size}" font-weight="600" letter-spacing="${(size * 0.04).toFixed(1)}">${AI_NOTICES[lang].replace(/'/g, "&apos;")}</text></svg>`);
    const { data } = await sharp(probe).greyscale().raw().toBuffer({ resolveWithObject: true });
    let left = w, right = 0;
    for (let i = 0; i < data.length; i++) if (data[i] < 128) { left = Math.min(left, i % w); right = Math.max(right, i % w); }
    if (lang === "nl" || w === 600) check(`${w}×${h} ${lang} : une seule ligne entière (${Math.round((right - left) / w * 100)} % de la largeur)`, left > 4 && right < w - 4, `${left}–${right}`);
  }
}
check("lignes de la mention réparties sur toute la hauteur", (() => { const r = noticeRows(1068, 40); return r.length >= 4 && r[0] < 1068 * 0.2 && r[r.length - 1] > 1068 * 0.8; })());

/* ---------- Taille des épreuves, dans l'espace photographe ---------- */

const account = await createTestAccount(API, "epreuves");
const client = new WorkerClient({ api: API, ...account });
const slug = `epreuves-${Date.now().toString(36)}`;
await client.request("POST", "/api/admin/galleries", { slug, title: "Gezin Peeters", clientName: "Lotte Peeters", password: "mot-de-passe-epreuves", language: "nl" });
const big = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: "#8a9bb0" } }).jpeg().toBuffer();

const browser = await chromium.launch(EXECUTABLE ? { executablePath: EXECUTABLE } : {});
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
const exceptions = [];
page.on("pageerror", (err) => exceptions.push(String(err)));
await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());

async function upload(name) {
  return page.evaluate(async ({ slug, name, bytes }) => {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(bytes)], { type: "image/jpeg" }), name);
    const r = await fetch(`/local/galleries/${slug}/photos`, { method: "POST", body: form });
    return r.status;
  }, { slug, name, bytes: [...big] });
}

try {
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.fill('#ad-login-form [name="email"]', account.email);
  await page.fill('#ad-login-form [name="password"]', account.password);
  await page.click("#ad-login-submit");
  await page.waitForSelector("#ad-new-gallery", { timeout: 10000 });

  check("par défaut : épreuves en taille standard (1600 px)", (await upload("standard.jpg")) === 201 &&
        (await client.request("GET", `/api/admin/galleries/${slug}`)).photos.some((p) => p.width === 1600));

  await page.goto(`${BASE}/#/parametres`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#ad-proof-section", { timeout: 15000 });
  check("Paramètres : « Protection des épreuves », Standard coché, mention expliquée",
        await page.isChecked('#ad-proof-section [value="standard"]') && (await page.textContent("#ad-proof-section")).includes("Retirer ce filigrane par IA"));
  await page.check('#ad-proof-section [value="small"]');
  await page.waitForSelector(".ad-toast", { timeout: 10000 });
  check("« Petite » enregistrée", (await client.me()).photographer.proofSize === "small");

  check("import suivant : épreuve de 900 px", (await upload("petite.jpg")) === 201 &&
        (await client.request("GET", `/api/admin/galleries/${slug}`)).photos.some((p) => p.width === 900 && p.height === 600));
  // L'épreuve telle que le client la verra (tuiles réassemblées), pour l'œil.
  if (process.env.SCREENSHOT_DIR) {
    const small = (await client.request("GET", `/api/admin/galleries/${slug}`)).photos.find((p) => p.width === 900);
    const parts = [];
    let y = 0;
    for (let row = 0; row < small.rows; row++) {
      let x = 0, h = 0;
      for (let col = 0; col < small.cols; col++) {
        const buf = Buffer.from(await (await client.getTileResponse(small.id, 1, col, row)).arrayBuffer());
        const m = await sharp(buf).metadata();
        parts.push({ input: buf, left: x, top: y });
        x += m.width; h = m.height;
      }
      y += h;
    }
    await sharp({ create: { width: small.width, height: small.height, channels: 3, background: "#000" } }).composite(parts).jpeg().toFile(`${process.env.SCREENSHOT_DIR}/epreuve-nl-900.jpg`);
  }
  const bad = await client.request("POST", "/api/admin/account/defaults", { proofSize: "geante" }).then(() => 200, (e) => e.status || 400);
  check("taille inconnue refusée", bad === 400, String(bad));

  // Écran en néerlandais : la section est traduite.
  await page.evaluate(() => fetch("/local/account/language", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ language: "nl" }) }));
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#ad-proof-section", { timeout: 15000 });
  const nlText = await page.textContent("#ad-proof-section");
  check("en néerlandais : section traduite", nlText.includes("Bescherming van de proefbeelden") && nlText.includes("Klein") && !/Taille|Petite|Réduite/.test(nlText), nlText.slice(0, 200));
  await page.evaluate(() => fetch("/local/account/language", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ language: "fr" }) }));
  check("aucune erreur JavaScript", exceptions.length === 0, exceptions.join(" | "));
} finally {
  await browser.close();
}

const failed = checks.filter((c) => !c.ok).length;
console.log(`\n${checks.length - failed}/${checks.length} vérifications réussies`);
if (failed) process.exit(1);

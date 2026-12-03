// Part de l'établissement, contre le vrai Worker local : réglage (aucune,
// pourcentage, montant par article), calcul sur les commandes payées hors
// frais de port (un pack compte pour un article), relevé PDF en trois
// langues (API et relais de l'espace photographe), versement noté,
// reprise du réglage sur l'année suivante, cloisonnement ; puis la section
// de l'écran « Écoles & clubs ».
//
//   npm run dev:local                      (depuis worker/)
//   node admin-server.mjs                  (depuis tools/, GALERIE_API=http://127.0.0.1:8788)
//   node tests/schoolshare.test.mjs        (depuis tools/)

import { chromium } from "playwright";
import { WorkerClient } from "../lib/client.mjs";
import { createTestAccount, localSql } from "./lib/testAccount.mjs";
import { normalizeShare, shareFigures } from "../../worker/src/schoolshare.js";

const BASE = process.env.ADMIN_BASE || "http://127.0.0.1:4000";
const API = process.env.GALERIE_API || "http://127.0.0.1:8788";
const EXECUTABLE = process.env.CHROMIUM_PATH || undefined;

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined ? "  — " + detail : ""}`);
}

/* ---------- Sans réseau ---------- */

check("réglage : pourcentage en points de base, montant en centimes, bornes et saisies invalides refusées",
      normalizeShare({ mode: "percent", value: "12,5" }).value === 1250 && normalizeShare({ mode: "per_item", value: "1.50 €" }).value === 150 &&
      normalizeShare({ mode: "", value: "9" }).value === 0 && normalizeShare({ mode: "percent", value: "51" }).error &&
      normalizeShare({ mode: "per_item", value: "0" }).error && normalizeShare({ mode: "percent", value: "abc" }).error && normalizeShare({ mode: "autre" }).error);
const packLine = (id) => ({ id, order_id: "o1", child_id: "c1", product_id: "pack", name: "Pack", price_cents: 400, quantity: 1, pack_size: 3 });
const figures = shareFigures([
  { id: 1, order_id: "o1", child_id: "c1", product_id: "p", name: "Pochette", price_cents: 2400, quantity: 2, pack_size: 0 },
  packLine(2), packLine(3), packLine(4),
], "per_item", 150);
check("calcul : un pack (3 lignes) compte pour un article, ventes par produit triées",
      figures.articles === 3 && figures.salesCents === 6000 && figures.shareCents === 450 &&
      figures.products.map((p) => `${p.name}:${p.quantity}:${p.salesCents}`).join("|") === "Pochette:2:4800|Pack:1:1200",
      JSON.stringify(figures));

/* ---------- Un établissement, des commandes payées ---------- */

const account = await createTestAccount(API, "part", { plan: "studio" });
const client = new WorkerClient({ api: API, ...account });
await client.login();
async function call(method, path, body) {
  const r = await fetch(API + path, {
    method, headers: { authorization: `Bearer ${client.token}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const type = r.headers.get("content-type") || "";
  return { status: r.status, type, body: type.includes("json") ? await r.json() : Buffer.from(await r.arrayBuffer()) };
}
const RUN = Date.now().toString(36);
const school = await client.request("POST", "/api/admin/school/schools", { kind: "ecole", name: "École des Tilleuls", address: "Rue des Tilleuls 4, 4000 Liège", contactName: "Marie Dupont" });
const yearId = school.yearId;
const { ids: [groupId] } = await client.request("POST", `/api/admin/school/years/${yearId}/groups`, { names: ["P3"] });
await client.request("POST", `/api/admin/school/years/${yearId}/starter-products`, {});
await client.request("POST", `/api/admin/school/years/${yearId}`, { status: "open", orderDeadline: "2030-06-04", lateDeadline: "2030-07-01" });
const shop = await client.request("GET", `/api/admin/school/years/${yearId}/shop`);
const product = (n) => shop.products.find((p) => p.name === n);

await localSql(API, `INSERT INTO families (id, email, created_at) VALUES ('fam_a_${RUN}', 'a-${RUN}@test.invalid', 0), ('fam_b_${RUN}', 'b-${RUN}@test.invalid', 0)`);
const paidAt = Math.floor(Date.now() / 1000);
const order = (id, family, delivery, shipping, amount, status = "paid") => `INSERT INTO school_orders (id, year_id, family_id, email, delivery, shipping_cents, amount_cents, fee_cents, status, stripe_session_id, created_at, paid_at)
  VALUES ('${id}', '${yearId}', 'fam_${family}_${RUN}', '${family}-${RUN}@test.invalid', '${delivery}', ${shipping}, ${amount}, 100, '${status}', 'cs_${id}', ${paidAt}, ${status === "paid" ? paidAt : "NULL"})`;
const line = (id, orderId, p, price, qty, pack = 0) => `INSERT INTO school_order_lines (id, order_id, child_id, group_id, product_id, photo_id, kind, name, description, price_cents, quantity, pack_size)
  VALUES ('${id}', '${orderId}', 'kid_${orderId}', '${groupId}', '${p.id}', 'ph_${id}', '${p.kind}', '${p.name}', '', ${price}, ${qty}, ${pack})`;
const pochette = product("Pochette Classique");
const numerique = product("Fichier numérique HD");
await localSql(API, [
  order(`o1_${RUN}`, "a", "school", 0, 5600),
  order(`o2_${RUN}`, "b", "home", 650, 3050),
  order(`o3_${RUN}`, "b", "school", 0, 9900, "pending"),
  line(`l1_${RUN}`, `o1_${RUN}`, pochette, 2400, 2),
  line(`l2_${RUN}`, `o1_${RUN}`, numerique, 800, 1),
  line(`l3_${RUN}`, `o2_${RUN}`, numerique, 800, 1, 3), line(`l4_${RUN}`, `o2_${RUN}`, numerique, 800, 1, 3), line(`l5_${RUN}`, `o2_${RUN}`, numerique, 800, 1, 3),
  line(`l6_${RUN}`, `o3_${RUN}`, pochette, 9900, 1),
].join("; "));

let share = await call("GET", `/api/admin/school/years/${yearId}/share`);
check("sans réglage : ventes payées hors frais de port (commande en attente ignorée), aucune part",
      share.status === 200 && share.body.mode === "" && share.body.salesCents === 8000 && share.body.articles === 4 &&
      share.body.orders === 2 && share.body.families === 2 && share.body.shareCents === 0, JSON.stringify(share.body));

const bad = await call("POST", `/api/admin/school/years/${yearId}/share`, { mode: "percent", value: "75" });
check("un pourcentage au-delà de 50 % est refusé", bad.status === 400 && /50/.test(bad.body.error), bad.body.error);
share = await call("POST", `/api/admin/school/years/${yearId}/share`, { mode: "percent", value: "12,5" });
check("12,5 % des ventes : 10,00 € sur 80,00 €", share.status === 200 && share.body.mode === "percent" && share.body.value === 1250 && share.body.shareCents === 1000, JSON.stringify(share.body));
share = await call("POST", `/api/admin/school/years/${yearId}/share`, { mode: "per_item", value: "1,50" });
check("1,50 € par article : 4 articles (le pack compte pour un) = 6,00 €", share.body.shareCents === 600 && share.body.articles === 4, JSON.stringify(share.body));

const paid = await call("POST", `/api/admin/school/years/${yearId}/share/paid`, { paid: true });
share = await call("GET", `/api/admin/school/years/${yearId}/share`);
check("la part est notée versée, avec la date et le montant", paid.status === 200 && share.body.paidAt > 0 && share.body.paidCents === 600);

for (const lang of ["fr", "en", "nl"]) {
  const pdf = await call("GET", `/api/admin/school/years/${yearId}/share/statement?lang=${lang}`);
  check(`relevé PDF (${lang}) : un vrai PDF, nommé d'après l'établissement`,
        pdf.status === 200 && pdf.type === "application/pdf" && pdf.body.subarray(0, 5).toString() === "%PDF-" && pdf.body.length > 1000, `${pdf.status} ${pdf.body.length} octets`);
}

const other = await createTestAccount(API, "part-autre", { plan: "studio" });
const otherClient = new WorkerClient({ api: API, ...other });
await otherClient.login();
const peek = await fetch(`${API}/api/admin/school/years/${yearId}/share`, { headers: { authorization: `Bearer ${otherClient.token}` } });
const peekPdf = await fetch(`${API}/api/admin/school/years/${yearId}/share/statement`, { headers: { authorization: `Bearer ${otherClient.token}` } });
const peekSet = await fetch(`${API}/api/admin/school/years/${yearId}/share`, { method: "POST", headers: { authorization: `Bearer ${otherClient.token}`, "content-type": "application/json" }, body: JSON.stringify({ mode: "" }) });
check("un autre photographe n'atteint ni la part, ni le relevé, ni le réglage", peek.status === 404 && peekPdf.status === 404 && peekSet.status === 404);

const next = await client.request("POST", `/api/admin/school/schools/${school.id}/years`, { label: "2031-2032" });
const nextShare = await call("GET", `/api/admin/school/years/${next.id}/share`);
check("l'année suivante reprend le réglage, sans la mention « versée »",
      nextShare.body.mode === "per_item" && nextShare.body.value === 150 && !nextShare.body.paidAt && nextShare.body.salesCents === 0, JSON.stringify(nextShare.body));

/* ---------- Écran ---------- */

const browser = await chromium.launch({ ...(EXECUTABLE ? { executablePath: EXECUTABLE } : {}), args: ["--disable-features=LocalNetworkAccessChecks"] });
const page = await browser.newPage({ viewport: { width: 1300, height: 1000 }, acceptDownloads: true });
const exceptions = [];
page.on("pageerror", (err) => exceptions.push(String(err)));
await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
await page.goto(BASE, { waitUntil: "domcontentloaded" });
await page.fill('#ad-login-form [name="email"]', account.email);
await page.fill('#ad-login-form [name="password"]', account.password);
await page.click("#ad-login-submit");
await page.waitForSelector("#ad-tab-school:not([hidden])", { timeout: 15000 });
await page.goto(`${BASE}/#/scolaire/${encodeURIComponent(school.id)}/${encodeURIComponent(yearId)}`, { waitUntil: "domcontentloaded" });
await page.waitForSelector("#ad-sc-share-form", { timeout: 20000 });
let text = (await page.textContent("#ad-sc-share")).replace(/\s+/g, " ");
check("la section montre les ventes, la part (1,50 € par article) et la mention « versée »",
      /80,00 €/.test(text) && /6,00 €/.test(text) && /1,50 € par article vendu/.test(text) && /Versée/.test(text), text.slice(0, 260));

await page.click('[data-share-paid="0"]');
await page.waitForSelector('[data-share-paid="1"]');
await page.selectOption('#ad-sc-share-form [name="mode"]', "percent");
check("choisir le pourcentage affiche l'unité %", (await page.textContent("[data-share-unit]")) === "%");
await page.fill('#ad-sc-share-form [name="value"]', "10");
await page.click('#ad-sc-share-form [type="submit"]');
await page.waitForFunction(() => /10 % des ventes/.test(document.querySelector("#ad-sc-share")?.textContent || ""));
text = (await page.textContent("#ad-sc-share")).replace(/\s+/g, " ");
check("enregistrer 10 % : part de 8,00 €, à verser", /8,00 €/.test(text) && /À verser/.test(text), text.slice(0, 260));
const download = await Promise.all([page.waitForEvent("download"), page.click('#ad-sc-share a[href$="lang=nl"]')]).then(([d]) => d);
const file = await download.path();
const bytes = (await import("node:fs")).readFileSync(file);
check("le relevé en néerlandais se télécharge depuis l'écran (relais de l'espace photographe)",
      bytes.subarray(0, 5).toString() === "%PDF-" && /releve-ecole-des-tilleuls/.test(download.suggestedFilename()), download.suggestedFilename());
if (process.env.SCREENSHOT_DIR) await page.locator("#ad-sc-share").screenshot({ path: `${process.env.SCREENSHOT_DIR}/ecole-part.png` });
await page.selectOption('#ad-sc-share-form [name="mode"]', "");
check("« Aucune part » cache la valeur", await page.locator("[data-share-value]").isHidden());
check("aucune exception JavaScript", exceptions.length === 0, exceptions.join(" | "));
await browser.close();

const failed = checks.filter((c) => !c.ok);
console.log(failed.length ? `\n${failed.length} vérification(s) en échec.` : `\n${checks.length} vérifications, toutes passent.`);
process.exit(failed.length ? 1 : 0);

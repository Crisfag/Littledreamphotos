// Mini-site personnalisable, de bout en bout, contre le vrai Worker local :
// éditeur avec aperçu en direct (palette, couverture, catégories à partir
// d'un modèle, forfaits, photo de carte, avis), limites de la formule
// Découverte (2 catégories, mention Holypixx), page publique (cartes,
// page de catégorie avec forfaits et options, couleurs, langue), aperçu
// protégé par jeton, et pages de catégorie sous l'adresse d'un studio Pro
// (référencement, plan du site). Autonome.
//
//   npm run dev:local                      (depuis worker/)
//   node admin-server.mjs                  (depuis tools/, GALERIE_API=http://127.0.0.1:8788)
//   node tests/minisite.test.mjs           (depuis tools/)

import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { WorkerClient } from "../lib/client.mjs";
import { createTestAccount, setTestPlan } from "./lib/testAccount.mjs";
import { hostFetch } from "./lib/hostFetch.mjs";

const BASE = process.env.ADMIN_BASE || "http://127.0.0.1:4000";
const API = process.env.GALERIE_API || "http://127.0.0.1:8788";
const EXECUTABLE = process.env.CHROMIUM_PATH || undefined;
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const WEB_DIR = join(REPO_ROOT, "galerie", "web");
const PHOTOS = ["maternite-01.jpeg", "maternite-02.jpeg", "famille-01.jpeg"].map((f) => join(REPO_ROOT, "images", f.startsWith("famille") ? "famille" : "maternite", f));
const SITE_PORT = Number(process.env.SITE_PORT || 8000);
const SHOTS = process.env.MINISITE_SHOTS || "";

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined ? "  — " + detail : ""}`);
}

const account = await createTestAccount(API, "minisite", { plan: null });
const client = new WorkerClient({ api: API, ...account });
const stamp = Date.now().toString(36);
const HANDLE = `site-${stamp}`;

/* ---------- Site principal local ---------- */

const TYPES = { html: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8" };
const site = createServer(async (req, res) => {
  const pathname = req.url.split("?")[0];
  try {
    let body = await readFile(join(WEB_DIR, pathname));
    const ext = pathname.split(".").pop();
    if (ext === "html" && req.headers["user-agent"]?.includes("Chrome")) body = body.toString().replace(/api: "[^"]*"/, `api: "${API}"`);
    res.writeHead(200, { "content-type": TYPES[ext] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((resolve, reject) => { site.once("error", reject); site.listen(SITE_PORT, "localhost", resolve); });

const browser = await chromium.launch({ ...(EXECUTABLE ? { executablePath: EXECUTABLE } : {}), args: ["--disable-features=LocalNetworkAccessChecks"] });
const exceptions = [];

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  page.on("pageerror", (err) => exceptions.push("admin: " + err));
  page.on("dialog", (d) => d.accept());
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#ad-login-form", { timeout: 10000 });
  await page.fill('#ad-login-form [name="email"]', account.email);
  await page.fill('#ad-login-form [name="password"]', account.password);
  await page.click("#ad-login-submit");
  await page.waitForSelector("#ad-new-gallery", { timeout: 10000 });

  await page.click("#ad-tab-portfolio");
  await page.waitForSelector("#ad-pf-form", { timeout: 10000 });
  check("sans portfolio enregistré, l'éditeur attend l'adresse", await page.isDisabled("#ad-pf-design"));
  await page.setInputFiles("#ad-pf-files", PHOTOS);
  await page.waitForFunction(() => document.querySelectorAll(".ad-pf-photo").length === 3, null, { timeout: 60000 });
  await page.fill('#ad-pf-form [name="handle"]', HANDLE);
  await page.fill('#ad-pf-form [name="city"]', "Namur");
  await page.check('#ad-pf-form [name="published"]');
  await page.click("#ad-pf-save");
  await page.waitForSelector("#ad-pf-link", { timeout: 10000 });
  const photos = (await client.request("GET", "/api/admin/portfolio")).photos;

  /* ---------- Éditeur ---------- */

  await page.click("#ad-pf-design");
  await page.waitForSelector(".se-root", { timeout: 5000 });
  const frame = page.frameLocator("#se-frame");
  await frame.locator("#pf-page:not([hidden])").waitFor({ timeout: 15000 });
  check("l'éditeur s'ouvre avec l'aperçu du vrai site à côté", (await frame.locator("#pf-studio").textContent()) !== "" && await page.isVisible(".se-panel"));

  await page.click('[data-preset="nuit"]');
  await page.waitForFunction(() => {
    const f = document.querySelector("#se-frame");
    return getComputedStyle(f.contentDocument?.body || document.body).backgroundColor === "rgb(20, 17, 16)";
  }, null, { timeout: 5000 }).catch(() => {});
  // L'aperçu est sur une autre origine : on lit son style par l'aperçu lui-même.
  const nightBg = await frame.locator("body").evaluate((b) => getComputedStyle(b).backgroundColor);
  check("une palette change les couleurs de l'aperçu aussitôt", nightBg === "rgb(20, 17, 16)", nightBg);

  await page.click('[data-tab="home"]');
  await page.fill('[data-k="hero.title"]', "Douceur & lumière");
  await page.fill('[data-k="hero.cta2.label"]', "Voir mes séances");
  await page.selectOption('[data-k="hero.cta2.target"]', "categories");
  await frame.locator("#pf-studio", { hasText: "Douceur & lumière" }).waitFor({ timeout: 5000 });
  check("le titre de la couverture s'écrit en direct dans l'aperçu", true);
  check("un second bouton s'ajoute sur la couverture", (await frame.locator("#pf-hero-cta2").textContent()) === "Voir mes séances");

  await page.click('[data-tab="categories"]');
  await page.click('[data-act="add-cat"][data-template="grossesse"]');
  await frame.locator("#pf-cat:not([hidden])").waitFor({ timeout: 5000 });
  check("une catégorie créée depuis un modèle ouvre sa page dans l'aperçu",
        (await frame.locator("#pf-cat-title").textContent()) === "Grossesse" && (await frame.locator(".pf-package").count()) === 3 &&
        (await frame.locator(".pf-package-hl .pf-package-badge").textContent()) === "Le plus demandé");
  check("l'adresse de la page suit le nom", (await page.inputValue("[data-slug]")) === "grossesse");
  await page.click('[data-pick="categories.0.coverId"]');
  await page.click(`.se-picker [data-photo="${photos[1].id}"]`);
  await page.click('.se-picker [data-picker="ok"]');
  await frame.locator(`#pf-cat-cover[src*="${photos[1].id}"]`).waitFor({ timeout: 5000 });
  check("la photo de la carte devient la grande image de la page (lue avec le jeton d'aperçu)",
        await frame.locator("#pf-cat-cover").evaluate((img) => new Promise((r) => (img.complete ? r(img.naturalWidth > 0) : img.addEventListener("load", () => r(img.naturalWidth > 0))))));
  await page.click('.se-pack-toggle[aria-expanded="true"]').catch(() => {});
  const priceInput = page.locator('[data-k="categories.0.packages.0.price"]');
  if (!(await priceInput.count())) await page.locator(".se-pack-toggle").first().click();
  await page.fill('[data-k="categories.0.packages.0.price"]', "210");
  await frame.locator(".pf-package-price strong", { hasText: "210 €" }).waitFor({ timeout: 5000 });
  check("le prix d'un forfait se met à jour dans l'aperçu", true);

  await page.click('[data-act="back-cats"]');
  await page.click('[data-act="add-cat"][data-template="naissance"]');
  await page.click('[data-act="back-cats"]');
  check("formule Découverte : au-delà de 2 catégories, l'éditeur propose Essentiel", await page.isVisible(".se-limit") && !(await page.locator('[data-act="add-cat"]').count()));
  await frame.locator("#prestations:not([hidden])").waitFor({ timeout: 5000 });
  const firstPrice = await frame.locator("#pf-cards .pf-card-price").first().textContent();
  check("l'accueil de l'aperçu montre les deux cartes, avec leur prix de départ",
        (await frame.locator("#pf-cards .pf-card").count()) === 2 && firstPrice.includes("210"), firstPrice);

  await page.click('[data-tab="sections"]');
  await page.click('[data-act="add-review"]');
  await page.fill('[data-k="testimonials.items.0.quote"]', "Une séance magique, des photos **sublimes**.");
  await page.fill('[data-k="testimonials.items.0.name"]', "Camille");
  await frame.locator("#avis:not([hidden]) .pf-review strong", { hasText: "sublimes" }).waitFor({ timeout: 5000 });
  check("un avis s'ajoute, le **gras** est rendu", true);
  check("formule Découverte : la mention Holypixx ne se retire pas", await page.isDisabled('[data-k="footer.credit"]'));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/editeur-accueil.png` });

  await page.click("#se-save");
  await page.waitForFunction(() => document.querySelector("#se-dirty")?.hidden === true, null, { timeout: 10000 });
  const saved = await client.request("GET", "/api/admin/portfolio");
  check("enregistré : le site garde les 2 catégories, la palette, le titre et l'avis",
        saved.site.categories.length === 2 && saved.site.theme.background === "#141110" && saved.site.hero.title === "Douceur & lumière" &&
        saved.site.categories[0].coverId === photos[1].id && saved.site.categories[0].packages[0].price === "210" && saved.site.testimonials.items.length === 1);

  // Le téléphone : l'aperçu se resserre.
  await page.click('[data-device="phone"]');
  const phoneWidth = await page.locator("#se-frame").evaluate((f) => f.style.width);
  check("le bouton Téléphone montre l'aperçu en largeur de téléphone", phoneWidth === "390px", phoneWidth);
  await page.click("#se-close");
  await page.waitForSelector(".se-root", { state: "detached", timeout: 5000 });
  check("l'onglet Portfolio résume les catégories du site", (await page.textContent(".ad-pf-site")).includes("Grossesse, Naissance"));

  /* ---------- Limites côté Worker ---------- */

  const third = await client.request("PUT", "/api/admin/portfolio/site", {
    site: { ...saved.site, categories: [...saved.site.categories, { title: "Famille", packages: [] }] },
  }).catch((e) => e);
  check("le Worker refuse une 3e catégorie en formule Découverte", third.status === 400 && /formule Découverte permet 2/.test(third.message || ""), third.message);
  const reserved = await client.request("PUT", "/api/admin/portfolio/site", {
    site: { ...saved.site, categories: [{ ...saved.site.categories[0], slug: "reserver" }] },
  }).catch((e) => e);
  check("une adresse de page réservée est refusée", reserved.status === 400 && /réservée/.test(reserved.message || ""));
  const creditOff = await client.request("PUT", "/api/admin/portfolio/site", { site: { ...saved.site, footer: { text: "", credit: false } } });
  check("formule Découverte : la mention reste, même demandée sans", creditOff.site.footer.credit === true);
  const bogus = await client.request("PUT", "/api/admin/portfolio/site", {
    site: { ...saved.site, theme: { ...saved.site.theme, accent: "red;}body{display:none", titleFont: "comic" }, hero: { ...saved.site.hero, photoIds: ["pf_inexistante"] } },
  });
  check("couleurs, polices et photos inconnues sont remplacées par des valeurs sûres",
        /^#[0-9a-f]{6}$/.test(bogus.site.theme.accent) && bogus.site.theme.titleFont === "cormorant" && bogus.site.hero.photoIds.length === 0, JSON.stringify(bogus.site.theme));
  await client.request("PUT", "/api/admin/portfolio/site", { site: saved.site });

  /* ---------- Jeton d'aperçu ---------- */

  const badToken = await fetch(`${API}/api/portfolio/_preview/photo/${photos[0].id}?t=faux`);
  const goodToken = await fetch(`${API}/api/portfolio/_preview/photo/${photos[0].id}?t=${encodeURIComponent(saved.preview.token)}`);
  check("les photos de l'aperçu ne se lisent qu'avec le jeton signé", badToken.status === 403 && goodToken.status === 200);

  /* ---------- Page publique ---------- */

  const visitor = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  visitor.on("pageerror", (err) => exceptions.push("visiteur: " + err));
  await visitor.goto(`http://localhost:${SITE_PORT}/portfolio.html?s=${HANDLE}`, { waitUntil: "domcontentloaded" });
  await visitor.waitForSelector("#pf-page:not([hidden])", { timeout: 10000 });
  check("le site publié reprend les couleurs et le titre de l'éditeur",
        (await visitor.evaluate(() => getComputedStyle(document.body).backgroundColor)) === "rgb(20, 17, 16)" && (await visitor.textContent("#pf-studio")) === "Douceur & lumière");
  check("les cartes des catégories mènent à leur page", (await visitor.locator("#pf-cards .pf-card").count()) === 2 &&
        (await visitor.getAttribute("#pf-cards .pf-card >> nth=0", "href")).endsWith(`?s=${HANDLE}&c=grossesse`));
  check("la mention « Site créé avec Holypixx » est affichée (Découverte)", await visitor.isVisible("#pf-credit"));
  if (SHOTS) await visitor.screenshot({ path: `${SHOTS}/public-accueil.png`, fullPage: true });
  await visitor.click("#pf-cards .pf-card >> nth=0");
  await visitor.waitForURL(/c=grossesse/);
  await visitor.waitForSelector("#pf-cat:not([hidden])", { timeout: 10000 });
  check("page de catégorie : titre, forfaits, options et note",
        (await visitor.textContent("#pf-cat-title")) === "Grossesse" && (await visitor.locator(".pf-package").count()) === 3 &&
        (await visitor.locator(".pf-options li").count()) === 3 && (await visitor.textContent("#pf-cat-note")).includes("acompte"));
  check("un élément non compris est barré et annoncé aux lecteurs d'écran",
        (await visitor.locator(".pf-package >> nth=0").locator(".pf-no").count()) === 1 && (await visitor.locator(".pf-package").nth(0).locator(".pf-no .pf-sr").textContent()).includes("non compris"));
  check("sans réservation en ligne, le bouton du forfait mène au contact", (await visitor.getAttribute(".pf-package >> nth=0 >> .pf-btn", "href")) === "#contact");
  check("le titre de l'onglet et la catégorie voisine", (await visitor.title()).startsWith("Grossesse — ") && (await visitor.locator("#pf-cat-more .pf-card").count()) === 1);
  if (SHOTS) await visitor.screenshot({ path: `${SHOTS}/public-categorie.png`, fullPage: true });
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  phone.on("pageerror", (err) => exceptions.push("téléphone: " + err));
  await phone.goto(`http://localhost:${SITE_PORT}/portfolio.html?s=${HANDLE}&c=grossesse`, { waitUntil: "domcontentloaded" });
  await phone.waitForSelector("#pf-cat:not([hidden])", { timeout: 10000 });
  check("sur téléphone, la page de catégorie tient dans la largeur", await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await phone.click("#pf-menu-btn");
  check("sur téléphone, le menu s'ouvre", await phone.waitForSelector("#pf-nav-contact", { state: "visible", timeout: 3000 }).then(() => true, () => false) &&
        (await phone.getAttribute("#pf-menu-btn", "aria-expanded")) === "true");
  if (SHOTS) await phone.screenshot({ path: `${SHOTS}/public-telephone.png`, fullPage: true });

  // Langue du site : libellés de la page en anglais, texte du photographe intact.
  await client.request("PUT", "/api/admin/portfolio/site", { site: { ...saved.site, lang: "en" } });
  await visitor.goto(`http://localhost:${SITE_PORT}/portfolio.html?s=${HANDLE}&c=grossesse`, { waitUntil: "domcontentloaded" });
  await visitor.waitForSelector("#pf-cat:not([hidden])", { timeout: 10000 });
  check("site en anglais : libellés traduits, textes du photographe inchangés",
        (await visitor.textContent("#pf-cat-options-title")) === "Optional extras" && (await visitor.textContent("#pf-cat-title")) === "Grossesse" &&
        (await visitor.textContent("#pf-nav-contact")) === "Contact me" && (await visitor.locator(".pf-package-price strong").first().textContent()).includes("€210"));
  await client.request("PUT", "/api/admin/portfolio/site", { site: saved.site });

  /* ---------- Essentiel : catégories illimitées, mention retirable ---------- */

  await setTestPlan(API, account.email, "essentiel");
  const more = await client.request("PUT", "/api/admin/portfolio/site", {
    site: { ...saved.site, footer: { text: "Studio sur rendez-vous", credit: false }, categories: [...saved.site.categories, { title: "Famille", packages: [{ name: "Mini", price: "Sur devis", items: [] }] }, { title: "Brouillon", hidden: true }] },
  });
  check("Essentiel : une 3e catégorie est acceptée et la mention se retire", more.site.categories.length === 4 && more.site.footer.credit === false);
  const pub = await (await fetch(`${API}/api/portfolio/${HANDLE}`)).json();
  check("une catégorie masquée n'est pas publiée", pub.site.categories.length === 3 && !pub.site.categories.some((c) => c.title === "Brouillon"));
  await visitor.goto(`http://localhost:${SITE_PORT}/portfolio.html?s=${HANDLE}&c=famille`, { waitUntil: "domcontentloaded" });
  await visitor.waitForSelector("#pf-cat:not([hidden])", { timeout: 10000 });
  check("un prix en texte (« Sur devis ») s'affiche tel quel, sans mention Holypixx",
        (await visitor.textContent(".pf-package-price strong")) === "Sur devis" && !(await visitor.isVisible("#pf-credit")) &&
        (await visitor.textContent("#pf-foot-text")) === "Studio sur rendez-vous");

  /* ---------- Pro : pages de catégorie sous l'adresse du studio ---------- */

  await setTestPlan(API, account.email, "pro");
  const SUB = `ms${stamp}`.slice(0, 20);
  await client.request("POST", "/api/admin/account/subdomain", { subdomain: SUB });
  const host = { host: `${SUB}.holypixx.com` };
  const catPage = await hostFetch(`${API}/grossesse`, { headers: host });
  const catHtml = await catPage.text();
  check("julie.holypixx.com/grossesse sert la page de la catégorie, avec son référencement",
        catPage.status === 200 && catHtml.includes(`<link rel="canonical" href="https://${SUB}.holypixx.com/grossesse" />`) &&
        catHtml.includes("<title>Grossesse — ") && /"@type":"Service"/.test(catHtml) && catHtml.includes('"price":"210.00"'));
  const unknown = await hostFetch(`${API}/inconnue`, { headers: host });
  check("une adresse de catégorie inconnue ne sert pas le portfolio", unknown.status === 404);
  const hidden = await hostFetch(`${API}/brouillon`, { headers: host });
  check("une catégorie masquée n'a pas de page publique", hidden.status === 404);
  const sitemap = await (await hostFetch(`${API}/sitemap.xml`, { headers: host })).text();
  check("le plan du site liste l'accueil et chaque catégorie",
        sitemap.includes(`<loc>https://${SUB}.holypixx.com/</loc>`) && sitemap.includes(`<loc>https://${SUB}.holypixx.com/grossesse</loc>`) &&
        sitemap.includes(`<loc>https://${SUB}.holypixx.com/famille</loc>`) && !sitemap.includes("brouillon"));
  const home = await (await hostFetch(`${API}/`, { headers: host })).text();
  check("l'accueil du studio annonce ses catégories dans les données structurées", home.includes(`"url":"https://${SUB}.holypixx.com/grossesse"`));

  check("aucune exception JavaScript", exceptions.length === 0, exceptions.join(" | "));
} finally {
  await browser.close();
  site.close();
  await client.request("POST", "/api/admin/account/delete", { confirm: "SUPPRIMER", password: account.password }).catch(() => {});
}

const failed = checks.filter((c) => !c.ok);
console.log(`\n${checks.length} vérifications, ${failed.length ? failed.length + " en échec" : "toutes passent"}.`);
process.exit(failed.length ? 1 : 0);

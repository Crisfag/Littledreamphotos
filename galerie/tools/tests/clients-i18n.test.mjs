// Onglets Clients et Devis & contrats en anglais et en néerlandais : liste,
// fiche (onglets, formulaire des dates), devis, modèles de contrat, erreurs
// du serveur traduites, sélecteur de fiche client. Aucun reste de français
// (hors textes juridiques des contrats, rédigés en français), rien ne
// déborde en largeur de téléphone.
//
//   npm run dev:local                                         (depuis worker/)
//   GALERIE_API=http://127.0.0.1:8788 GALERIE_FORENSIC_KEY=… \
//     node admin-server.mjs                                  (depuis tools/)
//   node tests/clients-i18n.test.mjs

import { chromium } from "playwright";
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
  console.log(`${ok ? "✓" : "✗"} ${label}${detail ? "  — " + detail : ""}`);
}

// Mots qui trahissent un reste de français (le néerlandais garde « é » et
// « ë » : één, kopiëren).
const FRENCH_WORDS = /\b(votre|vos|les|des|avec|pour|une|sont|Enregistrer|Supprimer|Créer|Ajouter|Modifier|Aucune?|séances?|Devis|Règlements|Historique|Résumé|Encaissé|relancer|Prochaine|Dernière)\b/;
const FRENCH = { en: new RegExp(FRENCH_WORDS.source + "|[àâéèêçùô«»]"), nl: new RegExp(FRENCH_WORDS.source + "|[àâèêçùô«»]") };
const leftovers = (text, lang) => text.split("\n").filter((line) => FRENCH[lang].test(line)).slice(0, 6);

const account = await createTestAccount(API, "clients-i18n");
const client = new WorkerClient({ api: API, ...account });
const tag = Date.now().toString(36);
const now = Math.floor(Date.now() / 1000);
await client.createGallery({ slug: `emma-${tag}`, title: "Wilson family", clientName: "Emma Wilson", clientEmail: "emma@example.com", password: "password-one-1" });
await client.createGallery({ slug: `oliver-${tag}`, title: "Brown portraits", clientName: "Oliver Brown", clientEmail: "oliver@example.com", password: "password-two-2" });
await localSql(API, `UPDATE galleries SET created_at = ${now - 400 * 86400} WHERE slug = 'oliver-${tag}'`);
await localSql(API, `INSERT INTO bookings (id, photographer_id, slot_id, offer_id, offer_title, starts_at, duration_min, price_cents, deposit_cents, client_name, client_email, client_phone, status, paid_at, created_at)
  SELECT 'bkg_i18n_${tag}', id, 'slt_i18n_${tag}', 'off_i18n', 'Newborn session', ${now + 25 * 86400}, 90, 25000, 5000, 'Emma Wilson', 'emma@example.com', '+32 470 12 34 56', 'confirmed', ${now}, ${now}
  FROM photographers WHERE email = '${account.email}'`);
await client.request("POST", "/api/admin/contracts", { clientName: "Emma Wilson", clientEmail: "emma@example.com", title: "Newborn session", lines: [{ label: "Session", amountCents: 25000 }], depositCents: 5000, send: true });
await client.request("POST", "/api/admin/contracts/templates", { name: "Family", terms: "1. Scope\nThis contract covers the family session described above.", depositPercent: 30 });
const birth = new Date();
birth.setUTCDate(birth.getUTCDate() + 10);
birth.setUTCFullYear(birth.getUTCFullYear() - 1);
await client.request("POST", "/api/admin/clients/dates", { email: "emma@example.com", kind: "birthday", label: "Lea", date: birth.toISOString().slice(0, 10), lead: 30 });
await client.request("POST", "/api/admin/clients/dates", { studio: true, kind: "season", label: "noel", date: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10), lead: 42 });
await client.request("POST", "/api/admin/clients", { email: "emma@example.com", tags: ["wedding"] });

const KEYS = {
  en: { list: ["To follow up", "Studio dates", "Lea turns 1", "Christmas sessions"], record: ["Client since", "Dates to remember", "Studio offers"],
        quotes: ["Quotes and contracts", "Contract templates", "Maternity session", "Awaiting signature"], error: "Add at least one service", picker: "Recent clients", saved: /^Saved at \d\d:\d\d/ },
  nl: { list: ["Op te volgen", "Studiodatums", "Lea wordt 1", "Kerstmis"], record: ["Klant sinds", "Datums om te onthouden", "Aanbiedingen van de studio"],
        quotes: ["Offertes en contracten", "Contractsjablonen", "Zwangerschapsshoot", "Wacht op handtekening"], error: "Voeg minstens één prestatie toe", picker: "Recente klanten", saved: /^Opgeslagen om \d\d:\d\d/ },
};

const browser = await chromium.launch({ ...(EXECUTABLE ? { executablePath: EXECUTABLE } : {}) });
const exceptions = [];

// Texte de l'écran, sans le bandeau des sections encore en français ni les
// zones de texte (conditions juridiques, en français).
const viewText = (page) => page.evaluate(() => {
  const view = document.getElementById("ad-view").cloneNode(true);
  view.querySelectorAll("#ad-nl-news, textarea").forEach((n) => n.remove());
  return view.innerText;
});

try {
  for (const lang of ["en", "nl"]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
    page.on("pageerror", (err) => exceptions.push(String(err)));
    const k = KEYS[lang];
    const screen = async (name, keys = []) => {
      await page.waitForTimeout(300);
      const text = await viewText(page);
      const left = leftovers(text, lang);
      const missing = keys.filter((key) => !text.includes(key));
      check(`${lang} · ${name} : traduit${keys.length ? ", libellés clés présents" : ""}`, !left.length && !missing.length, left.concat(missing.map((m) => "manque : " + m)).join(" | "));
      if (SHOTS) await page.screenshot({ path: join(SHOTS, `clients-${lang}-${name}.png`), fullPage: true });
    };

    // Langue du compte (celle que la connexion applique).
    await client.request("POST", "/api/admin/account/language", { language: lang });
    await page.goto(BASE, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#ad-login-form", { timeout: 10000 });
    await page.fill('#ad-login-form [name="email"]', account.email);
    await page.fill('#ad-login-form [name="password"]', account.password);
    await page.click("#ad-login-submit");
    await page.waitForSelector("#ad-new-gallery", { timeout: 10000 });

    await page.click("#ad-tab-clients");
    await page.waitForSelector("#ad-cl-rows", { timeout: 10000 });
    await screen("liste des clients", k.list);

    await page.goto(BASE + "/#/clients/emma%40example.com", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".ad-cl-head h2", { timeout: 10000 });
    await screen("fiche", k.record);
    for (const tab of ["sessions", "billing", "paid", "history"]) {
      await page.click(`[data-cl-tab="${tab}"]`);
      await screen(`fiche, onglet ${tab}`);
    }
    await page.click('[data-cl-tab="overview"]');
    for (const kind of ["baby", "season", "wedding"]) {
      await page.selectOption('#ad-cl-date-form [name="kind"]', kind);
      const form = await page.evaluate(() => document.getElementById("ad-cl-date-form").innerText);
      check(`${lang} · formulaire de date « ${kind} » traduit`, !leftovers(form, lang).length, leftovers(form, lang).join(" | "));
    }
    await page.fill("#ad-cl-notes", "Allergic to cats (" + lang + ").");
    await page.waitForSelector(".ad-cl-saved-ok", { timeout: 5000 });
    check(`${lang} · notes : « enregistré » traduit`, k.saved.test(await page.textContent("#ad-cl-saved")));

    await page.click("#ad-tab-contracts");
    await page.waitForSelector("#ad-ct-list", { timeout: 10000 });
    await screen("devis et contrats", k.quotes);
    await page.click("#ad-ct-new");
    await page.waitForSelector("#ad-ct-form");
    await screen("nouveau devis");
    await page.click(".ad-cpick-btn");
    await page.waitForSelector(".ad-cpick-list [role=option]");
    check(`${lang} · sélecteur de fiche client traduit`, (await page.textContent(".ad-cpick-list")).includes(k.picker), await page.textContent(".ad-cpick-list"));
    await page.keyboard.press("Escape");
    await page.fill('#ad-ct-form [name="clientName"]', "Test Client");
    await page.fill('#ad-ct-form [name="clientEmail"]', "test@example.com");
    await page.fill('#ad-ct-form [name="title"]', "Test");
    await page.click('[data-ct-submit="draft"]');
    await page.waitForSelector("#ad-toast:not([hidden])");
    check(`${lang} · erreur du serveur traduite`, (await page.textContent("#ad-toast")).includes(k.error), await page.textContent("#ad-toast"));
    await page.click("#ad-ct-cancel");
    await page.click("[data-ctt-starter]");
    await page.waitForSelector("#ad-ctt-form");
    await screen("modèle de contrat");

    await page.setViewportSize({ width: 390, height: 844 });
    for (const hash of ["#/clients", "#/clients/emma%40example.com", "#/contrats"]) {
      await page.goto(BASE + "/" + hash, { waitUntil: "domcontentloaded" });
      await page.waitForSelector(hash === "#/contrats" ? "#ad-ct-list" : hash === "#/clients" ? "#ad-cl-rows" : ".ad-cl-head h2", { timeout: 10000 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(`${lang} · 390 px, ${hash} : pas de défilement horizontal`, overflow <= 0, `${overflow}px`);
    }
    await page.close();
  }
  check("aucune erreur JavaScript", exceptions.length === 0, exceptions.join(" | "));
} catch (err) {
  check("déroulé sans exception", false, err.stack || String(err));
} finally {
  await browser.close();
}

const failed = checks.filter((c) => !c.ok);
console.log(`\n${checks.length - failed.length}/${checks.length} vérifications réussies`);
process.exit(failed.length ? 1 : 0);

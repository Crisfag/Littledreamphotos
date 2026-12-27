// Écran Jarvis dans un vrai navigateur, avec les réponses du serveur
// simulées (aucun appel à Claude) : onglet visible quand Jarvis est ouvert au
// compte, briefing d'un clic, réponse mise en forme avec les données
// consultées, carte d'action à confirmer (la conversation complète repart
// avec la décision), refus, conversation gardée au rechargement, nouvelle
// conversation, affichage sur téléphone ; hors formule Pro, présentation de
// Jarvis et lien vers l'abonnement (avec la ligne Jarvis des formules). Autonome.
//
//   npm run dev:local                      (depuis worker/)
//   node admin-server.mjs                  (depuis tools/, GALERIE_API=http://127.0.0.1:8788)
//   node tests/jarvis-ui.test.mjs          (depuis tools/)

import { chromium } from "playwright";
import { createTestAccount } from "./lib/testAccount.mjs";

const BASE = process.env.ADMIN_BASE || "http://127.0.0.1:4000";
const API = process.env.GALERIE_API || "http://127.0.0.1:8788";
const EXECUTABLE = process.env.CHROMIUM_PATH || undefined;
const SHOTS = process.env.JARVIS_SHOTS || "";

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined ? "  — " + detail : ""}`);
}

const account = await createTestAccount(API, "jarvis");
const browser = await chromium.launch({ ...(EXECUTABLE ? { executablePath: EXECUTABLE } : {}) });
const exceptions = [];
const posts = [];
let jarvisGet = { enabled: true, remaining: 150, limit: 150 };

async function open(page) {
  page.on("pageerror", (err) => exceptions.push(String(err)));
  await page.route("**/local/jarvis", async (route) => {
    const req = route.request();
    if (req.method() === "GET") return route.fulfill({ json: jarvisGet });
    const body = req.postDataJSON();
    posts.push(body);
    const history = body.messages || [];
    if (body.decisions) {
      const approved = Object.values(body.decisions).some(Boolean);
      return route.fulfill({ json: { messages: [...history, { role: "user", content: [{ type: "tool_result", tool_use_id: "tu_2", content: approved ? "Fait." : "Refusé" }] }, { role: "assistant", content: [{ type: "text", text: approved ? "C'est noté dans votre planning." : "Très bien, je n'y touche pas." }] }], reply: approved ? "C'est noté dans votre planning." : "Très bien, je n'y touche pas.", activity: approved ? ["ajouter_tache"] : [] } });
    }
    if (/rappeler/i.test(body.text)) {
      return route.fulfill({ json: {
        messages: [...history, { role: "user", content: body.text }, { role: "assistant", content: [{ type: "text", text: "Je vous propose ceci." }, { type: "tool_use", id: "tu_2", name: "ajouter_tache", input: { title: "Rappeler Léa" } }] }],
        reply: "Je vous propose ceci.", activity: [], pending: [{ id: "tu_2", name: "ajouter_tache", summary: "Ajouter au planning : « Rappeler Léa » le 2027-01-08 à 14:00" }],
      } });
    }
    const reply = "**Votre journée** :\n- 10 h : séance naissance de Léa\n- 2 factures en attente (380 €)\n\nPriorité : relancer la facture de Tom.";
    return route.fulfill({ json: { messages: [...history, { role: "user", content: body.text }, { role: "assistant", content: [{ type: "text", text: reply }] }], reply, activity: ["lire_planning", "lire_factures"] } });
  });
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.fill('#ad-login-form [name="email"]', account.email);
  await page.fill('#ad-login-form [name="password"]', account.password);
  await page.click("#ad-login-submit");
  await page.waitForSelector("#ad-new-gallery", { timeout: 10000 });
}

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await open(page);
  await page.waitForSelector("#ad-tab-jarvis:not([hidden])", { timeout: 5000 });
  check("l'onglet Jarvis apparaît quand Jarvis est ouvert au compte", true);
  await page.click("#ad-tab-jarvis");
  await page.waitForSelector(".jv-head", { timeout: 5000 });
  check("#/jarvis : salutation, questions rapides, champ et micro", (await page.evaluate(() => location.hash)) === "#/jarvis" &&
        (await page.locator(".jv-chip").count()) >= 4 && await page.isVisible("#jv-input"));

  await page.click(".jv-chip-main");
  await page.waitForSelector(".jv-bot", { timeout: 5000 });
  check("briefing d'un clic : réponse en gras et en liste, données consultées affichées",
        (await page.locator(".jv-bot strong").first().textContent()) === "Votre journée" && (await page.locator(".jv-bot li").count()) === 2 &&
        (await page.textContent(".jv-activity")).includes("Planning") && (await page.textContent(".jv-activity")).includes("Factures"));
  check("la première question part avec une conversation vide", posts[0].messages.length === 0 && /briefing/.test(posts[0].text));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/jarvis-briefing.png` });

  await page.fill("#jv-input", "Rappeler Léa demain à 14 h");
  await page.keyboard.press("Enter");
  await page.waitForSelector(".jv-pending", { timeout: 5000 });
  check("une action proposée s'affiche en carte à confirmer, l'envoi est bloqué",
        (await page.textContent(".jv-action")).includes("Rappeler Léa") && await page.isDisabled("#jv-send"));
  check("la conversation complète repart avec la question (rien n'est réécrit)", posts[1].messages.length === 2 && posts[1].messages[1].role === "assistant");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/jarvis-action.png` });

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".jv-pending", { timeout: 10000 });
  check("rechargement : la conversation et l'action en attente sont gardées", (await page.locator(".jv-msg").count()) >= 3);
  await page.click("#jv-confirm");
  await page.waitForFunction(() => /noté dans votre planning/.test(document.getElementById("jv-log").textContent), null, { timeout: 5000 });
  const decision = posts.at(-1);
  check("confirmer : la décision part avec toute la conversation", decision.decisions.tu_2 === true && decision.messages.at(-1).content[1].type === "tool_use" && !(await page.locator(".jv-pending").count()));

  await page.fill("#jv-input", "Rappeler Léa encore");
  await page.keyboard.press("Enter");
  await page.waitForSelector(".jv-pending", { timeout: 5000 });
  await page.click("#jv-refuse");
  await page.waitForFunction(() => /je n'y touche pas/.test(document.getElementById("jv-log").textContent), null, { timeout: 5000 });
  check("refuser : la décision « non » part, Jarvis en prend acte", posts.at(-1).decisions.tu_2 === false);

  await page.click("#jv-new");
  check("nouvelle conversation : l'écran se vide", (await page.locator(".jv-msg").count()) === 0);

  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await open(phone);
  await phone.goto(BASE + "/#/jarvis", { waitUntil: "domcontentloaded" });
  await phone.waitForSelector(".jv-head", { timeout: 10000 });
  await phone.click(".jv-chip-main");
  await phone.waitForSelector(".jv-bot", { timeout: 5000 });
  check("sur téléphone, l'écran tient dans la largeur", await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  if (SHOTS) await phone.screenshot({ path: `${SHOTS}/jarvis-telephone.png` });

  // Hors formule Pro : l'onglet présente Jarvis et mène à l'abonnement.
  jarvisGet = { enabled: false, upgrade: true };
  const free = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await open(free);
  await free.waitForSelector("#ad-tab-jarvis:not([hidden])", { timeout: 5000 });
  await free.click("#ad-tab-jarvis");
  await free.waitForSelector(".jv-upsell", { timeout: 5000 });
  check("hors formule Pro : présentation de Jarvis, sans champ de question",
        (await free.locator(".jv-points li").count()) === 4 && !(await free.locator("#jv-input").count()) && (await free.textContent(".jv-upsell-cta")).includes("formule Pro"));
  if (SHOTS) await free.screenshot({ path: `${SHOTS}/jarvis-formule-pro.png` });
  await free.click("#jv-upgrade");
  await free.waitForSelector(".ad-plan-features", { timeout: 10000 });
  check("« Voir la formule Pro » mène à l'abonnement, où Jarvis figure dans les formules",
        (await free.evaluate(() => location.hash)).startsWith("#/abonnement") && (await free.locator(".ad-plan-features li", { hasText: "Jarvis" }).count()) >= 1);

  check("aucune exception JavaScript", exceptions.length === 0, exceptions.join(" | "));
} finally {
  await browser.close();
}

const failed = checks.filter((c) => !c.ok);
console.log(`\n${checks.length} vérifications, ${failed.length ? failed.length + " en échec" : "toutes passent"}.`);
process.exit(failed.length ? 1 : 0);

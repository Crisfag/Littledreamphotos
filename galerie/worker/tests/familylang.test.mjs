// Langue de l'espace famille (fr, en, nl), sans réseau : sur une vraie base
// SQLite (schema.sql), avec de faux Stripe et Resend. La langue envoyée par
// la page est retenue (connexion, sélecteur, paiement), la page Stripe la
// suit, et les e-mails à la famille partent dans cette langue : lien de
// connexion, confirmation de commande, rappels de commande.
//
//   node tests/familylang.test.mjs

import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { handleFamily } from "../src/family.js";
import { markSchoolOrderPaid } from "../src/schoolshop.js";
import { runSchoolReminders } from "../src/schoolreminders.js";
import { buildSchoolReminderEmail, buildSchoolOrderConfirmationEmail, buildFamilyLoginLinkEmail } from "../src/notify.js";

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined ? "  — " + detail : ""}`);
}

/* ---------- E-mails seuls (fonctions pures) ---------- */

const deadline = Date.UTC(2030, 5, 4, 21, 59, 59) / 1000;
const reminder = { kind: "j7", studioName: "Studio Lumière", schoolName: "École du Centre", childNames: ["Léa", "Tom"], childrenCount: 2, deadline, familyUrl: "https://x/ecole", stopUrl: "https://x/ecole?stop=s" };
const rEn = buildSchoolReminderEmail({ ...reminder, lang: "en" });
const rNl = buildSchoolReminderEmail({ ...reminder, lang: "nl" });
const rFr = buildSchoolReminderEmail(reminder);
check("rappel en anglais : sujet, date et lien de désinscription en anglais",
      rEn.subject === "The photos of Léa and Tom are waiting for you — order by 4 June" && rEn.html.includes("Stop receiving reminders") &&
      rEn.html.includes('lang="en"') && !/ vous |votre|commande/.test(rEn.html + rEn.text), rEn.subject);
check("rappel en néerlandais (je/jouw), date en néerlandais",
      rNl.subject === "De foto's van Léa en Tom wachten op je — bestellen kan tot 4 juni" && rNl.text.includes("Geen herinneringen meer ontvangen") &&
      !/ vous |votre|commande/.test(rNl.html + rNl.text), rNl.subject);
check("sans langue : le rappel reste en français", rFr.subject === "Les photos de Léa et Tom vous attendent — commande jusqu'au 4 juin");
const unnamedNl = buildSchoolReminderEmail({ ...reminder, kind: "late2", childNames: [], childrenCount: 1, lang: "nl" });
check("« je kind » sans prénom, dernière chance en néerlandais", unnamedNl.subject === "Nog twee dagen om de foto's van je kind te bestellen", unnamedNl.subject);

const order = { studioName: "", schoolName: "École du Centre", delivery: "home", lines: [{ name: "Pochette Classique", quantity: 2, priceCents: 2450, childName: "Léa" }], shippingCents: 690, totalCents: 5590, familyUrl: "https://x/ecole", hasDigital: true };
const oEn = buildSchoolOrderConfirmationEmail({ ...order, lang: "en" });
const oNl = buildSchoolOrderConfirmationEmail({ ...order, lang: "nl" });
check("confirmation de commande en anglais : montants « €55.90 », nom de l'article tel quel",
      oEn.subject === "Your photo order is confirmed — École du Centre" && oEn.text.includes("2 × Pochette Classique — Léa: €49.00") &&
      oEn.text.includes("Home delivery: €6.90") && oEn.text.includes("Total paid: €55.90") && oEn.html.includes("Open my family area"), oEn.text);
check("confirmation de commande en néerlandais : montants « € 55,90 »",
      oNl.subject === "Je fotobestelling is bevestigd — École du Centre" && oNl.text.includes("Totaal betaald: € 55,90") &&
      oNl.html.includes("Schoolfoto&#39;s") && oNl.html.includes("Mijn gezinsruimte openen"), oNl.text);
const lNl = buildFamilyLoginLinkEmail({ loginUrl: "https://x/ecole?l=t", ts: deadline, lang: "nl" });
check("lien de connexion en néerlandais", lNl.subject === "Je link naar de foto's van je kinderen" && lNl.html.includes("Mijn gezinsruimte openen") && lNl.text.includes("halfuur"));

/* ---------- De bout en bout sur une vraie base ---------- */

function fakeD1(db) {
  const statement = (sql, args = []) => ({
    bind: (...values) => statement(sql, values),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
  });
  return { prepare: (sql) => statement(sql), batch: async (list) => { for (const st of list) await st.run(); } };
}
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const db = new DatabaseSync(":memory:");
db.exec(await readFile(join(root, "schema.sql"), "utf8"));
const env = {
  DB: fakeD1(db), AUTH_SECRET: "secret-de-test", TOKEN_SECRET: "jeton-de-test", STRIPE_SECRET_KEY: "sk_test_faux",
  RESEND_API_KEY: "re_test_faux", PUBLIC_SITE_ORIGIN: "https://www.holypixx.com",
};
const t = Math.floor(Date.now() / 1000);
const run = (sql, ...args) => db.prepare(sql).run(...args);
const languageOf = (email) => db.prepare("SELECT language FROM families WHERE email = ?").get(email)?.language;
run("INSERT INTO photographers (id, email, password_hash, password_salt, created_at, studio_name, stripe_account_id, stripe_charges_enabled, plan, plan_status) VALUES ('ph', 'p@x.be', 'x', 'x', ?, 'Studio Zon', 'acct_1', 1, 'studio', 'active')", t);
run("INSERT INTO schools (id, photographer_id, kind, name, created_at) VALUES ('sc', 'ph', 'ecole', 'Basisschool De Linde', ?)", t);
run("INSERT INTO school_years (id, school_id, label, status, order_deadline, created_at) VALUES ('yr', 'sc', '2026-2027', 'open', ?, ?)", t + 5 * 86400, t);
run("INSERT INTO galleries (id, slug, title, photographer_id, password_hash, password_salt, kind, created_at) VALUES ('gal', 'gal', 'Klas', 'ph', 'x', 'x', 'school', ?)", t);
run("INSERT INTO school_groups (id, year_id, name, gallery_id, created_at) VALUES ('grp', 'yr', '1A', 'gal', ?)", t);
run("INSERT INTO school_children (id, group_id, number, first_name, access_code, created_at) VALUES ('ch', 'grp', 1, 'Noor', 'ABCD2345', ?)", t);
run("INSERT INTO school_children (id, group_id, number, first_name, access_code, created_at) VALUES ('ch2', 'grp', 2, '', 'EFGH6789', ?)", t);
run("INSERT INTO photos (id, gallery_id, width, height, cols, rows, position, child_id, school_role, created_at) VALUES ('p1', 'gal', 1, 1, 1, 1, 0, 'ch', '', ?)", t);
run("INSERT INTO photos (id, gallery_id, width, height, cols, rows, position, child_id, school_role, created_at) VALUES ('p2', 'gal', 1, 1, 1, 1, 1, 'ch2', '', ?)", t);
run("INSERT INTO school_products (id, year_id, kind, scope, name, price_cents, sort, created_at) VALUES ('tir', 'yr', 'tirage', 'portrait', 'Tirage 13×18', 800, 0, ?)", t);

let stripeBody = null;
const mails = [];
globalThis.fetch = async (url, init) => {
  if (String(url).includes("api.resend.com")) {
    mails.push(JSON.parse(init.body));
    return { ok: true, status: 200, text: async () => "" };
  }
  if (String(url).includes("/checkout/sessions")) {
    stripeBody = new URLSearchParams(init.body);
    return { ok: true, status: 200, json: async () => ({ id: "cs_1", url: "https://checkout.stripe.test/cs_1" }) };
  }
  throw new Error("Appel inattendu : " + url);
};
const call = async (method, path, body, token) => {
  const res = await handleFamily(new Request(`https://w${path}`, {
    method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }), env, path);
  return { status: res.status, body: await res.json().catch(() => ({})) };
};

const PARENT = "ouder@x.be";
const opened = await call("POST", "/api/family/access", { email: PARENT, code: "ABCD 2345", lang: "nl" });
check("connexion depuis la page en néerlandais : la langue est retenue", opened.status === 200 && languageOf(PARENT) === "nl", opened.body.error);
await call("POST", "/api/family/access", { email: PARENT, code: "ABCD2345" });
check("une connexion sans langue précisée ne l'efface pas", languageOf(PARENT) === "nl");

mails.length = 0;
await call("POST", "/api/family/login-link", { email: PARENT, lang: "en" });
check("lien de connexion demandé depuis la page anglaise : e-mail en anglais, lien qui ouvre la page en anglais (sans changer la langue retenue)",
      mails.length === 1 && mails[0].subject === "Your link to your children's photos" && /\/ecole\?l=[\w-]+&amp;lang=en/.test(mails[0].html) &&
      languageOf(PARENT) === "nl", mails[0]?.subject);

const token = opened.body.token;
const switched = await call("POST", "/api/family/language", { lang: "en" }, token);
const refused = await call("POST", "/api/family/language", { lang: "de" }, token);
check("le sélecteur de langue de l'espace famille change la langue retenue ; une langue inconnue est refusée",
      switched.status === 200 && languageOf(PARENT) === "en" && refused.status === 400);

const checkout = await call("POST", "/api/family/checkout", { items: [{ childId: "ch", productId: "tir", photoId: "p1", quantity: 1 }], lang: "nl" }, token);
check("au paiement : la langue de la page est retenue et la page Stripe s'ouvre dans cette langue",
      checkout.status === 200 && languageOf(PARENT) === "nl" && stripeBody.get("locale") === "nl" &&
      stripeBody.get("line_items[0][price_data][product_data][name]") === "Tirage 13×18 — Noor", checkout.body.error || stripeBody.get("locale"));

mails.length = 0;
await markSchoolOrderPaid(env, { id: "cs_1", payment_status: "paid", metadata: { school_order_id: checkout.body.orderId } });
check("confirmation de commande dans la langue de la famille (néerlandais), nom de l'article tel quel",
      mails.length === 1 && mails[0].subject === "Je fotobestelling is bevestigd — Basisschool De Linde" && mails[0].text.includes("1 × Tirage 13×18 — Noor: € 8,00") &&
      mails[0].html.includes('lang="nl"'), mails[0]?.subject);

// Deux autres familles, sans commande : l'une en anglais, l'autre sans langue.
run("INSERT INTO families (id, email, created_at, language) VALUES ('fen', 'en@x.be', ?, 'en'), ('ffr', 'fr@x.be', ?, '')", t, t);
run("INSERT INTO family_children (family_id, child_id, added_at) VALUES ('fen', 'ch2', ?), ('ffr', 'ch', ?)", t, t);
mails.length = 0;
const sent = await runSchoolReminders(env, t);
const toEn = mails.find((m) => m.to === "en@x.be");
const toFr = mails.find((m) => m.to === "fr@x.be");
check("rappels : seules les familles sans commande payée", sent.sent === 2 && !mails.some((m) => m.to === PARENT), mails.map((m) => m.to).join(", "));
check("rappel en anglais pour la famille anglophone (« your child » sans prénom, liens vers la page anglaise)",
      toEn && toEn.subject.startsWith("The photos of your child are waiting for you") && /\/ecole\?lang=en"/.test(toEn.html) &&
      /\/ecole\?stop=fen\.[\w-]+&amp;lang=en/.test(toEn.html), toEn?.subject);
check("rappel en français pour la famille sans langue retenue", toFr && toFr.subject.startsWith("Les photos de Noor vous attendent") && !toFr.html.includes("lang=en"), toFr?.subject);

const failed = checks.filter((c) => !c.ok);
console.log(failed.length ? `\n${failed.length} vérification(s) en échec.` : `\n${checks.length} vérifications, toutes passent.`);
process.exit(failed.length ? 1 : 0);

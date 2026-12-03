// Bons cadeaux : afficher ou non la valeur sur le bon. Réglage du
// photographe (toujours, jamais, au choix de l'acheteur), case par bon, et
// valeur absente partout où la personne gâtée la verrait (PDF, page du bon,
// e-mail, réservation avec le bon), mais toujours visible pour le
// photographe et l'acheteur. Base SQLite (schema.sql), sans réseau.
//
//   node tests/giftvalue.test.mjs

import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { PDFDocument } from "pdf-lib";
import { handleGiftAdmin, handleGiftPublic, handleGiftShop, giftValues, giftForBookingOut, giftNoteFor, buildGiftCardPdf } from "../src/giftcards.js";
import { buildGiftCardRecipientEmail, buildGiftCardBuyerEmail } from "../src/notify.js";

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined ? "  — " + detail : ""}`);
}
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const sp = (s) => String(s).replace(/[  ]/g, " ");

function fakeD1(db) {
  const statement = (sql, args = []) => ({
    bind: (...v) => statement(sql, v),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
  });
  return { prepare: (sql) => statement(sql), batch: async (list) => { for (const st of list) await st.run(); } };
}
const db = new DatabaseSync(":memory:");
db.exec(await readFile(join(root, "schema.sql"), "utf8"));
const mails = [];
globalThis.fetch = async (url, init) => {
  if (String(url).includes("/checkout/sessions")) return { ok: true, status: 200, json: async () => ({ id: "cs_1", url: "https://checkout.stripe.test/cs_1" }) };
  if (String(url).includes("api.resend.com")) { mails.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({}), text: async () => "" }; }
  throw new Error("Appel inattendu : " + url);
};
const env = { DB: fakeD1(db), TOKEN_SECRET: "s", STRIPE_SECRET_KEY: "sk_test_faux", RESEND_API_KEY: "re_test", PUBLIC_SITE_ORIGIN: "https://www.holypixx.com", STUDIO_DOMAIN: "holypixx.com" };
const t = Math.floor(Date.now() / 1000);
db.prepare(`INSERT INTO photographers (id, email, password_hash, password_salt, created_at, studio_name, stripe_account_id, stripe_charges_enabled, plan, plan_status, subdomain)
  VALUES ('ph', 'julie@x.be', 'x', 'x', ?, 'Studio Julie', 'acct_1', 1, 'pro', 'active', 'julie')`).run(t);
db.prepare("INSERT INTO portfolios (photographer_id, handle, published, updated_at) VALUES ('ph', 'julie', 1, ?)").run(t);
const req = (url, body, method = body !== undefined ? "POST" : "GET") =>
  new Request("https://w" + url, { method, headers: { "CF-Connecting-IP": "1.1.1.1", "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const admin = (parts, body) => handleGiftAdmin(req("/api/admin/giftcards/" + parts.join("/"), body), env, db.prepare("SELECT * FROM photographers WHERE id = 'ph'").get(), parts);
const shop = (path, body) => handleGiftShop(req(path, body), env, path);
const card = (id) => db.prepare("SELECT * FROM gift_cards WHERE id = ?").get(id);
const buy = async (extra) => (await (await shop("/api/giftcard/julie/buy", { fromName: "Mamie", toName: "Léa", amount: "150", email: "mamie@x.be", returnUrl: "https://julie.holypixx.com/", ...extra })).json()).giftId;

/* ---------- Réglage ---------- */

let res = await admin(["settings"], { enabled: true, min: "40" });
let body = await res.json();
check("par défaut : la valeur est affichée", body.settings.valueDisplay === "show");
check("mini-site : pas de case pour l'acheteur", (await (await shop("/api/giftcard/julie")).json()).valueChoice === false);
check("acheteur qui coche quand même : ignoré, valeur affichée", card(await buy({ hideValue: true })).hide_value === 0);

res = await admin(["settings"], { valueDisplay: "buyer" });
check("« au choix de l'acheteur » enregistré, les autres réglages gardés", (await res.json()).settings.valueDisplay === "buyer" && (await (await shop("/api/giftcard/julie")).json()).minCents === 4000);
check("mini-site : la case est proposée", (await (await shop("/api/giftcard/julie")).json()).valueChoice === true);
const hiddenOnline = await buy({ hideValue: true });
check("acheteur qui coche : valeur masquée", card(hiddenOnline).hide_value === 1);
check("acheteur qui ne coche pas : valeur affichée", card(await buy({})).hide_value === 0);

res = await admin(["settings"], { valueDisplay: "hide" });
check("« ne jamais afficher » : tous les bons vendus en ligne la masquent", card(await buy({})).hide_value === 1);
res = await admin(["settings"], { valueDisplay: "n'importe quoi" });
check("valeur de réglage inconnue : ignorée", (await res.json()).settings.valueDisplay === "hide");

/* ---------- Bon émis à la main ---------- */

res = await admin(["manual"], { fromName: "Le studio", toName: "Zoé", amount: "80" });
let manual = await res.json();
check("à la main, sans réponse : le réglage (masquée)", card(manual.createdId).hide_value === 1 && manual.cards.find((c) => c.id === manual.createdId).hideValue === true);
res = await admin(["manual"], { fromName: "Le studio", toName: "Paul", amount: "80", showValue: true, email: "paul@x.be" });
manual = await res.json();
const shown = manual.createdId;
check("à la main, case cochée : affichée", card(shown).hide_value === 0);
res = await admin(["manual"], { fromName: "Papy", toName: "Léon", amount: "120", showValue: false, email: "papy@x.be" });
const hidden = (await res.json()).createdId;
db.prepare("UPDATE gift_cards SET recipient_email = 'leon@x.be' WHERE id = ?").run(hidden);

/* ---------- Partout où la personne gâtée la verrait ---------- */

const pub = async (id) => (await (await handleGiftPublic(req(`/api/gift/${card(id).code}?apercu=1`), env, `/api/gift/${card(id).code}`)).json()).voucher;
check("page du bon : la valeur n'est même pas envoyée", (await pub(hidden)).amountCents === null && (await pub(shown)).amountCents === 8000);
check("champ {value} d'un modèle : vide", giftValues({ amountCents: 12000, hideValue: true, code: "AAAA2222" }).value === "" && sp(giftValues({ amountCents: 12000, code: "AAAA2222" }).value) === "120,00 €");
check("réservation avec le bon : pas de montant", giftForBookingOut(card(hidden)).amountCents === null && giftForBookingOut(card(shown)).amountCents === 8000);
check("e-mails de la séance : « Bon cadeau CODE, offert par … » sans montant",
      !/€/.test(giftNoteFor(card(hidden))) && /offert par Papy/.test(giftNoteFor(card(hidden))) && /€/.test(giftNoteFor(card(shown))));

// PDF classique : le texte « Valeur » n'y est pas.
async function pdfText(bytes) {
  const doc = await PDFDocument.load(bytes);
  const { inflateSync } = await import("node:zlib");
  let out = "";
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (obj.contents && obj.dict) { try { out += inflateSync(Buffer.from(obj.contents)).toString("latin1"); } catch { /* pas un flux compressé */ } }
  }
  // pdf-lib écrit le texte en hexadécimal : <56616C657572> Tj.
  return out.replace(/<([0-9A-Fa-f]+)>/g, (all, hex) => Buffer.from(hex, "hex").toString("latin1"));
}
const base = { studioName: "Studio Julie", studioEmail: "julie@x.be", code: "ABCD2345", pageUrl: "https://julie.holypixx.com/bon-cadeau?c=ABCD2345", typedUrl: "julie.holypixx.com/bon-cadeau",
  amountCents: 22000, offerTitle: "Séance naissance", durationMin: 90, tierPhotos: 20, fromName: "Mamie", toName: "Léa", message: "", validUntil: t + 86400 * 300, terms: "" };
const visible = await pdfText(await buildGiftCardPdf(base));
const masked = await pdfText(await buildGiftCardPdf({ ...base, hideValue: true }));
check("PDF classique : « Valeur … » présent normalement, absent quand masquée", /Valeur/.test(visible) && !/Valeur/.test(masked) && /Code/.test(masked));

const p = { studioName: "Studio Julie", code: "ABCD-2345", pageUrl: "https://x", typedUrl: "x", amount: "", offerTitle: "Séance naissance", fromName: "Papy", toName: "Léon", validUntil: "1 janvier 2028" };
const toRecipient = buildGiftCardRecipientEmail(p);
check("e-mail au bénéficiaire sans valeur", !/Valeur/.test(toRecipient.html) && !/Valeur/.test(toRecipient.text) && /ABCD-2345/.test(toRecipient.html));

mails.length = 0;
await admin([hidden, "resend"], {});
const toBuyer = mails.find((m) => m.to === "papy@x.be");
const toLeon = mails.find((m) => m.to === "leon@x.be");
check("renvoi : l'acheteur voit la valeur (« n'apparaît pas sur le bon »), le bénéficiaire non",
      toBuyer && /120,00/.test(sp(toBuyer.html)) && /n&#39;apparaît pas sur le bon|n'apparaît pas sur le bon/.test(toBuyer.html) && toLeon && !/120,00/.test(sp(toLeon.html)) && !/Valeur/.test(toLeon.text));

/* ---------- Changer d'avis sur un bon déjà émis ---------- */

res = await admin([hidden, "design"], { showValue: true });
check("« Mise en page » : afficher la valeur d'un bon déjà émis", res.status === 200 && card(hidden).hide_value === 0 && (await pub(hidden)).amountCents === 12000);
res = await admin([hidden, "design"], { showValue: false });
check("…puis la masquer à nouveau, sans toucher à sa mise en page", card(hidden).hide_value === 1 && card(hidden).design_json === "");
check("le photographe voit toujours la valeur dans sa liste", (await (await admin([])).json()).cards.find((c) => c.id === hidden).amountCents === 12000);

const failed = checks.filter((c) => !c.ok);
console.log(failed.length ? `\n${failed.length} vérification(s) en échec.` : `\n${checks.length} vérifications, toutes passent.`);
process.exit(failed.length ? 1 : 0);

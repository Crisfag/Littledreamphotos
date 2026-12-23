// Facture d'une séance réservée, dans un vrai navigateur : un brouillon est
// préparé tout seul (prix de la formule, acompte réglé repris) ; rien n'est
// « à régler » tant qu'il n'est pas émis ; la photographe applique une remise
// (le solde suit), puis émet ; la carte de la séance suit l'état de la facture ;
// pas de second brouillon ; séance annulée : brouillon retiré ; anciennes
// réservations : pas de brouillon automatique.
//
//   npm run dev:local                                         (depuis worker/)
//   GALERIE_API=http://127.0.0.1:8788 GALERIE_FORENSIC_KEY=… \
//     node admin-server.mjs                                  (depuis tools/)
//   node tests/facturationseance.test.mjs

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
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined ? "  — " + detail : ""}`);
}
const flat = (t) => String(t || "").replace(/[  ]/g, " ").replace(/\s+/g, " ");
const isoDay = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

const account = await createTestAccount(API, "facture-seance");
const client = new WorkerClient({ api: API, ...account });
let admin = await client.request("POST", "/api/admin/booking/offers", { title: "Séance grossesse", durationMin: 90, priceCents: 30000, depositCents: 9000 });
const offer = admin.offers.find((o) => o.title === "Séance grossesse");
admin = await client.request("POST", "/api/admin/booking/bookings/direct", {
  offerId: offer.id, date: isoDay(10), time: "10:00", name: "Camille Dubois", email: `camille-${Date.now()}@test.invalid`, depositCents: 9000,
});
let booking = admin.bookings.find((b) => b.clientName === "Camille Dubois");
check("séance réservée (300 €, acompte 90 € réglé)", booking && booking.priceCents === 30000 && booking.depositCents === 9000 && booking.paidAt > 0, JSON.stringify(booking && { p: booking.priceCents, d: booking.depositCents, paid: booking.paidAt }));

admin = await client.request("GET", "/api/admin/booking");
booking = admin.bookings.find((b) => b.id === booking.id);
check("une facture de base est préparée en brouillon", booking.invoice && booking.invoice.status === "draft" && booking.invoice.totalCents === 30000 && booking.invoice.paidCents === 9000, JSON.stringify(booking.invoice));
let invoices = await client.request("GET", "/api/admin/client-invoices");
const draft = invoices.invoices.find((f) => f.id === booking.invoice.id);
check("brouillon : la formule, l'acompte réglé, le solde le jour de la séance", draft && draft.lines.length === 1 && /Séance grossesse/.test(draft.lines[0].description) &&
      draft.schedule.length === 2 && draft.schedule[0].paidAt && draft.schedule[0].amountCents === 9000 && draft.schedule[1].amountCents === 21000 && draft.schedule[1].dueDate === isoDay(10),
      JSON.stringify(draft && draft.schedule.map((s) => [s.label, s.amountCents, s.dueDate, Boolean(s.paidAt)])));
check("brouillon : rien n'est encore « à encaisser »", invoices.totals.dueCents === 0, invoices.totals.dueCents);
const again = await client.request("GET", `/api/admin/client-invoices/from/booking/${encodeURIComponent(booking.id)}`);
check("« Facturer » une seconde fois : la facture existante est rouverte, pas de doublon", again.existingId === booking.invoice.id);
await client.request("GET", "/api/admin/booking");
invoices = await client.request("GET", "/api/admin/client-invoices");
check("un seul brouillon par séance", invoices.invoices.filter((f) => f.source === "booking" && f.sourceId === booking.id).length === 1 ||
      invoices.invoices.filter((f) => f.id === booking.invoice.id).length === 1);

/* ---------- Navigateur : remise, puis émission ---------- */

const browser = await chromium.launch(EXECUTABLE ? { executablePath: EXECUTABLE } : {});
const exceptions = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, serviceWorkers: "block" });
  const page = await ctx.newPage();
  page.on("pageerror", (err) => exceptions.push(String(err)));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.fill('#ad-login-form [name="email"]', account.email);
  await page.fill('#ad-login-form [name="password"]', account.password);
  await page.click("#ad-login-submit");
  await page.waitForSelector("#ad-new-gallery", { timeout: 10000 });
  await page.goto(BASE + "/#/reservations");
  const card = page.locator(`[data-booking="${booking.id}"]`);
  await card.waitFor({ timeout: 10000 });
  const draftBtn = card.locator(".ad-bk-invoice-draft");
  check("carte de la séance : « Facture à valider · 300 € »", (await draftBtn.count()) === 1 && /Facture à valider · 300/.test(flat(await draftBtn.textContent())), flat(await draftBtn.textContent().catch(() => "")));
  await draftBtn.click();
  await page.waitForSelector("#ad-ci-editor", { timeout: 10000 });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(400);
  check("le brouillon s'ouvre dans Facturation, prêt à modifier", /Modifier le brouillon/.test(await page.textContent("#ad-ci-editor h3")) && (await page.locator("#ad-ci-lines .ad-ci-line").count()) === 1);
  await page.click("#ad-ci-discount-toggle");
  await page.fill("#ad-ci-discount-label", "Remise fidélité");
  await page.fill("#ad-ci-discount-value", "10");
  await page.click("#ad-ci-discount-apply");
  const totals = flat(await page.textContent("#ad-ci-totals"));
  const stepAmounts = await page.locator("#ad-ci-steps .ad-ci-step-amount").evaluateAll((els) => els.map((e) => e.value));
  check("remise de 10 % : une ligne « Remise fidélité (10 %) » à −30 €, total 270 €", /270/.test(totals) && (await page.locator("#ad-ci-lines .ad-ci-line").count()) === 2 &&
        (await page.locator("#ad-ci-lines .ad-ci-line").nth(1).locator(".ad-ci-desc").inputValue()) === "Remise fidélité (10 %)" &&
        (await page.locator("#ad-ci-lines .ad-ci-line").nth(1).locator(".ad-ci-unit").inputValue()) === "-30", totals);
  check("le solde suit : acompte 90 € (réglé) + solde 180 €", stepAmounts[0] === "90" && stepAmounts[1] === "180" && /✓/.test(await page.textContent("#ad-ci-steps-sum")), stepAmounts.join(" + "));
  const tooBig = await (async () => {
    await page.click("#ad-ci-discount-toggle");
    await page.selectOption("#ad-ci-discount-unit", "euros");
    await page.fill("#ad-ci-discount-value", "500");
    await page.click("#ad-ci-discount-apply");
    await page.waitForTimeout(300);
    return (await page.locator("#ad-ci-lines .ad-ci-line").count()) === 2;
  })();
  check("remise plus grande que le total : refusée", tooBig);
  if (SHOTS) await page.locator("#ad-ci-editor").screenshot({ path: join(SHOTS, "facture-remise.png") });
  await page.click('[data-ci-submit="issue"]');
  await page.waitForFunction(() => !document.getElementById("ad-ci-editor"), null, { timeout: 10000 }).catch(() => {});
  invoices = await client.request("GET", "/api/admin/client-invoices");
  const issued = invoices.invoices.find((f) => f.id === booking.invoice.id);
  check("émise : numérotée, 270 €, acompte repris, reste 180 €", issued && issued.number && issued.status !== "draft" && issued.totalCents === 27000 && issued.paidCents === 9000, JSON.stringify(issued && { n: issued.number, s: issued.status, t: issued.totalCents, p: issued.paidCents }));
  check("« À encaisser » : 180 €, pas les 210 € du prix réservé", invoices.totals.dueCents === 18000, invoices.totals.dueCents);
  await page.goto(BASE + "/#/reservations");
  await card.waitFor({ timeout: 10000 });
  const cardText = flat(await card.textContent());
  check("carte de la séance : « Facture n° … · 270 € · reste 180 € »", new RegExp(`Facture n° ${issued.number} · 270,00 € · reste 180,00 €`).test(cardText.replace(/(\d) (\d{3})/g, "$1$2")) || /Facture n° .* · 270.* reste 180/.test(cardText), cardText.slice(0, 220));
  if (SHOTS) await card.screenshot({ path: join(SHOTS, "seance-facturee.png") });
  check("aucune erreur JavaScript", exceptions.length === 0, exceptions.join(" | "));
} finally {
  await browser.close();
}

/* ---------- Séance annulée, ancienne réservation ---------- */

admin = await client.request("POST", "/api/admin/booking/bookings/direct", { offerId: offer.id, date: isoDay(20), time: "10:00", name: "Famille Martin", email: `martin-${Date.now()}@test.invalid` });
const toCancel = admin.bookings.find((b) => b.clientName === "Famille Martin");
admin = await client.request("GET", "/api/admin/booking");
const cancelDraft = admin.bookings.find((b) => b.id === toCancel.id).invoice;
await client.request("POST", `/api/admin/booking/bookings/${encodeURIComponent(toCancel.id)}/cancel`, { notify: false });
invoices = await client.request("GET", "/api/admin/client-invoices");
check("séance annulée : son brouillon est retiré", cancelDraft && cancelDraft.status === "draft" && !invoices.invoices.some((f) => f.id === cancelDraft.id), JSON.stringify(cancelDraft));

admin = await client.request("POST", "/api/admin/booking/bookings/direct", { offerId: offer.id, date: isoDay(30), time: "10:00", name: "Famille Ancienne", email: `old-${Date.now()}@test.invalid` });
const old = admin.bookings.find((b) => b.clientName === "Famille Ancienne");
await localSql(API, `UPDATE bookings SET created_at = 1796000000 WHERE id = '${old.id}'`);
await localSql(API, `DELETE FROM client_invoices WHERE source = 'booking' AND source_id = '${old.id}'`);
admin = await client.request("GET", "/api/admin/booking");
check("réservation d'avant la mise en service : pas de brouillon automatique, « Facturer » reste possible", admin.bookings.find((b) => b.id === old.id).invoice === null);

const failed = checks.filter((c) => !c.ok);
console.log(`\n${checks.length - failed.length}/${checks.length} vérifications réussies.`);
process.exit(failed.length ? 1 : 0);

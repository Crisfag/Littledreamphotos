// Tableau de bord des ventes du photographe : chiffre d'affaires des douze
// derniers mois (suppléments, tirages et photos scolaires), panier moyen,
// marge estimée sur les tirages, formats, galeries et établissements qui
// vendent le mieux.
//
// Séances (acomptes de réservation et de contrat, échéances de factures
// libres) et bons cadeaux vendus forment deux séries de plus : un acompte
// repris dans une facture n'est compté qu'une fois, à sa date de paiement.
//
// Tout part des paiements réglés (`payments.status = 'paid'`), la même
// source que les factures : le tableau de bord ne peut jamais afficher un
// montant différent de ce que le photographe a facturé. Les ventes
// scolaires viennent des commandes familles réglées
// (`school_orders.status = 'paid'`, port compris). Les mois sont ceux
// du calendrier belge (Europe/Brussels), pas de l'UTC : un paiement reçu le
// 31 à 23 h 30 compte bien dans le mois du 31.
//
// La marge scolaire : ventes des familles (port compris) moins les frais de
// paiement, la part des établissements (réglage de chaque année, appliqué
// aux commandes de la période) et le coût du labo quand il est connu (total
// annoncé par BePhoto pour les lots envoyés par l'API ; un lot parti à la
// main n'a pas de coût connu, l'admin le dit).
//
// La marge des tirages est une ESTIMATION : prix payé par le client moins
// le dernier coût Prodigi connu du produit (print_products.cost_cents) et
// moins les frais de paiement retenus, hors frais de port. Une ligne dont le produit a été
// supprimé ou n'a jamais eu de devis n'entre pas dans le calcul ; la part
// couverte est renvoyée pour que l'admin le dise.

import { json } from "./http.js";
import { shareFigures } from "./schoolshare.js";

export const SALES_MONTHS = 12;
export const SALES_TIME_ZONE = "Europe/Brussels";
const TOP_LIMIT = 5;

const MONTH_LABELS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

function parseJson(text, fallback) {
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

// { year, month (1-12) } d'un instant (secondes) dans le fuseau donné.
export function calendarMonth(seconds, timeZone = SALES_TIME_ZONE) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric", month: "numeric" }).formatToParts(new Date(seconds * 1000));
  const get = (type) => Number(parts.find((p) => p.type === type)?.value);
  return { year: get("year"), month: get("month") };
}

function monthKey({ year, month }) {
  return `${year}-${String(month).padStart(2, "0")}`;
}

// Les `count` derniers mois calendaires, du plus ancien au mois en cours.
export function lastMonths(nowSeconds, count = SALES_MONTHS, timeZone = SALES_TIME_ZONE) {
  const current = calendarMonth(nowSeconds, timeZone);
  const out = [];
  for (let i = count - 1; i >= 0; i--) {
    const index = current.year * 12 + (current.month - 1) - i;
    const year = Math.floor(index / 12);
    const month = (index % 12) + 1;
    out.push({ key: monthKey({ year, month }), year, month, label: `${MONTH_LABELS[month - 1]} ${year}` });
  }
  return out;
}

// Borne basse (secondes) large de la fenêtre : le 1er du plus ancien mois,
// moins un jour pour absorber le décalage horaire. Le filtrage exact se fait
// ensuite mois par mois dans summarizeSales.
export function windowStart(nowSeconds, count = SALES_MONTHS, timeZone = SALES_TIME_ZONE) {
  const first = lastMonths(nowSeconds, count, timeZone)[0];
  return Math.floor(Date.UTC(first.year, first.month - 1, 1) / 1000) - 86400;
}

// Calcul pur (testé à part) à partir des lignes déjà lues en base.
//   payments  : [{ id, gallery_id, kind, amount_cents, fee_cents, paid_at }]   (réglés)
//   orders    : [{ payment_id, items }]                             (tirages)
//   products  : [{ id, cost_cents }]                                (catalogue actuel)
//   galleries : [{ id, slug, title, created_at }]                  (hors galeries de classe)
//   schoolOrders : [{ id, amount_cents, fee_cents, paid_at, school_id, school_name, year_id, year_label }]
//   schoolLines  : [{ order_id, name, quantity, price_cents }]      (prix unitaire)
//   studio       : [{ kind: 'session'|'gift', amount_cents, fee_cents, paid_at }]
//   schoolYears  : [{ id, share_mode, share_value }]
//   schoolLabCosts : [{ year_id, lab_total, sent_at }]             (lots partis chez BePhoto)
export function summarizeSales({ payments, orders, products, galleries, schoolOrders = [], schoolLines = [], schoolYears = [], schoolLabCosts = [], studio = [], nowSeconds, timeZone = SALES_TIME_ZONE, months = SALES_MONTHS }) {
  const monthList = lastMonths(nowSeconds, months, timeZone).map((m) => ({
    key: m.key,
    label: m.label,
    supplementCents: 0,
    printCents: 0,
    schoolCents: 0,
    sessionCents: 0,
    giftCents: 0,
    orders: 0,
  }));
  const byKey = new Map(monthList.map((m) => [m.key, m]));

  const inWindow = [];
  for (const p of payments) {
    if (!p.paid_at) continue;
    const month = byKey.get(monthKey(calendarMonth(p.paid_at, timeZone)));
    if (!month) continue;
    inWindow.push(p);
    const cents = p.amount_cents || 0;
    if (p.kind === "print") month.printCents += cents;
    else month.supplementCents += cents;
    month.orders += 1;
  }

  const schoolInWindow = [];
  for (const o of schoolOrders) {
    if (!o.paid_at) continue;
    const month = byKey.get(monthKey(calendarMonth(o.paid_at, timeZone)));
    if (!month) continue;
    schoolInWindow.push(o);
    month.schoolCents += o.amount_cents || 0;
    month.orders += 1;
  }

  const studioInWindow = [];
  for (const x of studio) {
    if (!x.paid_at) continue;
    const month = byKey.get(monthKey(calendarMonth(x.paid_at, timeZone)));
    if (!month) continue;
    studioInWindow.push(x);
    if (x.kind === "gift") month.giftCents += x.amount_cents || 0;
    else month.sessionCents += x.amount_cents || 0;
    month.orders += 1;
  }

  // Frais de paiement (ou commission scolaire) retenus sur ces ventes (voir fees.js).
  const feeCents = [...inWindow, ...schoolInWindow, ...studioInWindow].reduce((sum, p) => sum + (p.fee_cents || 0), 0);
  const printFeeCents = inWindow.filter((p) => p.kind === "print").reduce((sum, p) => sum + (p.fee_cents || 0), 0);
  const supplementCents = monthList.reduce((s, m) => s + m.supplementCents, 0);
  const printCents = monthList.reduce((s, m) => s + m.printCents, 0);
  const schoolCents = monthList.reduce((s, m) => s + m.schoolCents, 0);
  const sessionCents = monthList.reduce((s, m) => s + m.sessionCents, 0);
  const giftCents = monthList.reduce((s, m) => s + m.giftCents, 0);
  const revenueCents = supplementCents + printCents + schoolCents + sessionCents + giftCents;
  const orderCount = inWindow.length + schoolInWindow.length + studioInWindow.length;

  // Lignes de tirage des commandes réglées dans la fenêtre.
  const paidIds = new Set(inWindow.filter((p) => p.kind === "print").map((p) => p.id));
  const costById = new Map(products.map((p) => [p.id, p.cost_cents || 0]));
  const productTotals = new Map();
  let lineRevenueCents = 0;
  let coveredRevenueCents = 0;
  let marginCents = 0;
  for (const order of orders) {
    if (!paidIds.has(order.payment_id)) continue;
    for (const line of parseJson(order.items, [])) {
      const copies = Number(line.copies) || 0;
      const lineCents = Number(line.lineCents) || 0;
      lineRevenueCents += lineCents;
      const cost = costById.get(line.productId);
      if (cost > 0) {
        coveredRevenueCents += lineCents;
        marginCents += lineCents - cost * copies;
      }
      const key = `${line.productId || ""}|${line.label || ""}`;
      const entry = productTotals.get(key) || { label: line.label || "Produit", copies: 0, revenueCents: 0 };
      entry.copies += copies;
      entry.revenueCents += lineCents;
      productTotals.set(key, entry);
    }
  }

  const galleryById = new Map(galleries.map((g) => [g.id, g]));
  const galleryTotals = new Map();
  for (const p of inWindow) {
    const entry = galleryTotals.get(p.gallery_id) || { revenueCents: 0, orders: 0 };
    entry.revenueCents += p.amount_cents || 0;
    entry.orders += 1;
    galleryTotals.set(p.gallery_id, entry);
  }
  const topGalleries = [...galleryTotals.entries()]
    .map(([id, t]) => ({ slug: galleryById.get(id)?.slug || "", title: galleryById.get(id)?.title || "Galerie supprimée", ...t }))
    .sort((a, b) => b.revenueCents - a.revenueCents || a.title.localeCompare(b.title))
    .slice(0, TOP_LIMIT);
  const topProducts = [...productTotals.values()]
    .sort((a, b) => b.revenueCents - a.revenueCents || b.copies - a.copies || a.label.localeCompare(b.label))
    .slice(0, TOP_LIMIT);

  // Établissements (une ligne par année scolaire) et articles scolaires.
  const schoolTotals = new Map();
  for (const o of schoolInWindow) {
    const entry = schoolTotals.get(o.year_id) || {
      schoolId: o.school_id, yearId: o.year_id, name: o.school_name || "Établissement supprimé", yearLabel: o.year_label || "", revenueCents: 0, orders: 0,
      feeCents: 0, shareCents: 0, labCents: null, labBatches: 0, marginCents: 0,
    };
    entry.revenueCents += o.amount_cents || 0;
    entry.feeCents += o.fee_cents || 0;
    entry.orders += 1;
    schoolTotals.set(o.year_id, entry);
  }
  // Part de chaque établissement sur les commandes de la période, coût
  // labo connu (lots partis chez BePhoto pendant la période), marge.
  const yearOfOrder = new Map(schoolInWindow.map((o) => [o.id, o.year_id]));
  const linesByYear = new Map();
  for (const line of schoolLines) {
    const yearId = yearOfOrder.get(line.order_id);
    if (!yearId) continue;
    if (!linesByYear.has(yearId)) linesByYear.set(yearId, []);
    linesByYear.get(yearId).push({ ...line, price_cents: Number(line.price_cents) || 0, quantity: Number(line.quantity) || 0, pack_size: Number(line.pack_size) || 0 });
  }
  const start0 = windowStart(nowSeconds, months, timeZone);
  for (const entry of schoolTotals.values()) {
    const settings = schoolYears.find((y) => y.id === entry.yearId);
    if (settings?.share_mode) entry.shareCents = shareFigures(linesByYear.get(entry.yearId) || [], settings.share_mode, settings.share_value || 0).shareCents;
    for (const batch of schoolLabCosts) {
      if (batch.year_id !== entry.yearId || (batch.sent_at || 0) < start0) continue;
      const total = parseJson(batch.lab_total, null)?.totalCents;
      if (!Number.isFinite(total)) continue;
      entry.labCents = (entry.labCents || 0) + total;
      entry.labBatches += 1;
    }
    entry.marginCents = entry.revenueCents - entry.feeCents - entry.shareCents - (entry.labCents || 0);
  }
  const schoolRows = [...schoolTotals.values()];
  const schoolMargin = {
    revenueCents: schoolRows.reduce((t, x) => t + x.revenueCents, 0),
    feeCents: schoolRows.reduce((t, x) => t + x.feeCents, 0),
    shareCents: schoolRows.reduce((t, x) => t + x.shareCents, 0),
    labCents: schoolRows.reduce((t, x) => t + (x.labCents || 0), 0),
    marginCents: schoolRows.reduce((t, x) => t + x.marginCents, 0),
    years: schoolRows.length,
    yearsWithLabCost: schoolRows.filter((x) => x.labCents !== null).length,
  };
  const topSchools = [...schoolTotals.values()]
    .sort((a, b) => b.revenueCents - a.revenueCents || a.name.localeCompare(b.name))
    .slice(0, TOP_LIMIT);
  const schoolPaidIds = new Set(schoolInWindow.map((o) => o.id));
  const schoolProductTotals = new Map();
  for (const line of schoolLines) {
    if (!schoolPaidIds.has(line.order_id)) continue;
    const quantity = Number(line.quantity) || 0;
    const entry = schoolProductTotals.get(line.name) || { label: line.name || "Article", copies: 0, revenueCents: 0 };
    entry.copies += quantity;
    entry.revenueCents += (Number(line.price_cents) || 0) * quantity;
    schoolProductTotals.set(line.name, entry);
  }
  const topSchoolProducts = [...schoolProductTotals.values()]
    .sort((a, b) => b.revenueCents - a.revenueCents || b.copies - a.copies || a.label.localeCompare(b.label))
    .slice(0, TOP_LIMIT);

  // Conversion : parmi les galeries créées dans la fenêtre, celles qui ont
  // vendu au moins une fois (supplément ou tirage, à n'importe quelle date).
  const start = windowStart(nowSeconds, months, timeZone);
  const firstKey = monthList[0].key;
  const recent = galleries.filter((g) => g.created_at >= start && monthKey(calendarMonth(g.created_at, timeZone)) >= firstKey);
  const sold = new Set(payments.map((p) => p.gallery_id));
  const withSales = recent.filter((g) => sold.has(g.id)).length;

  return {
    timeZone,
    months: monthList,
    totals: {
      revenueCents,
      supplementCents,
      printCents,
      schoolCents,
      sessionCents,
      giftCents,
      orders: orderCount,
      averageOrderCents: orderCount ? Math.round(revenueCents / orderCount) : 0,
      feeCents,
      netCents: revenueCents - feeCents,
    },
    printMargin: {
      // Frais de paiement des commandes de tirages déduits de la marge.
      marginCents: marginCents - printFeeCents,
      coveredRevenueCents,
      lineRevenueCents,
      // Part du chiffre d'affaires des tirages (hors port) dont le coût est connu.
      coverage: lineRevenueCents ? coveredRevenueCents / lineRevenueCents : 0,
    },
    conversion: { galleries: recent.length, withSales, rate: recent.length ? withSales / recent.length : 0 },
    topProducts,
    topGalleries,
    topSchools,
    topSchoolProducts,
    schoolMargin,
  };
}

// GET /api/admin/sales
export async function salesForAdmin(env, photographerId, nowSeconds = Math.floor(Date.now() / 1000)) {
  const since = windowStart(nowSeconds);
  const [payments, orders, products, galleries, schoolOrders, schoolLines, schoolCount, bookings, contracts, gifts, invoices, schoolYears, schoolLabCosts] = await Promise.all([
    env.DB.prepare(
      `SELECT p.id, p.gallery_id, p.kind, p.amount_cents, p.fee_cents, p.paid_at
         FROM payments p JOIN galleries g ON g.id = p.gallery_id
        WHERE g.photographer_id = ? AND p.status = 'paid'`
    ).bind(photographerId).all(),
    env.DB.prepare(
      "SELECT payment_id, items FROM print_orders WHERE photographer_id = ? AND paid_at >= ?"
    ).bind(photographerId, since).all(),
    env.DB.prepare("SELECT id, cost_cents FROM print_products WHERE photographer_id = ?").bind(photographerId).all(),
    // Les galeries de classe vendent par l'espace famille, pas par paiement
    // de galerie : elles n'entrent pas dans la conversion des galeries.
    env.DB.prepare("SELECT id, slug, title, created_at FROM galleries WHERE photographer_id = ? AND kind = 'client'").bind(photographerId).all(),
    env.DB.prepare(
      `SELECT o.id, o.amount_cents, o.fee_cents, o.paid_at, y.id AS year_id, y.label AS year_label, s.id AS school_id, s.name AS school_name
         FROM school_orders o JOIN school_years y ON y.id = o.year_id JOIN schools s ON s.id = y.school_id
        WHERE s.photographer_id = ? AND o.status = 'paid' AND o.paid_at >= ?`
    ).bind(photographerId, since).all(),
    env.DB.prepare(
      `SELECT l.id, l.order_id, l.child_id, l.product_id, l.pack_size, l.name, l.quantity, l.price_cents
         FROM school_order_lines l JOIN school_orders o ON o.id = l.order_id
         JOIN school_years y ON y.id = o.year_id JOIN schools s ON s.id = y.school_id
        WHERE s.photographer_id = ? AND o.status = 'paid' AND o.paid_at >= ?`
    ).bind(photographerId, since).all(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM schools WHERE photographer_id = ?").bind(photographerId).first(),
    env.DB.prepare(
      "SELECT deposit_cents AS amount_cents, fee_cents, paid_at FROM bookings WHERE photographer_id = ? AND status = 'confirmed' AND deposit_cents > 0 AND paid_at >= ?"
    ).bind(photographerId, since).all(),
    env.DB.prepare(
      "SELECT deposit_cents AS amount_cents, deposit_fee_cents AS fee_cents, paid_at FROM contracts WHERE photographer_id = ? AND status = 'paid' AND paid_at >= ?"
    ).bind(photographerId, since).all(),
    env.DB.prepare(
      "SELECT amount_cents, fee_cents, paid_at FROM gift_cards WHERE photographer_id = ? AND status IN ('paid', 'redeemed') AND paid_at >= ?"
    ).bind(photographerId, since).all(),
    env.DB.prepare(
      "SELECT source, schedule FROM client_invoices WHERE photographer_id = ? AND kind = 'invoice' AND status IN ('issued', 'paid') AND source != 'gift'"
    ).bind(photographerId).all(),
    env.DB.prepare(
      `SELECT y.id, y.share_mode, y.share_value FROM school_years y JOIN schools s ON s.id = y.school_id WHERE s.photographer_id = ?`
    ).bind(photographerId).all(),
    env.DB.prepare(
      `SELECT b.year_id, b.lab_total, b.sent_at FROM school_lab_batches b JOIN school_years y ON y.id = b.year_id JOIN schools s ON s.id = y.school_id
        WHERE s.photographer_id = ? AND b.status = 'sent' AND b.lab = 'bephoto' AND b.sent_at >= ?`
    ).bind(photographerId, since).all(),
  ]);
  // Échéances des factures libres : un acompte déjà payé (réservation,
  // contrat), repris dans la facture (« carried »), est compté avec la
  // réservation ou le contrat.
  const invoicePayments = [];
  for (const f of invoices.results || []) {
    for (const step of parseJson(f.schedule, [])) {
      if (step.paidAt && !step.carried) invoicePayments.push({ kind: "session", amount_cents: step.amountCents, fee_cents: 0, paid_at: step.paidAt });
    }
  }
  return json({
    ...summarizeSales({
      payments: payments.results || [],
      orders: orders.results || [],
      products: products.results || [],
      galleries: galleries.results || [],
      schoolOrders: schoolOrders.results || [],
      schoolLines: schoolLines.results || [],
      schoolYears: schoolYears.results || [],
      schoolLabCosts: schoolLabCosts.results || [],
      studio: [
        ...(bookings.results || []).map((b) => ({ kind: "session", ...b })),
        ...(contracts.results || []).map((c) => ({ kind: "session", ...c })),
        ...invoicePayments,
        ...(gifts.results || []).map((g) => ({ kind: "gift", ...g })),
      ],
      nowSeconds,
    }),
    // Établissements créés : l'admin affiche alors la série scolaire, même vide.
    hasSchools: (schoolCount?.n || 0) > 0,
  });
}

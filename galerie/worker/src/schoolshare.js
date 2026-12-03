// Part de l'établissement (photo scolaire).
//
// Beaucoup d'écoles, de crèches et de clubs reçoivent une part des ventes
// photo : un pourcentage des ventes, ou un montant par article vendu. Le
// photographe la règle une fois par année ; Holypixx la calcule sur les
// commandes payées (montants payés par les familles, hors frais de port),
// produit un relevé à remettre à l'établissement (PDF, en français, anglais
// ou néerlandais) et note quand la part a été versée.

import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { json, fail } from "./http.js";
import { groupPackLines } from "./schoolshop.js";

export const SHARE_MODES = ["", "percent", "per_item"];
// Pourcentage en points de base (1 000 = 10 %), au plus 50 %.
export const SHARE_PERCENT_MAX = 5000;
// Montant par article en centimes, au plus 50 €.
export const SHARE_PER_ITEM_MAX = 5000;

function now() {
  return Math.floor(Date.now() / 1000);
}

// Réglage validé : { mode, value } ou { error }.
export function normalizeShare(body) {
  const mode = String(body?.mode ?? "");
  if (!SHARE_MODES.includes(mode)) return { error: "Mode de calcul inconnu" };
  if (!mode) return { mode: "", value: 0 };
  const raw = String(body?.value ?? "").trim().replace(",", ".").replace(/\s|%|€/g, "");
  const number = Number(raw);
  if (!raw || !Number.isFinite(number) || number <= 0) return { error: mode === "percent" ? "Pourcentage invalide" : "Montant invalide" };
  const value = Math.round(number * 100);
  if (mode === "percent" && value > SHARE_PERCENT_MAX) return { error: "50 % au plus" };
  if (mode === "per_item" && value > SHARE_PER_ITEM_MAX) return { error: "50 € par article au plus" };
  return { mode, value };
}

// Calcul pur : lignes payées (packs regroupés) → ventes par produit, totaux
// et part. Les frais de port n'entrent jamais dans la base de calcul.
export function shareFigures(lines, mode, value) {
  const articles = groupPackLines(lines);
  const products = new Map();
  let salesCents = 0;
  let quantity = 0;
  for (const a of articles) {
    const amount = a.price_cents * a.quantity;
    salesCents += amount;
    quantity += a.quantity;
    const key = a.name;
    const row = products.get(key) || { name: a.name, quantity: 0, salesCents: 0 };
    row.quantity += a.quantity;
    row.salesCents += amount;
    products.set(key, row);
  }
  const shareCents = mode === "percent" ? Math.round((salesCents * value) / 10000) : mode === "per_item" ? quantity * value : 0;
  return {
    products: [...products.values()].sort((x, y) => y.salesCents - x.salesCents || x.name.localeCompare(y.name, "fr")),
    salesCents, articles: quantity, shareCents,
  };
}

async function ownedYear(env, photographerId, yearId) {
  return env.DB.prepare(
    `SELECT y.*, s.kind AS school_kind, s.name AS school_name, s.address AS school_address, s.contact_name AS school_contact
     FROM school_years y JOIN schools s ON s.id = y.school_id WHERE y.id = ? AND s.photographer_id = ?`
  ).bind(yearId, photographerId).first();
}

// Part d'une année, pour l'écran et le relevé.
export async function shareForYear(env, year) {
  const { results: lines } = await env.DB.prepare(
    `SELECT l.id, l.order_id, l.child_id, l.product_id, l.name, l.kind, l.price_cents, l.quantity, l.pack_size
     FROM school_order_lines l JOIN school_orders o ON o.id = l.order_id
     WHERE o.year_id = ? AND o.status = 'paid'`
  ).bind(year.id).all();
  const stats = await env.DB.prepare(
    `SELECT COUNT(*) AS orders, COUNT(DISTINCT family_id) AS families, MIN(paid_at) AS first_paid, MAX(paid_at) AS last_paid
     FROM school_orders WHERE year_id = ? AND status = 'paid'`
  ).bind(year.id).first();
  const figures = shareFigures(lines, year.share_mode || "", year.share_value || 0);
  return {
    mode: year.share_mode || "",
    value: year.share_value || 0,
    ...figures,
    orders: stats?.orders || 0,
    families: stats?.families || 0,
    firstPaidAt: stats?.first_paid || null,
    lastPaidAt: stats?.last_paid || null,
    paidAt: year.share_paid_at || null,
    paidCents: year.share_paid_cents || 0,
  };
}

/* ---------- Relevé PDF ---------- */

const A4 = [595.28, 841.89];
const INK = rgb(0.086, 0.125, 0.227);
const MUTED = rgb(0.42, 0.45, 0.53);
const LINE = rgb(0.85, 0.86, 0.9);
const ACCENT = rgb(0.231, 0.231, 0.965);

const STATEMENT_TEXT = {
  fr: {
    title: "Relevé des ventes photo", subtitle: "Part revenant à l'établissement", year: "Année", from: "Photographe", to: "Établissement",
    date: "Relevé du", period: "Commandes payées du", periodTo: "au", product: "Article", qty: "Quantité", sales: "Ventes",
    orders: "Commandes", families: "Familles", articles: "Articles vendus", total: "Total des ventes",
    rulePercent: (v) => `Part de l'établissement : ${v} des ventes`, ruleItem: (v) => `Part de l'établissement : ${v} par article vendu`,
    ruleNone: "Aucune part n'est prévue pour cette année.", share: "Montant de la part", paid: (d) => `Versée le ${d}.`, due: "À verser.",
    note: "Montants payés par les familles (TVA comprise), hors frais de port. Les packs comptent pour un article.",
    vat: "TVA", locale: "fr-BE", none: "Aucune commande payée pour l'instant.",
  },
  en: {
    title: "Photo sales statement", subtitle: "Share due to the school", year: "Year", from: "Photographer", to: "School",
    date: "Statement date", period: "Paid orders from", periodTo: "to", product: "Item", qty: "Quantity", sales: "Sales",
    orders: "Orders", families: "Families", articles: "Items sold", total: "Total sales",
    rulePercent: (v) => `School share: ${v} of sales`, ruleItem: (v) => `School share: ${v} per item sold`,
    ruleNone: "No share is set for this year.", share: "Share amount", paid: (d) => `Paid on ${d}.`, due: "To be paid.",
    note: "Amounts paid by families (VAT included), excluding shipping. A pack counts as one item.",
    vat: "VAT", locale: "en-GB", none: "No paid orders yet.",
  },
  nl: {
    title: "Overzicht fotoverkoop", subtitle: "Aandeel voor de school", year: "Jaar", from: "Fotograaf", to: "School",
    date: "Overzicht van", period: "Betaalde bestellingen van", periodTo: "tot", product: "Artikel", qty: "Aantal", sales: "Verkoop",
    orders: "Bestellingen", families: "Gezinnen", articles: "Verkochte artikelen", total: "Totale verkoop",
    rulePercent: (v) => `Aandeel van de school: ${v} van de verkoop`, ruleItem: (v) => `Aandeel van de school: ${v} per verkocht artikel`,
    ruleNone: "Voor dit jaar is geen aandeel ingesteld.", share: "Bedrag van het aandeel", paid: (d) => `Betaald op ${d}.`, due: "Nog te betalen.",
    note: "Bedragen betaald door de gezinnen (btw inbegrepen), zonder verzendkosten. Een pakket telt als één artikel.",
    vat: "Btw", locale: "nl-BE", none: "Nog geen betaalde bestellingen.",
  },
};

// Les polices standard du PDF (WinAnsi) ne connaissent pas les espaces
// fines insécables des nombres formatés : on les remplace.
function pdfSafe(text) {
  return String(text ?? "").replace(/[   ]/g, " ").replace(/[‘’]/g, "'").replace(/[^\x20-\x7e\xa0-\xff€œŒ–—…•]/g, "");
}

function euros(cents, lang) {
  const amount = ((cents || 0) / 100).toLocaleString(STATEMENT_TEXT[lang].locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return lang === "nl" ? `€ ${amount}` : lang === "en" ? `€${amount}` : `${amount} €`;
}

function percentText(value, lang) {
  const n = (value / 100).toLocaleString(STATEMENT_TEXT[lang].locale, { maximumFractionDigits: 2 });
  return lang === "fr" ? `${n} %` : `${n}%`;
}

// Fonction pure : le PDF ne dépend que de ce qu'on lui passe.
export async function buildShareStatementPdf(data) {
  const lang = STATEMENT_TEXT[data.lang] ? data.lang : "fr";
  const t = STATEMENT_TEXT[lang];
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const left = 50;
  const right = A4[0] - 50;
  let page = doc.addPage(A4);
  let y = A4[1] - 60;
  const colon = lang === "fr" ? " : " : ": ";
  const date = (s) => new Date(s * 1000).toLocaleDateString(t.locale, { day: "numeric", month: "long", year: "numeric" });

  const text = (str, x, opts = {}) => {
    const f = opts.bold ? bold : font;
    const size = opts.size || 10;
    const value = pdfSafe(str);
    const width = f.widthOfTextAtSize(value, size);
    page.drawText(value, { x: opts.alignRight ? x - width : x, y, size, font: f, color: opts.color || INK });
  };
  const rule = (color = LINE, thickness = 0.6) => page.drawLine({ start: { x: left, y }, end: { x: right, y }, thickness, color });
  const ensure = (space) => {
    if (y - space > 70) return;
    page = doc.addPage(A4);
    y = A4[1] - 60;
  };
  // Coupe une ligne trop longue en plusieurs (largeur en points).
  const wrap = (str, width, size, f = font) => {
    const words = pdfSafe(str).split(" ");
    const out = [];
    let current = "";
    for (const w of words) {
      const next = current ? `${current} ${w}` : w;
      if (f.widthOfTextAtSize(next, size) > width && current) { out.push(current); current = w; } else current = next;
    }
    if (current) out.push(current);
    return out;
  };

  text(t.title, left, { size: 20, bold: true });
  y -= 20;
  text(`${t.subtitle} · ${data.schoolName}`, left, { size: 11, color: MUTED });
  y -= 34;

  // Photographe et établissement, côte à côte.
  const colX = left + 270;
  const top = y;
  text(t.from, left, { size: 9, color: MUTED });
  y -= 14;
  text(data.seller.name || "—", left, { size: 11, bold: true });
  for (const l of String(data.seller.address || "").split("\n").filter(Boolean).slice(0, 4)) { y -= 13; text(l, left); }
  if (data.seller.vatNumber) { y -= 13; text(`${t.vat}${colon}${data.seller.vatNumber}`, left); }
  const leftBottom = y;
  y = top;
  text(t.to, colX, { size: 9, color: MUTED });
  y -= 14;
  text(data.schoolName, colX, { size: 11, bold: true });
  for (const l of wrap(String(data.schoolAddress || "").replace(/\n/g, ", "), right - colX, 10).slice(0, 3)) { y -= 13; text(l, colX); }
  if (data.schoolContact) { y -= 13; text(data.schoolContact, colX); }
  y = Math.min(y, leftBottom) - 30;

  text(`${t.year}${colon}${data.yearLabel}`, left, { size: 10, bold: true });
  text(`${t.date} ${date(data.issuedAt)}`, right, { size: 10, color: MUTED, alignRight: true });
  y -= 14;
  if (data.firstPaidAt) {
    text(`${t.period} ${date(data.firstPaidAt)} ${t.periodTo} ${date(data.lastPaidAt)}`, left, { size: 10, color: MUTED });
    y -= 14;
  }
  y -= 16;

  if (!data.products.length) {
    text(t.none, left, { size: 11 });
    y -= 30;
  } else {
    text(t.product, left, { size: 9, color: MUTED });
    text(t.qty, right - 120, { size: 9, color: MUTED, alignRight: true });
    text(t.sales, right, { size: 9, color: MUTED, alignRight: true });
    y -= 7;
    rule();
    for (const p of data.products) {
      ensure(24);
      y -= 18;
      text(p.name.length > 70 ? `${p.name.slice(0, 68)}…` : p.name, left);
      text(String(p.quantity), right - 120, { alignRight: true });
      text(euros(p.salesCents, lang), right, { alignRight: true });
    }
    y -= 10;
    rule(INK, 0.8);
    y -= 20;
    text(t.total, left, { size: 11, bold: true });
    text(String(data.articles), right - 120, { size: 11, bold: true, alignRight: true });
    text(euros(data.salesCents, lang), right, { size: 11, bold: true, alignRight: true });
    y -= 16;
    text(`${t.orders}${colon}${data.orders} · ${t.families}${colon}${data.families} · ${t.articles}${colon}${data.articles}`, left, { size: 9, color: MUTED });
    y -= 36;
  }

  ensure(110);
  const rule1 = data.mode === "percent" ? t.rulePercent(percentText(data.value, lang)) : data.mode === "per_item" ? t.ruleItem(euros(data.value, lang)) : t.ruleNone;
  text(rule1, left, { size: 11 });
  y -= 30;
  if (data.mode) {
    page.drawRectangle({ x: left, y: y - 16, width: right - left, height: 44, color: rgb(0.94, 0.94, 1) });
    y += 2;
    text(t.share, left + 14, { size: 13, bold: true });
    text(euros(data.shareCents, lang), right - 14, { size: 16, bold: true, color: ACCENT, alignRight: true });
    y -= 40;
    text(data.paidAt ? t.paid(date(data.paidAt)) : t.due, left, { size: 10, bold: Boolean(data.paidAt) });
    y -= 26;
  }
  for (const l of wrap(t.note, right - left, 9)) { ensure(14); text(l, left, { size: 9, color: MUTED }); y -= 12; }
  return doc.save();
}

/* ---------- Routes : /api/admin/school/years/:id/share… ---------- */

export async function handleSchoolShareAdmin(request, env, photographer, rest) {
  const [kind, id, sub, extra] = rest;
  if (kind !== "years" || sub !== "share") return null;
  const method = request.method;
  const year = await ownedYear(env, photographer.id, id);
  if (!year) return fail(404, "Année introuvable");

  if (rest.length === 3 && method === "GET") return json(await shareForYear(env, year));
  if (rest.length === 3 && method === "POST") {
    const checked = normalizeShare(await request.json().catch(() => null));
    if (checked.error) return fail(400, checked.error);
    await env.DB.prepare("UPDATE school_years SET share_mode = ?, share_value = ? WHERE id = ?").bind(checked.mode, checked.value, year.id).run();
    return json(await shareForYear(env, { ...year, share_mode: checked.mode, share_value: checked.value }));
  }
  // POST …/share/paid { paid } — part versée (ou annulation de la mention).
  if (rest.length === 4 && extra === "paid" && method === "POST") {
    const body = await request.json().catch(() => null);
    const current = await shareForYear(env, year);
    const paidAt = body?.paid ? now() : null;
    const paidCents = body?.paid ? current.shareCents : 0;
    await env.DB.prepare("UPDATE school_years SET share_paid_at = ?, share_paid_cents = ? WHERE id = ?").bind(paidAt, paidCents, year.id).run();
    return json({ ...current, paidAt, paidCents });
  }
  // GET …/share/statement?lang=fr|en|nl — relevé PDF pour l'établissement.
  if (rest.length === 4 && extra === "statement" && method === "GET") {
    const lang = new URL(request.url).searchParams.get("lang");
    const share = await shareForYear(env, year);
    const bytes = await buildShareStatementPdf({
      ...share,
      lang,
      issuedAt: now(),
      schoolName: year.school_name, schoolAddress: year.school_address, schoolContact: year.school_contact, yearLabel: year.label,
      seller: {
        name: photographer.billing_company_name || photographer.studio_name || "",
        address: photographer.billing_address || "", vatNumber: photographer.billing_vat_number || "",
      },
    });
    const stem = `releve-${year.school_name}-${year.label}`.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();
    return new Response(bytes, {
      headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${stem}.pdf"`, "cache-control": "no-store" },
    });
  }
  return fail(404, "Route inconnue");
}

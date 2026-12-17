// Planche de tickets d'un stand photo (voir worker/src/stands.js) : une page
// HTML à imprimer (A4, 8 tickets par page, traits de coupe). Chaque ticket
// porte son numéro, un grand QR (la page famille, avec son code) et le code
// en clair. Le QR sert aussi au tri des photos : le photographe
// photographie le ticket avant chaque famille.

import QRCode from "qrcode";

const TEXT = {
  fr: {
    title: "Tickets",
    print: "Imprimer",
    hint: "Imprimez sur du papier A4 (format réel, sans marges ajoutées), puis découpez le long des pointillés.",
    scan: "Scannez pour recevoir vos photos",
    printed: "Votre photo imprimée vous est remise sur place.",
    keep: "Gardez ce ticket : c'est votre accès à vos photos.",
    code: "Code",
    number: "N°",
  },
  en: {
    title: "Tickets",
    print: "Print",
    hint: "Print on A4 paper (actual size, no added margins), then cut along the dotted lines.",
    scan: "Scan to receive your photos",
    printed: "Your printed photo is handed to you here.",
    keep: "Keep this ticket: it is your access to your photos.",
    code: "Code",
    number: "No.",
  },
  nl: {
    title: "Tickets",
    print: "Afdrukken",
    hint: "Druk af op A4-papier (werkelijke grootte, zonder extra marges) en knip langs de stippellijnen.",
    scan: "Scan om je foto's te ontvangen",
    printed: "Je afgedrukte foto krijg je hier meteen mee.",
    keep: "Bewaar dit ticket: het is je toegang tot je foto's.",
    code: "Code",
    number: "Nr.",
  },
};

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

function formatDate(day, lang) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || "")) return "";
  const d = new Date(`${day}T12:00:00Z`);
  return d.toLocaleDateString(lang === "en" ? "en-GB" : lang === "nl" ? "nl-BE" : "fr-BE", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

export async function renderTicketSheet({ stand, tickets, studioName, uiLang = "fr" }) {
  const lang = TEXT[stand.language] ? stand.language : "fr";
  const t = TEXT[lang];
  const ui = TEXT[uiLang] || TEXT.fr;
  const when = [formatDate(stand.eventDate, lang), stand.place].filter(Boolean).join(" · ");
  const cards = [];
  for (const ticket of tickets) {
    const svg = await QRCode.toString(ticket.url || ticket.code, { type: "svg", errorCorrectionLevel: "M", margin: 0, color: { dark: "#000000", light: "#ffffff" } });
    cards.push(
      `<article class="tk">
        <div class="tk-head"><span class="tk-studio">${esc(studioName)}</span><span class="tk-no">${t.number} ${String(ticket.number).padStart(3, "0")}</span></div>
        <div class="tk-body">
          <div class="tk-qr">${svg}</div>
          <div class="tk-text">
            <p class="tk-event">${esc(stand.title)}</p>
            ${when ? `<p class="tk-when">${esc(when)}</p>` : ""}
            <p class="tk-scan">${esc(t.scan)}</p>
            ${stand.printOnSite ? `<p class="tk-small">${esc(t.printed)}</p>` : ""}
            <p class="tk-small">${esc(t.keep)}</p>
            <p class="tk-code">${t.code} <strong>${esc(ticket.code)}</strong></p>
          </div>
        </div>
      </article>`
    );
  }
  const pages = [];
  for (let i = 0; i < cards.length; i += 8) pages.push(`<section class="sheet">${cards.slice(i, i + 8).join("")}</section>`);
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex" />
<title>${esc(ui.title)} · ${esc(stand.title)}</title>
<style>
  @page { size: A4 portrait; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #111; background: #e9e9ef; }
  .bar { position: sticky; top: 0; display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 12px 20px; background: #fff; border-bottom: 1px solid #ddd; font-size: 14px; z-index: 1; }
  .bar button { font: inherit; font-weight: 600; padding: 8px 18px; border: 0; border-radius: 8px; background: #3b3bf6; color: #fff; cursor: pointer; }
  .sheet { width: 210mm; height: 297mm; margin: 12px auto; background: #fff; display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: repeat(4, 1fr); padding: 6mm; break-after: page; }
  .tk { border: 0.3mm dashed #9a9aa8; padding: 5mm 5mm 4mm; display: flex; flex-direction: column; gap: 3mm; overflow: hidden; }
  .tk-head { display: flex; justify-content: space-between; align-items: baseline; gap: 3mm; }
  .tk-studio { font-size: 3.4mm; font-weight: 600; color: #444; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .tk-no { font-size: 7.5mm; font-weight: 800; letter-spacing: -0.02em; }
  .tk-body { display: grid; grid-template-columns: 38mm 1fr; gap: 4mm; align-items: start; }
  .tk-qr svg { display: block; width: 38mm; height: 38mm; }
  .tk-event { font-size: 3.6mm; font-weight: 700; line-height: 1.25; }
  .tk-when { font-size: 3mm; color: #555; margin-top: 0.8mm; }
  .tk-scan { font-size: 3.6mm; font-weight: 600; margin-top: 2.4mm; line-height: 1.25; }
  .tk-small { font-size: 2.7mm; color: #444; margin-top: 1.2mm; line-height: 1.3; }
  .tk-code { font-size: 3mm; margin-top: 2mm; color: #444; }
  .tk-code strong { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 3.8mm; color: #111; letter-spacing: 0.04em; }
  @media print { body { background: #fff; } .bar { display: none; } .sheet { margin: 0; } }
</style>
</head>
<body>
<div class="bar"><span>${esc(ui.hint)}</span><button type="button" onclick="window.print()">${esc(ui.print)}</button></div>
${pages.join("\n")}
</body>
</html>`;
}

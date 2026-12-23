// Alerte par e-mail au photographe quand une capture d'écran est
// suspectée chez un client, et réinitialisation de mot de passe. Best-effort :
// sans RESEND_API_KEY configurée, ou si Resend est indisponible, on n'envoie
// rien et on ne fait jamais échouer la requête du visiteur pour autant (voir
// viewer.js / authPhotographer.js, toujours appelé via ctx.waitUntil, jamais
// attendu par la réponse HTTP).

import { photographerMailLanguage, languageOf, localeOf, pick } from "./i18n.js";

const REASON_LABELS = {
  "impr-ecran": "la touche Impr. écran",
  "capture-macos": "un raccourci de capture macOS",
  "absence-breve": "un raccourci de capture (Cmd ou Windows + Maj), suivi d'un bref changement de fenêtre",
};

const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const SERIF = "Georgia,'Times New Roman',serif";
const ROSE = "#b98a7a";
const ROSE_DEEP = "#9c6f61";
const CREAM = "#f7f2ec";
const INK = "#2b2521";
const CHARCOAL = "#3a332e";
const MUTED = "#7c716a";

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatWhen(ts) {
  return new Date(ts * 1000).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" });
}

// Bouton à base de tableau plutôt qu'un simple lien : c'est la façon la plus
// fiable d'obtenir un vrai bouton (fond, coins arrondis) qui survive aux
// clients mail les plus capricieux (Outlook compris), sans dépendance CSS externe.
function emailButton(url, label) {
  return `
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:26px 0 0;">
      <tr>
        <td style="border-radius:999px;background:${ROSE};">
          <a href="${escapeHtml(url)}"
             style="display:inline-block;padding:14px 30px;font-family:${SANS};font-size:14px;
                    font-weight:600;color:#ffffff;text-decoration:none;border-radius:999px;">
            ${escapeHtml(label)}
          </a>
        </td>
      </tr>
    </table>
  `.trim();
}

// Emballage commun : en-tête avec la marque, carte blanche pour le contenu,
// pied de page. `bodyHtml` est déjà échappé par l'appelant — cette fonction
// ne fait que le positionner.
function emailShell({ preheader, bodyHtml, lang }) {
  return `
<!doctype html>
<html lang="${lang === "en" || lang === "nl" ? lang : "fr"}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="light" />
  </head>
  <body style="margin:0;padding:0;background:${CREAM};">
    <span style="display:none;max-height:0;overflow:hidden;font-size:1px;color:${CREAM};">${escapeHtml(preheader)}</span>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${CREAM};">
      <tr>
        <td align="center" style="padding:40px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;">
            <tr>
              <td style="padding-bottom:22px;">
                <table role="presentation" cellpadding="0" cellspacing="0">
                  <tr>
                    <td style="width:34px;height:34px;background:${ROSE};border-radius:8px;text-align:center;">
                      <span style="display:inline-block;line-height:34px;color:#ffffff;font-family:${SERIF};font-size:18px;font-weight:700;">H</span>
                    </td>
                    <td style="padding-left:10px;font-family:${SERIF};font-size:18px;font-weight:700;color:${INK};">
                      Holypixx
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="background:#ffffff;border-radius:16px;padding:34px 30px;">
                ${bodyHtml}
              </td>
            </tr>
            <tr>
              <td style="padding-top:22px;text-align:center;">
                <p style="margin:0;font-family:${SANS};font-size:12px;color:${MUTED};">
                  ${lang === "en" ? "Holypixx — protected galleries for photographers" : lang === "nl" ? "Holypixx — beveiligde galerijen voor fotografen" : "Holypixx — galeries protégées pour photographes"}
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>
  `.trim();
}

function eyebrow(text) {
  return `<p style="margin:0 0 6px;font-family:${SANS};font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:${ROSE_DEEP};font-weight:700;">${escapeHtml(text)}</p>`;
}

function heading(text) {
  return `<h1 style="margin:0 0 18px;font-family:${SERIF};font-size:22px;font-weight:700;color:${INK};line-height:1.3;">${text}</h1>`;
}

function paragraph(html, opts) {
  const small = opts && opts.small;
  return `<p style="margin:0 0 14px;font-family:${SANS};font-size:${small ? "13px" : "15px"};line-height:1.6;color:${small ? MUTED : CHARCOAL};">${html}</p>`;
}

// Fonction pure (pas d'accès réseau) : facile à tester unitairement.
export function buildCaptureAlertEmail({ studioName, galleryTitle, clientName, photoLabel, reason, ts, adminUrl, lang }) {
  if (photographerMailLanguage(lang) === "en") return captureAlertEn({ studioName, galleryTitle, clientName, photoLabel, reason, ts, adminUrl });
  const reasonLabel = REASON_LABELS[reason] || "une capture d'écran";
  const subject = `Capture suspectée sur « ${galleryTitle} »`;
  const photoLine = photoLabel
    ? `<strong>${escapeHtml(photoLabel)}</strong> était affichée à ce moment-là.`
    : "Aucune photo précise n'a pu être identifiée (capture depuis la vue d'ensemble).";

  const bodyHtml = [
    eyebrow("Alerte de capture"),
    heading(`Capture suspectée sur « ${escapeHtml(galleryTitle)} »`),
    paragraph(`Bonjour${studioName ? " " + escapeHtml(studioName) : ""},`),
    paragraph(
      `Un visiteur de votre galerie <strong>${escapeHtml(galleryTitle)}</strong>` +
        `${clientName ? " (" + escapeHtml(clientName) + ")" : ""} a déclenché ${reasonLabel} le ${escapeHtml(formatWhen(ts))}.`
    ),
    paragraph(photoLine),
    paragraph(
      "Il ne s'agit jamais d'une certitude absolue — seulement d'un signal fort, consigné dans le journal d'accès de cette galerie.",
      { small: true }
    ),
    adminUrl ? emailButton(adminUrl, "Ouvrir mon tableau de bord") : "",
  ].join("\n");

  const html = emailShell({ preheader: `Capture suspectée sur ${galleryTitle}`, bodyHtml });

  const text =
    `Un visiteur de votre galerie "${galleryTitle}"${clientName ? " (" + clientName + ")" : ""} ` +
    `a déclenché ${reasonLabel} le ${formatWhen(ts)}. ` +
    (photoLabel ? `Photo concernée : ${photoLabel}.` : "Photo non identifiée (vue d'ensemble).") +
    (adminUrl ? ` Tableau de bord : ${adminUrl}` : "");

  return { subject, html, text };
}

// Fonction pure : facile à tester unitairement, sans accès réseau.
export function buildPasswordResetEmail({ studioName, resetUrl, ts, lang }) {
  if (photographerMailLanguage(lang) === "en") return passwordResetEn({ studioName, resetUrl, ts });
  const subject = "Réinitialisation de votre mot de passe Holypixx";

  const bodyHtml = [
    eyebrow("Sécurité du compte"),
    heading("Réinitialiser votre mot de passe"),
    paragraph(`Bonjour${studioName ? " " + escapeHtml(studioName) : ""},`),
    paragraph(`Une réinitialisation de mot de passe a été demandée pour votre compte Holypixx le ${escapeHtml(formatWhen(ts))}.`),
    emailButton(resetUrl, "Choisir un nouveau mot de passe"),
    `<div style="height:20px;"></div>`,
    paragraph(
      "Ce lien n'est valable qu'une demi-heure et ne fonctionne qu'une seule fois. Si vous n'êtes pas à l'origine de cette demande, ignorez simplement cet e-mail : votre mot de passe actuel reste inchangé.",
      { small: true }
    ),
  ].join("\n");

  const html = emailShell({ preheader: "Choisissez un nouveau mot de passe pour votre compte Holypixx", bodyHtml });

  const text =
    `Une réinitialisation de mot de passe a été demandée pour votre compte Holypixx le ${formatWhen(ts)}. ` +
    `Choisissez un nouveau mot de passe : ${resetUrl} ` +
    `Ce lien n'est valable qu'une demi-heure et ne fonctionne qu'une seule fois. ` +
    "Si vous n'êtes pas à l'origine de cette demande, ignorez simplement cet e-mail.";

  return { subject, html, text };
}

// Fonction pure : facile à tester unitairement, sans accès réseau.
// Lien de connexion à l'espace famille du module scolaire (ecole.html), dans
// la langue de la page d'où la famille l'a demandé (fr, en ou nl).
export function buildFamilyLoginLinkEmail({ loginUrl, ts, lang }) {
  const l = languageOf(lang);
  const when = l === "fr" ? formatWhen(ts) : new Date(ts * 1000).toLocaleString(localeOf(l), { dateStyle: "long", timeStyle: "short" });
  const subject = pick(l, "Votre lien pour retrouver les photos de vos enfants", "Your link to your children's photos", "Je link naar de foto's van je kinderen");
  const validity = pick(l,
    "Ce lien n'est valable qu'une demi-heure et ne fonctionne qu'une seule fois.",
    "This link is valid for half an hour and works only once.",
    "Deze link is een halfuur geldig en werkt maar één keer.");
  const bodyHtml = [
    eyebrow(pick(l, "Espace famille", "Family area", "Gezinsruimte")),
    heading(pick(l, "Retrouver vos photos", "Find your photos", "Je foto's terugvinden")),
    paragraph(pick(l,
      `Vous avez demandé à vous connecter à votre espace famille le ${escapeHtml(when)}.`,
      `You asked to sign in to your family area on ${escapeHtml(when)}.`,
      `Je hebt op ${escapeHtml(when)} gevraagd om in te loggen op je gezinsruimte.`)),
    emailButton(loginUrl, pick(l, "Ouvrir mon espace famille", "Open my family area", "Mijn gezinsruimte openen")),
    `<div style="height:20px;"></div>`,
    paragraph(
      validity + " " + pick(l,
        "Si vous n'êtes pas à l'origine de cette demande, ignorez simplement cet e-mail.",
        "If you didn't ask for it, simply ignore this email.",
        "Heb je dit niet zelf gevraagd? Dan kun je deze e-mail gewoon negeren."),
      { small: true }
    ),
  ].join("\n");
  const preheader = pick(l, "Votre lien de connexion à l'espace famille", "Your sign-in link to the family area", "Je link om in te loggen op je gezinsruimte");
  const html = emailShell({ preheader, bodyHtml, lang: l });
  const text =
    pick(l,
      `Vous avez demandé à vous connecter à votre espace famille le ${when}. Ouvrez-le ici : ${loginUrl} `,
      `You asked to sign in to your family area on ${when}. Open it here: ${loginUrl} `,
      `Je hebt op ${when} gevraagd om in te loggen op je gezinsruimte. Open ze hier: ${loginUrl} `) +
    validity;
  return { subject, html, text };
}

// Fonction pure : facile à tester unitairement, sans accès réseau.
export function buildEmailChangeConfirmationEmail({ studioName, confirmUrl, ts, lang }) {
  if (photographerMailLanguage(lang) === "en") return emailChangeEn({ studioName, confirmUrl, ts });
  const subject = "Confirmez votre nouvelle adresse e-mail Holypixx";

  const bodyHtml = [
    eyebrow("Sécurité du compte"),
    heading("Confirmer votre nouvelle adresse"),
    paragraph(`Bonjour${studioName ? " " + escapeHtml(studioName) : ""},`),
    paragraph(`Un changement d'adresse e-mail a été demandé pour votre compte Holypixx le ${escapeHtml(formatWhen(ts))}. Cette adresse-ci deviendra votre identifiant de connexion dès confirmation.`),
    emailButton(confirmUrl, "Confirmer cette adresse"),
    `<div style="height:20px;"></div>`,
    paragraph(
      "Ce lien n'est valable qu'une demi-heure et ne fonctionne qu'une seule fois. Si vous n'êtes pas à l'origine de cette demande, ignorez simplement cet e-mail : rien ne change tant que ce lien n'est pas ouvert.",
      { small: true }
    ),
  ].join("\n");

  const html = emailShell({ preheader: "Confirmez votre nouvelle adresse e-mail Holypixx", bodyHtml });

  const text =
    `Un changement d'adresse e-mail a été demandé pour votre compte Holypixx le ${formatWhen(ts)}. ` +
    `Confirmez cette adresse : ${confirmUrl} ` +
    `Ce lien n'est valable qu'une demi-heure et ne fonctionne qu'une seule fois. ` +
    "Si vous n'êtes pas à l'origine de cette demande, ignorez simplement cet e-mail.";

  return { subject, html, text };
}

function formatEuros(cents) {
  return ((cents || 0) / 100).toLocaleString("fr-BE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
}

// Fonction pure : facile à tester unitairement, sans accès réseau.
export function buildInvoiceEmail({ galleryTitle, number, amountCents, lang }) {
  if (lang === "nl") return invoiceEmailNl({ galleryTitle, number, amountCents });
  if (lang === "en") return invoiceEmailEn({ galleryTitle, number, amountCents });
  const subject = `Votre facture ${number} — ${galleryTitle}`;

  const bodyHtml = [
    eyebrow("Facture"),
    heading(`Facture ${escapeHtml(number)}`),
    paragraph(
      `Merci pour votre règlement de <strong>${formatEuros(amountCents)}</strong> ` +
        `concernant « ${escapeHtml(galleryTitle)} ».`
    ),
    paragraph("Vous trouverez votre facture en pièce jointe de cet e-mail (PDF).", { small: true }),
  ].join("\n");

  const html = emailShell({ preheader: `Facture ${number} — ${galleryTitle}`, bodyHtml });

  const text =
    `Merci pour votre règlement de ${formatEuros(amountCents)} concernant "${galleryTitle}". ` +
    `Facture ${number} en pièce jointe.`;

  return { subject, html, text };
}

// Encodage base64 par blocs : `String.fromCharCode(...bytes)` déborderait la
// pile d'appels sur un fichier de plusieurs dizaines de Ko (peu probable ici,
// une facture d'une page, mais autant rester correct dans tous les cas).
/* ---------- Galeries en anglais (voir i18n.js) ----------
   Même mise en page que les versions françaises ; seuls les textes
   changent. Les e-mails au photographe restent en français. */

function formatEurosEn(cents) {
  return "€" + ((cents || 0) / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatDayEn(ts) {
  return new Date(ts * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "Europe/Brussels" });
}

function greetingEn(name, sentence) {
  return name ? `${escapeHtml(name)}, ${sentence.charAt(0).toLowerCase()}${sentence.slice(1)}` : sentence;
}

function enMail(subject, bodyHtml, text) {
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang: "en" }), text };
}

function invoiceEmailEn({ galleryTitle, number, amountCents }) {
  const subject = `Your invoice ${number} — ${galleryTitle}`;
  const bodyHtml = [
    eyebrow("Invoice"),
    heading(`Invoice ${escapeHtml(number)}`),
    paragraph(`Thank you for your payment of <strong>${formatEurosEn(amountCents)}</strong> for “${escapeHtml(galleryTitle)}”.`),
    paragraph("Your invoice is attached to this email (PDF).", { small: true }),
  ].join("\n");
  return { subject, html: emailShell({ preheader: `Invoice ${number} — ${galleryTitle}`, bodyHtml, lang: "en" }),
    text: `Thank you for your payment of ${formatEurosEn(amountCents)} for "${galleryTitle}". Invoice ${number} attached.` };
}

function clientReminderEn({ studioName, galleryTitle, clientName, daysLeft, selectedCount, galleryUrl }) {
  const when = daysLeft <= 1 ? "tomorrow" : `in ${daysLeft} days`;
  const subject = `Your gallery “${galleryTitle}” closes ${when}`;
  const selectionLine = selectedCount > 0
    ? `You already have ${selectedCount} favourite${selectedCount > 1 ? "s" : ""} — all that's left is to confirm your choice with the “Confirm my selection” button at the top of the gallery.`
    : "You haven't picked any photos yet: take a moment to browse them and heart your favourites, then confirm with the “Confirm my selection” button.";
  const bodyHtml =
    eyebrow(studioName || "Your gallery") +
    heading(`Your gallery closes ${escapeHtml(when)}`) +
    paragraph(greetingEn(clientName, `Your photos from “<strong>${escapeHtml(galleryTitle)}</strong>” stay online ${daysLeft <= 1 ? "until tomorrow" : `for another ${daysLeft} days`}.`)) +
    paragraph(escapeHtml(selectionLine)) +
    (galleryUrl ? emailButton(galleryUrl, "View my gallery") : "") +
    paragraph("You're receiving this message because a selection is expected on this gallery. Once it's confirmed, you won't receive any more reminders.", { small: true });
  const text = [`Your gallery “${galleryTitle}” closes ${when}.`, "", selectionLine, galleryUrl ? `\nView my gallery: ${galleryUrl}` : ""].join("\n");
  return enMail(subject, bodyHtml, text);
}

function printLinesHtmlEn(lines) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin:6px 0 16px;font-family:${SANS};font-size:14px;color:${CHARCOAL};">` +
    lines.map((l) =>
      `<tr><td style="padding:4px 0;">${l.copies} × ${escapeHtml(l.label)} <span style="color:${MUTED};">— photo no. ${l.photoNumber}</span></td>` +
      `<td style="padding:4px 0;text-align:right;white-space:nowrap;">${formatEurosEn(l.lineCents)}</td></tr>`
    ).join("") +
    `</table>`;
}

function printOrderConfirmationEn({ studioName, galleryTitle, recipientName, lines, shippingCents, totalCents, invoiceNumber }) {
  const subject = `Your print order is confirmed — ${galleryTitle}`;
  const bodyHtml =
    eyebrow(studioName || "Print order") +
    heading("Thank you for your order!") +
    paragraph(greetingEn(recipientName, `We've received your payment. Your prints from “<strong>${escapeHtml(galleryTitle)}</strong>” are going into production at our lab, then straight to your door.`)) +
    printLinesHtmlEn(lines) +
    paragraph(`Shipping: ${formatEurosEn(shippingCents)}<br /><strong>Total paid: ${formatEurosEn(totalCents)}</strong>`) +
    paragraph(`You'll receive an email with the tracking link as soon as it ships.${invoiceNumber ? ` Your invoice no. ${escapeHtml(invoiceNumber)} is attached to this message.` : ""}`, { small: true });
  const text = [
    `Your print order for “${galleryTitle}” is confirmed.`,
    "",
    lines.map((l) => `- ${l.copies} × ${l.label} (photo no. ${l.photoNumber}): ${formatEurosEn(l.lineCents)}`).join("\n"),
    `Shipping: ${formatEurosEn(shippingCents)}`,
    `Total paid: ${formatEurosEn(totalCents)}`,
    "",
    "You'll receive an email with the tracking link as soon as it ships.",
  ].join("\n");
  return enMail(subject, bodyHtml, text);
}

function deliveryReadyEn({ studioName, galleryTitle, clientName, count, galleryUrl, prints }) {
  const printsText = "Fancy a print, a canvas or a frame? Order them from your gallery: they are printed from your high-resolution photos and delivered to your door.";
  const subject = `Your photos “${galleryTitle}” are ready`;
  const countText = `${count} photo${count > 1 ? "s" : ""}`;
  const bodyHtml =
    eyebrow(studioName || "Your photos") +
    heading("Your photos are ready") +
    paragraph(greetingEn(clientName, `Your final photos from “<strong>${escapeHtml(galleryTitle)}</strong>” are waiting for you: ${escapeHtml(countText)} in high resolution, to download one by one or all at once.`)) +
    (galleryUrl ? emailButton(galleryUrl, "Download my photos") : "") +
    (prints ? paragraph(printsText) : "") +
    paragraph("Sign in with your gallery's usual password. Remember to save your photos before the gallery closes.", { small: true });
  const text = [
    `Your final photos from “${galleryTitle}” are ready: ${countText} in high resolution.`,
    galleryUrl ? `\nDownload my photos: ${galleryUrl}` : "",
    prints ? `\n${printsText}` : "",
    "\nSign in with your gallery's usual password.",
  ].join("\n");
  return enMail(subject, bodyHtml, text);
}

function promoLineEn(promo) {
  return promo ? `${promo.percent}% off all prints until ${formatDayEn(promo.endsAt)}` : "";
}

function printPromoEn({ studioName, galleryTitle, clientName, percent, endsAt, favoritesCount, galleryUrl }) {
  const until = formatDayEn(endsAt);
  const subject = `${percent}% off your prints until ${until}`;
  const favorites = favoritesCount > 0
    ? `Your ${favoritesCount} favourite${favoritesCount > 1 ? "s are" : " is"} ready for it: photo print, canvas, frame…`
    : "Photo prints, canvases, frames: pick your favourites and have them delivered to your door.";
  const bodyHtml =
    eyebrow(studioName || "Your photos") +
    heading(`${percent}% off your prints`) +
    paragraph(greetingEn(clientName, `Until <strong>${escapeHtml(until)}</strong>, every print from your gallery “<strong>${escapeHtml(galleryTitle)}</strong>” is ${percent}% off.`)) +
    paragraph(escapeHtml(favorites)) +
    (galleryUrl ? emailButton(galleryUrl, "Choose my prints") : "") +
    paragraph("Open a photo, then “Prints”: the discount is applied automatically. Delivered to your home.", { small: true });
  const text = [
    `Until ${until}, every print from your gallery “${galleryTitle}” is ${percent}% off.`,
    favorites,
    galleryUrl ? `\nChoose my prints: ${galleryUrl}` : "",
  ].join("\n");
  return enMail(subject, bodyHtml, text);
}

function cartReminderEn({ studioName, galleryTitle, clientName, items, promo, galleryUrl }) {
  const count = items.reduce((n, i) => n + i.copies, 0);
  const subject = `Your cart is waiting: ${count} print${count > 1 ? "s" : ""}`;
  const list = items.map((i) => `${i.copies} × ${i.label}`);
  const bodyHtml =
    eyebrow(studioName || "Your prints") +
    heading("Your cart is waiting") +
    paragraph(greetingEn(clientName, `You put together a print order in your gallery “<strong>${escapeHtml(galleryTitle)}</strong>” without completing it:`)) +
    `<ul style="margin:0 0 18px;padding-left:20px;color:#3a332e;font-size:15px;line-height:1.6;">${list.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>` +
    (promo ? paragraph(`<strong>${escapeHtml(promoLineEn(promo))}</strong>`) : "") +
    (galleryUrl ? emailButton(galleryUrl, "Complete my order") : "") +
    paragraph("Your cart is saved: just open your gallery, then “My prints”.", { small: true });
  const text = [
    `You put together a print order in your gallery “${galleryTitle}” without completing it:`,
    ...list.map((l) => `- ${l}`),
    promo ? `\n${promoLineEn(promo)}` : "",
    galleryUrl ? `\nComplete my order: ${galleryUrl}` : "",
  ].join("\n");
  return enMail(subject, bodyHtml, text);
}

function favoritesPrintEn({ studioName, galleryTitle, clientName, favoritesCount, promo, galleryUrl }) {
  const subject = "Your favourites deserve to be printed";
  const bodyHtml =
    eyebrow(studioName || "Your photos") +
    heading("Why not print them?") +
    paragraph(greetingEn(clientName, `You picked ${favoritesCount} favourite${favoritesCount > 1 ? "s" : ""} in “<strong>${escapeHtml(galleryTitle)}</strong>”. Photo print, canvas, frame or acrylic: your best photos deserve more than a screen.`)) +
    (promo ? paragraph(`<strong>${escapeHtml(promoLineEn(promo))}</strong>`) : "") +
    (galleryUrl ? emailButton(galleryUrl, "See the prints") : "") +
    paragraph("Made by our partner lab and delivered to your door.", { small: true });
  const text = [
    `You picked ${favoritesCount} favourite${favoritesCount > 1 ? "s" : ""} in “${galleryTitle}”. Photo print, canvas, frame: your best photos deserve more than a screen.`,
    promo ? promoLineEn(promo) : "",
    galleryUrl ? `\nSee the prints: ${galleryUrl}` : "",
  ].join("\n");
  return enMail(subject, bodyHtml, text);
}

function printOrderShippedEn({ studioName, galleryTitle, recipientName, trackingUrl }) {
  const subject = `Your prints are on their way — ${galleryTitle}`;
  const bodyHtml =
    eyebrow(studioName || "Print order") +
    heading("Your prints are on their way") +
    paragraph(greetingEn(recipientName, `Your prints from “<strong>${escapeHtml(galleryTitle)}</strong>” have just shipped.`)) +
    (trackingUrl ? emailButton(trackingUrl, "Track my parcel") : paragraph("The carrier doesn't provide a tracking link for this shipment.", { small: true }));
  return enMail(subject, bodyHtml, `Your prints from “${galleryTitle}” have just shipped.${trackingUrl ? `\n\nTracking: ${trackingUrl}` : ""}`);
}

/* ---------- Galeries en néerlandais (voir i18n.js) ----------
   Même mise en page que les versions françaises et anglaises ; seuls les
   textes changent. Néerlandais de Belgique, tutoiement (je/jij/jouw).
   Montants « € 45,00 », dates en nl-BE. */

function formatEurosNl(cents) {
  return "€ " + ((cents || 0) / 100).toLocaleString("nl-BE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatDayNl(ts) {
  return new Date(ts * 1000).toLocaleDateString("nl-BE", { day: "numeric", month: "long", timeZone: "Europe/Brussels" });
}

function greetingNl(name, sentence) {
  return name ? `${escapeHtml(name)}, ${sentence.charAt(0).toLowerCase()}${sentence.slice(1)}` : sentence;
}

function nlMail(subject, bodyHtml, text, preheader) {
  return { subject, html: emailShell({ preheader: preheader || subject, bodyHtml, lang: "nl" }), text };
}

function invoiceEmailNl({ galleryTitle, number, amountCents }) {
  const subject = `Je factuur ${number} — ${galleryTitle}`;
  const bodyHtml = [
    eyebrow("Factuur"),
    heading(`Factuur ${escapeHtml(number)}`),
    paragraph(`Bedankt voor je betaling van <strong>${formatEurosNl(amountCents)}</strong> voor “${escapeHtml(galleryTitle)}”.`),
    paragraph("Je factuur zit als bijlage bij deze e-mail (pdf).", { small: true }),
  ].join("\n");
  return nlMail(subject, bodyHtml,
    `Bedankt voor je betaling van ${formatEurosNl(amountCents)} voor "${galleryTitle}". Factuur ${number} in bijlage.`,
    `Factuur ${number} — ${galleryTitle}`);
}

function clientReminderNl({ studioName, galleryTitle, clientName, daysLeft, selectedCount, galleryUrl }) {
  const when = daysLeft <= 1 ? "morgen" : `over ${daysLeft} dagen`;
  const subject = `Je galerij “${galleryTitle}” sluit ${when}`;
  const selectionLine = selectedCount > 0
    ? `Je hebt al ${selectedCount} favoriet${selectedCount > 1 ? "en" : ""} — je hoeft je keuze alleen nog te bevestigen met de knop “Mijn selectie bevestigen” bovenaan de galerij.`
    : "Je hebt nog geen foto's gekozen: neem even de tijd om ze te bekijken en geef je favorieten een hartje. Bevestig daarna met de knop “Mijn selectie bevestigen”.";
  const bodyHtml =
    eyebrow(studioName || "Je galerij") +
    heading(`Je galerij sluit ${escapeHtml(when)}`) +
    paragraph(greetingNl(clientName, `Je foto's van “<strong>${escapeHtml(galleryTitle)}</strong>” blijven ${daysLeft <= 1 ? "nog tot morgen" : `nog ${daysLeft} dagen`} online.`)) +
    paragraph(escapeHtml(selectionLine)) +
    (galleryUrl ? emailButton(galleryUrl, "Mijn galerij bekijken") : "") +
    paragraph("Je krijgt dit bericht omdat er in deze galerij een selectie verwacht wordt. Zodra je selectie bevestigd is, krijg je geen herinneringen meer.", { small: true });
  const text = [`Je galerij “${galleryTitle}” sluit ${when}.`, "", selectionLine, galleryUrl ? `\nMijn galerij bekijken: ${galleryUrl}` : ""].join("\n");
  return nlMail(subject, bodyHtml, text);
}

function printLinesHtmlNl(lines) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin:6px 0 16px;font-family:${SANS};font-size:14px;color:${CHARCOAL};">` +
    lines.map((l) =>
      `<tr><td style="padding:4px 0;">${l.copies} × ${escapeHtml(l.label)} <span style="color:${MUTED};">— foto nr. ${l.photoNumber}</span></td>` +
      `<td style="padding:4px 0;text-align:right;white-space:nowrap;">${formatEurosNl(l.lineCents)}</td></tr>`
    ).join("") +
    `</table>`;
}

function printOrderConfirmationNl({ studioName, galleryTitle, recipientName, lines, shippingCents, totalCents, invoiceNumber }) {
  const subject = `Je bestelling van afdrukken is bevestigd — ${galleryTitle}`;
  const bodyHtml =
    eyebrow(studioName || "Je afdrukken") +
    heading("Bedankt voor je bestelling!") +
    paragraph(greetingNl(recipientName, `We hebben je betaling goed ontvangen. Je afdrukken van “<strong>${escapeHtml(galleryTitle)}</strong>” worden nu gemaakt in ons labo en daarna rechtstreeks bij jou thuis geleverd.`)) +
    printLinesHtmlNl(lines) +
    paragraph(`Verzending: ${formatEurosNl(shippingCents)}<br /><strong>Totaal betaald: ${formatEurosNl(totalCents)}</strong>`) +
    paragraph(`Zodra je bestelling verzonden is, krijg je een e-mail met de link om je pakje te volgen.${invoiceNumber ? ` Je factuur nr. ${escapeHtml(invoiceNumber)} zit als bijlage bij dit bericht.` : ""}`, { small: true });
  const text = [
    `Je bestelling van afdrukken voor “${galleryTitle}” is bevestigd.`,
    "",
    lines.map((l) => `- ${l.copies} × ${l.label} (foto nr. ${l.photoNumber}): ${formatEurosNl(l.lineCents)}`).join("\n"),
    `Verzending: ${formatEurosNl(shippingCents)}`,
    `Totaal betaald: ${formatEurosNl(totalCents)}`,
    "",
    "Zodra je bestelling verzonden is, krijg je een e-mail met de link om je pakje te volgen.",
  ].join("\n");
  return nlMail(subject, bodyHtml, text);
}

function deliveryReadyNl({ studioName, galleryTitle, clientName, count, galleryUrl, prints }) {
  const printsText = "Zin in een afdruk, een canvas of een kader? Bestel ze vanuit je galerij: ze worden afgedrukt op basis van je foto's in hoge resolutie en bij je thuis geleverd.";
  const subject = `Je foto's van “${galleryTitle}” zijn klaar`;
  const countText = `${count} foto${count > 1 ? "'s" : ""}`;
  const bodyHtml =
    eyebrow(studioName || "Je foto's") +
    heading("Je foto's zijn klaar") +
    paragraph(greetingNl(clientName, `Je definitieve foto's van “<strong>${escapeHtml(galleryTitle)}</strong>” staan voor je klaar: ${escapeHtml(countText)} in hoge resolutie, om één voor één of allemaal tegelijk te downloaden in HD.`)) +
    (galleryUrl ? emailButton(galleryUrl, "Mijn foto's downloaden") : "") +
    (prints ? paragraph(printsText) : "") +
    paragraph("Log in met het gewone wachtwoord van je galerij. Vergeet je foto's niet te bewaren voordat de galerij sluit.", { small: true });
  const text = [
    `Je definitieve foto's van “${galleryTitle}” zijn klaar: ${countText} in hoge resolutie.`,
    galleryUrl ? `\nMijn foto's downloaden: ${galleryUrl}` : "",
    prints ? `\n${printsText}` : "",
    "\nLog in met het gewone wachtwoord van je galerij.",
  ].join("\n");
  return nlMail(subject, bodyHtml, text);
}

function promoLineNl(promo) {
  return promo ? `${promo.percent}% korting op alle afdrukken tot ${formatDayNl(promo.endsAt)}` : "";
}

function printPromoNl({ studioName, galleryTitle, clientName, percent, endsAt, favoritesCount, galleryUrl }) {
  const until = formatDayNl(endsAt);
  const subject = `${percent}% korting op je afdrukken tot ${until}`;
  const favorites = favoritesCount > 0
    ? `Je ${favoritesCount} favoriet${favoritesCount > 1 ? "en wachten" : " wacht"} er al op: fotoafdruk, canvas, kader…`
    : "Fotoafdrukken, canvas, kaders: kies je mooiste foto's en laat ze bij je thuis leveren.";
  const bodyHtml =
    eyebrow(studioName || "Je foto's") +
    heading(`${percent}% korting op je afdrukken`) +
    paragraph(greetingNl(clientName, `Tot <strong>${escapeHtml(until)}</strong> krijg je ${percent}% korting op alle afdrukken uit je galerij “<strong>${escapeHtml(galleryTitle)}</strong>”.`)) +
    paragraph(escapeHtml(favorites)) +
    (galleryUrl ? emailButton(galleryUrl, "Mijn afdrukken kiezen") : "") +
    paragraph("Open een foto en kies “Afdrukken”: de korting wordt automatisch toegepast. Levering aan huis.", { small: true });
  const text = [
    `Tot ${until} krijg je ${percent}% korting op alle afdrukken uit je galerij “${galleryTitle}”.`,
    favorites,
    galleryUrl ? `\nMijn afdrukken kiezen: ${galleryUrl}` : "",
  ].join("\n");
  return nlMail(subject, bodyHtml, text);
}

function cartReminderNl({ studioName, galleryTitle, clientName, items, promo, galleryUrl }) {
  const count = items.reduce((n, i) => n + i.copies, 0);
  const subject = `Je winkelmandje wacht op je: ${count} afdruk${count > 1 ? "ken" : ""}`;
  const list = items.map((i) => `${i.copies} × ${i.label}`);
  const bodyHtml =
    eyebrow(studioName || "Je afdrukken") +
    heading("Je winkelmandje wacht op je") +
    paragraph(greetingNl(clientName, `Je hebt in je galerij “<strong>${escapeHtml(galleryTitle)}</strong>” een bestelling van afdrukken klaargezet, maar nog niet afgerond:`)) +
    `<ul style="margin:0 0 18px;padding-left:20px;color:#3a332e;font-size:15px;line-height:1.6;">${list.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>` +
    (promo ? paragraph(`<strong>${escapeHtml(promoLineNl(promo))}</strong>`) : "") +
    (galleryUrl ? emailButton(galleryUrl, "Mijn bestelling afronden") : "") +
    paragraph("Je winkelmandje is bewaard: open gewoon je galerij en kies “Mijn afdrukken”.", { small: true });
  const text = [
    `Je hebt in je galerij “${galleryTitle}” een bestelling van afdrukken klaargezet, maar nog niet afgerond:`,
    ...list.map((l) => `- ${l}`),
    promo ? `\n${promoLineNl(promo)}` : "",
    galleryUrl ? `\nMijn bestelling afronden: ${galleryUrl}` : "",
  ].join("\n");
  return nlMail(subject, bodyHtml, text);
}

function favoritesPrintNl({ studioName, galleryTitle, clientName, favoritesCount, promo, galleryUrl }) {
  const subject = "Je favorieten verdienen een mooie afdruk";
  const bodyHtml =
    eyebrow(studioName || "Je foto's") +
    heading("Waarom laat je ze niet afdrukken?") +
    paragraph(greetingNl(clientName, `Je hebt ${favoritesCount} favoriet${favoritesCount > 1 ? "en" : ""} gekozen in “<strong>${escapeHtml(galleryTitle)}</strong>”. Fotoafdruk, canvas, kader of plexiglas: je mooiste foto's verdienen meer dan een scherm.`)) +
    (promo ? paragraph(`<strong>${escapeHtml(promoLineNl(promo))}</strong>`) : "") +
    (galleryUrl ? emailButton(galleryUrl, "De afdrukken bekijken") : "") +
    paragraph("Gemaakt door ons partnerlabo en bij je thuis geleverd.", { small: true });
  const text = [
    `Je hebt ${favoritesCount} favoriet${favoritesCount > 1 ? "en" : ""} gekozen in “${galleryTitle}”. Fotoafdruk, canvas, kader: je mooiste foto's verdienen meer dan een scherm.`,
    promo ? promoLineNl(promo) : "",
    galleryUrl ? `\nDe afdrukken bekijken: ${galleryUrl}` : "",
  ].join("\n");
  return nlMail(subject, bodyHtml, text);
}

function printOrderShippedNl({ studioName, galleryTitle, recipientName, trackingUrl }) {
  const subject = `Je afdrukken zijn onderweg — ${galleryTitle}`;
  const bodyHtml =
    eyebrow(studioName || "Je afdrukken") +
    heading("Je afdrukken zijn onderweg") +
    paragraph(greetingNl(recipientName, `Je afdrukken van “<strong>${escapeHtml(galleryTitle)}</strong>” zijn net verzonden.`)) +
    (trackingUrl ? emailButton(trackingUrl, "Mijn pakje volgen") : paragraph("De vervoerder geeft geen link om deze zending te volgen.", { small: true }));
  return nlMail(subject, bodyHtml, `Je afdrukken van “${galleryTitle}” zijn net verzonden.${trackingUrl ? `\n\nVolg je pakje: ${trackingUrl}` : ""}`);
}

function galleryInviteNl({ studioName, galleryTitle, clientName, galleryUrl, password, note, expiresAt }) {
  const first = String(clientName || "").trim().split(/\s+/)[0] || "";
  const subject = `Je galerij “${galleryTitle}” staat online`;
  const until = expiresAt
    ? new Date(expiresAt * 1000).toLocaleDateString("nl-BE", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Brussels" })
    : "";
  const passwordBox = `<div style="margin:0 0 14px;padding:14px 16px;background:${CREAM};border-radius:10px;font-family:${SANS};font-size:15px;line-height:1.6;color:${CHARCOAL};">` +
    `<span style="display:block;font-size:13px;opacity:.75;">Je wachtwoord</span>` +
    `<strong style="font-family:ui-monospace,Menlo,Consolas,monospace;font-size:18px;letter-spacing:.04em;">${escapeHtml(password)}</strong></div>`;
  const bodyHtml =
    eyebrow(studioName || "Je fotograaf") +
    heading(first ? `${escapeHtml(first)}, je foto's staan online` : "Je foto's staan online") +
    (note ? `<div style="margin:0 0 14px;font-family:${SANS};font-size:15px;line-height:1.6;color:${CHARCOAL};white-space:pre-wrap;">${escapeHtml(note)}</div>` : "") +
    paragraph(`Je privégalerij “<strong>${escapeHtml(galleryTitle)}</strong>” is klaar. Open ze met de knop hieronder en dit wachtwoord:`) +
    passwordBox +
    emailButton(galleryUrl, "Mijn galerij openen") +
    (until ? paragraph(`De galerij blijft open tot ${escapeHtml(until)}.`, { small: true }) : "") +
    paragraph("Hou dit wachtwoord voor jezelf: je hebt het bij elk bezoek nodig. Een vraag? Antwoord gewoon op deze e-mail.", { small: true });
  const text = [
    `Je privégalerij “${galleryTitle}” is klaar.`,
    note ? `\n${note}\n` : "",
    `Link: ${galleryUrl}`,
    `Wachtwoord: ${password}`,
    until ? `\nOpen tot ${until}.` : "",
  ].join("\n");
  return nlMail(subject, bodyHtml, text);
}

function offlinePaymentInstructionsNl({ method, studioName, galleryTitle, extraCount, amountCents, options, cashAddress, photographerEmail, galleryUrl }) {
  const studio = studioName || "Je fotograaf";
  const amount = formatEurosNl(amountCents);
  const subject = `Je betaling voor “${galleryTitle}”: ${amount} ${method === "cash" ? "contant" : "via overschrijving"}`;
  const what = options && options.length
    ? `${dueParts(extraCount, options, "nl")}: ${amount}.`
    : `${extraCount} extra foto${extraCount > 1 ? "'s" : ""} bovenop je pakket: ${amount}.`;
  const how = method === "cash"
    ? `Je betaalt contant op dit adres: ${cashAddress}.`
    : `${studio} bezorgt je zo snel mogelijk het rekeningnummer.`;
  const after = "Zodra je betaling ontvangen is, zie je dat meteen in je galerij en krijg je je factuur per e-mail.";
  const contact = photographerEmail ? `Een vraag? Antwoord op deze e-mail of schrijf naar ${photographerEmail}.` : "";
  const bodyHtml =
    eyebrow(studio) +
    heading(escapeHtml(subject)) +
    paragraph(escapeHtml(what)) +
    paragraph(`<strong>${escapeHtml(how)}</strong>`) +
    paragraph(escapeHtml(after)) +
    (contact ? paragraph(escapeHtml(contact), { small: true }) : "") +
    (galleryUrl ? emailButton(galleryUrl, "Terug naar mijn galerij") : "");
  const text = [subject, "", what, how, after, contact, galleryUrl || ""].join("\n");
  return nlMail(subject, bodyHtml, text);
}

function unpaidReminderNl({ studioName, galleryTitle, clientName, extraCount, options, amountCents, canPayOnline, transfer, iban, accountHolder, cashAddress, awaitingMethod, galleryUrl }) {
  const studio = studioName || "Je fotograaf";
  const amount = formatEurosNl(amountCents);
  const subject = `Kleine herinnering: nog ${amount} te betalen voor “${galleryTitle}”`;
  const hello = clientName ? `Hallo ${clientName},` : "Hallo,";
  const intro = `Bedankt voor je selectie! Er staat nog één ding open: ${dueParts(extraCount, options, "nl")}, samen ${amount}.`;
  const already = awaitingMethod === "transfer"
    ? "Je liet ons weten dat je via overschrijving betaalt: is die al vertrokken, dan mag je deze e-mail gewoon vergeten."
    : awaitingMethod === "cash"
      ? "Je liet ons weten dat je contant betaalt: is dat al gebeurd, dan mag je deze e-mail gewoon vergeten."
      : "Heb je al betaald? Dan mag je deze e-mail gewoon vergeten.";
  const ways = [];
  if (canPayOnline) ways.push("Online, met je kaart, vanuit je galerij (knop “Extra foto's betalen”).");
  if (transfer) {
    ways.push(iban
      ? `Via overschrijving op rekening ${iban}${accountHolder ? ` (${accountHolder})` : ""}, met als mededeling “${galleryTitle}”.`
      : "Via overschrijving: antwoord op deze e-mail en we sturen je ons rekeningnummer.");
  }
  if (cashAddress) ways.push(`Contant, op dit adres: ${cashAddress}.`);
  const waysTitle = ways.length > 1 ? "Je kunt betalen:" : "Zo kun je betalen:";
  const contact = "Een vraag? Antwoord gewoon op deze e-mail.";
  const bodyHtml =
    eyebrow(studio) +
    heading(escapeHtml(subject)) +
    paragraph(escapeHtml(hello)) +
    paragraph(escapeHtml(intro)) +
    (ways.length ? paragraph(`<strong>${escapeHtml(waysTitle)}</strong><br>` + ways.map((w) => "• " + escapeHtml(w)).join("<br>")) : "") +
    paragraph(escapeHtml(already), { small: true }) +
    paragraph(escapeHtml(contact), { small: true }) +
    (galleryUrl ? emailButton(galleryUrl, "Mijn galerij openen") : "");
  const text = [subject, "", hello, "", intro, "", ...(ways.length ? [waysTitle, ...ways.map((w) => "- " + w), ""] : []), already, contact, galleryUrl || ""].join("\n");
  return nlMail(subject, bodyHtml, text, intro);
}

/* ---------- Espace photographe en anglais : e-mails au photographe ----------
   Aussi envoyés au photographe dont l'espace est en néerlandais (voir
   photographerMailLanguage dans i18n.js) : pas de version néerlandaise. */

const REASON_LABELS_EN = {
  "impr-ecran": "the Print Screen key",
  "capture-macos": "a macOS screenshot shortcut",
  "absence-breve": "a screenshot shortcut (Cmd or Windows + Shift), followed by a brief window switch",
};

function formatWhenEn(ts) {
  return new Date(ts * 1000).toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Brussels" });
}

function hello(studioName) {
  return `Hello${studioName ? " " + escapeHtml(studioName) : ""},`;
}

function captureAlertEn({ studioName, galleryTitle, clientName, photoLabel, reason, ts, adminUrl }) {
  const reasonLabel = REASON_LABELS_EN[reason] || "a screenshot";
  const subject = `Screenshot suspected on “${galleryTitle}”`;
  const photoLine = photoLabel
    ? `<strong>${escapeHtml(photoLabel)}</strong> was on screen at that moment.`
    : "No specific photo could be identified (screenshot from the overview).";
  const bodyHtml = [
    eyebrow("Screenshot alert"),
    heading(`Screenshot suspected on “${escapeHtml(galleryTitle)}”`),
    paragraph(hello(studioName)),
    paragraph(`A visitor to your gallery <strong>${escapeHtml(galleryTitle)}</strong>${clientName ? " (" + escapeHtml(clientName) + ")" : ""} triggered ${reasonLabel} on ${escapeHtml(formatWhenEn(ts))}.`),
    paragraph(photoLine),
    paragraph("This is never an absolute certainty — only a strong signal, recorded in this gallery's access log.", { small: true }),
    adminUrl ? emailButton(adminUrl, "Open my dashboard") : "",
  ].join("\n");
  const text = `A visitor to your gallery "${galleryTitle}"${clientName ? " (" + clientName + ")" : ""} triggered ${reasonLabel} on ${formatWhenEn(ts)}. ` +
    (photoLabel ? `Photo: ${photoLabel}.` : "Photo not identified (overview).") + (adminUrl ? ` Dashboard: ${adminUrl}` : "");
  return { subject, html: emailShell({ preheader: `Screenshot suspected on ${galleryTitle}`, bodyHtml, lang: "en" }), text };
}

function passwordResetEn({ studioName, resetUrl, ts }) {
  const subject = "Reset your Holypixx password";
  const bodyHtml = [
    eyebrow("Account security"),
    heading("Reset your password"),
    paragraph(hello(studioName)),
    paragraph(`A password reset was requested for your Holypixx account on ${escapeHtml(formatWhenEn(ts))}.`),
    emailButton(resetUrl, "Choose a new password"),
    `<div style="height:20px;"></div>`,
    paragraph("This link is valid for half an hour and works only once. If you didn't ask for this, just ignore this email: your current password stays the same.", { small: true }),
  ].join("\n");
  const text = `A password reset was requested for your Holypixx account on ${formatWhenEn(ts)}. Choose a new password: ${resetUrl} ` +
    "This link is valid for half an hour and works only once. If you didn't ask for this, just ignore this email.";
  return { subject, html: emailShell({ preheader: "Choose a new password for your Holypixx account", bodyHtml, lang: "en" }), text };
}

function emailChangeEn({ studioName, confirmUrl, ts }) {
  const subject = "Confirm your new Holypixx email address";
  const bodyHtml = [
    eyebrow("Account security"),
    heading("Confirm your new address"),
    paragraph(hello(studioName)),
    paragraph(`An email address change was requested for your Holypixx account on ${escapeHtml(formatWhenEn(ts))}. Once confirmed, this address becomes your sign-in email.`),
    emailButton(confirmUrl, "Confirm this address"),
    `<div style="height:20px;"></div>`,
    paragraph("This link is valid for half an hour and works only once. If you didn't ask for this, just ignore this email: nothing changes until the link is opened.", { small: true }),
  ].join("\n");
  const text = `An email address change was requested for your Holypixx account on ${formatWhenEn(ts)}. Confirm this address: ${confirmUrl} ` +
    "This link is valid for half an hour and works only once. If you didn't ask for this, just ignore this email.";
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang: "en" }), text };
}

function photographerReminderEn({ galleryTitle, clientName, daysLeft, selectedCount, adminUrl }) {
  const when = daysLeft <= 1 ? "tomorrow" : `in ${daysLeft} days`;
  const subject = `Selection still pending on “${galleryTitle}” (closes ${when})`;
  const who = clientName ? escapeHtml(clientName) : "Your client";
  const bodyHtml =
    eyebrow("Automatic reminder") +
    heading(`“${escapeHtml(galleryTitle)}” closes ${escapeHtml(when)}`) +
    paragraph(`${who} hasn't confirmed their selection yet (${selectedCount} favourite${selectedCount === 1 ? "" : "s"} so far). The automatic reminders have been sent; a word from you may make the difference.`) +
    (adminUrl ? emailButton(adminUrl, "Open the dashboard") : "") +
    paragraph("You can turn these reminders off in Settings.", { small: true });
  const text = `“${galleryTitle}” closes ${when} and ${clientName || "your client"} hasn't confirmed their selection yet (${selectedCount} favourite(s)).${adminUrl ? `\n\nDashboard: ${adminUrl}` : ""}`;
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang: "en" }), text };
}

function selectionValidatedEn({ galleryTitle, clientName, selectedCount, dueExtraCount, dueTotalCents, adminUrl }) {
  const subject = `Selection confirmed on “${galleryTitle}”`;
  const dueLine = dueExtraCount > 0
    ? `Extras due: ${dueExtraCount} photo${dueExtraCount > 1 ? "s" : ""} beyond the package, ${formatEurosEn(dueTotalCents)}.`
    : "No extras due.";
  const bodyHtml =
    eyebrow("Selection confirmed") +
    heading(`${escapeHtml(clientName || "Your client")} confirmed their selection`) +
    paragraph(`Gallery “<strong>${escapeHtml(galleryTitle)}</strong>”: <strong>${selectedCount} photo${selectedCount === 1 ? "" : "s"}</strong> chosen.`) +
    paragraph(escapeHtml(dueLine)) +
    (adminUrl ? emailButton(adminUrl, "See the selection") : "");
  const text = `${clientName || "Your client"} confirmed their selection on “${galleryTitle}”: ${selectedCount} photo(s). ${dueLine}${adminUrl ? `\n\nDashboard: ${adminUrl}` : ""}`;
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang: "en" }), text };
}

function printOrderPhotographerEn({ galleryTitle, recipientName, lines, totalCents, labStatus, labError, adminUrl }) {
  const failed = labStatus === "failed";
  const subject = failed ? `⚠️ Print order needs attention — ${galleryTitle}` : `New print order — ${galleryTitle}`;
  const bodyHtml =
    eyebrow(failed ? "Action needed" : "New order") +
    heading(`${escapeHtml(recipientName || "A client")} ordered prints`) +
    paragraph(`Gallery “<strong>${escapeHtml(galleryTitle)}</strong>”, ${formatEurosEn(totalCents)} paid online.`) +
    printLinesHtmlEn(lines) +
    paragraph(failed
      ? `<strong>The lab rejected the order:</strong> ${escapeHtml(labError || "unknown reason")}. Fix the format in question in the Shop tab, then resubmit the order from the gallery page.`
      : "The order was sent to the lab automatically. Nothing to do on your side: your client will get tracking when it ships.") +
    (adminUrl ? emailButton(adminUrl, "Open the dashboard") : "");
  const text = `${recipientName || "A client"} ordered prints on “${galleryTitle}” (${formatEurosEn(totalCents)}).\n\n` +
    lines.map((l) => `- ${l.copies} × ${l.label} (photo no. ${l.photoNumber}): ${formatEurosEn(l.lineCents)}`).join("\n") + "\n\n" +
    (failed ? `The lab rejected the order: ${labError || "unknown reason"}. Resubmit it from the gallery page.` : "Order sent to the lab automatically.");
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang: "en" }), text };
}

function storagePurgeEn({ studioName, galleryTitle, deliveryCount, originalCount, sizeLabel, purgeAt, adminUrl }) {
  const day = formatDayEn(purgeAt);
  const subject = `HD files of “${galleryTitle}” will be deleted on ${day}`;
  const what = [
    deliveryCount ? `${deliveryCount} high-resolution delivered photo${deliveryCount > 1 ? "s" : ""} (${sizeLabel})` : "",
    originalCount ? `${originalCount} print file${originalCount > 1 ? "s" : ""}` : "",
  ].filter(Boolean).join(" and ");
  const bodyHtml =
    eyebrow(studioName || "Your storage") +
    heading("Some files are about to be deleted") +
    paragraph(`The gallery “<strong>${escapeHtml(galleryTitle)}</strong>” has expired. To free up your storage, ${escapeHtml(what)} will be deleted on <strong>${escapeHtml(day)}</strong>.`) +
    paragraph("The gallery's photos themselves stay online. To keep these files, simply extend the gallery: the deletion date moves back accordingly.") +
    (adminUrl ? emailButton(adminUrl, "Open the gallery") : "") +
    paragraph("Have the originals on your computer? Nothing to do: you can always upload them again.", { small: true });
  const text = [
    `The gallery “${galleryTitle}” has expired: ${what} will be deleted on ${day}.`,
    "The gallery's photos stay online. Extend the gallery to keep these files.",
    adminUrl ? `\nOpen the gallery: ${adminUrl}` : "",
  ].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang: "en" }), text };
}

function daysLabel(daysLeft) {
  if (daysLeft <= 1) return "demain";
  return `dans ${daysLeft} jours`;
}

// Relance au client : sa galerie expire bientôt et il n'a pas encore validé
// sa sélection. Fonction pure, testée sans réseau.
export function buildClientReminderEmail({ studioName, galleryTitle, clientName, daysLeft, selectedCount, galleryUrl, lang }) {
  if (lang === "nl") return clientReminderNl({ studioName, galleryTitle, clientName, daysLeft, selectedCount, galleryUrl });
  if (lang === "en") return clientReminderEn({ studioName, galleryTitle, clientName, daysLeft, selectedCount, galleryUrl });
  const when = daysLabel(daysLeft);
  const subject = `Votre galerie « ${galleryTitle} » se ferme ${when}`;
  const selectionLine = selectedCount > 0
    ? `Vous avez déjà ${selectedCount} coup${selectedCount > 1 ? "s" : ""} de cœur — il ne reste qu'à confirmer votre choix avec le bouton « Valider ma sélection » en haut de la galerie.`
    : "Vous n'avez pas encore choisi de photos : prenez un moment pour les parcourir et cocher vos coups de cœur, puis confirmez avec le bouton « Valider ma sélection ».";
  const bodyHtml =
    eyebrow(studioName || "Votre galerie") +
    heading(`Votre galerie se ferme ${escapeHtml(when)}`) +
    paragraph(`${clientName ? escapeHtml(clientName) + ", v" : "V"}os photos de « <strong>${escapeHtml(galleryTitle)}</strong> » restent visibles ${escapeHtml(when)}.`) +
    paragraph(escapeHtml(selectionLine)) +
    (galleryUrl ? emailButton(galleryUrl, "Revoir ma galerie") : "") +
    paragraph("Vous recevez ce message parce qu'une sélection est attendue sur cette galerie. Une fois validée, plus aucune relance ne vous sera envoyée.", { small: true });
  const text = [
    `Votre galerie « ${galleryTitle} » se ferme ${when}.`,
    "",
    selectionLine,
    galleryUrl ? `\nRevoir ma galerie : ${galleryUrl}` : "",
  ].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml }), text };
}

// Relance au photographe : la galerie expire dans deux jours et le client
// n'a toujours pas validé — de quoi le contacter directement.
export function buildPhotographerReminderEmail({ galleryTitle, clientName, daysLeft, selectedCount, adminUrl, lang }) {
  if (photographerMailLanguage(lang) === "en") return photographerReminderEn({ galleryTitle, clientName, daysLeft, selectedCount, adminUrl });
  const when = daysLabel(daysLeft);
  const subject = `Sélection toujours en attente sur « ${galleryTitle} » (expire ${when})`;
  const bodyHtml =
    eyebrow("Relance automatique") +
    heading(`« ${escapeHtml(galleryTitle)} » expire ${escapeHtml(when)}`) +
    paragraph(`${clientName ? escapeHtml(clientName) : "Votre client"} n'a pas encore validé sa sélection (${selectedCount} coup${selectedCount > 1 ? "s" : ""} de cœur pour l'instant). Les relances automatiques lui ont été envoyées ; un mot de votre part fera peut-être la différence.`) +
    (adminUrl ? emailButton(adminUrl, "Ouvrir le tableau de bord") : "") +
    paragraph("Vous pouvez désactiver ces relances dans Paramètres.", { small: true });
  const text = `« ${galleryTitle} » expire ${when} et ${clientName || "votre client"} n'a pas encore validé sa sélection (${selectedCount} coup(s) de cœur).${adminUrl ? `\n\nTableau de bord : ${adminUrl}` : ""}`;
  return { subject, html: emailShell({ preheader: subject, bodyHtml }), text };
}

// Le client vient de cliquer « Valider ma sélection » : le photographe est
// prévenu tout de suite, avec le compte des photos et le supplément dû.
export function buildSelectionValidatedEmail({ galleryTitle, clientName, selectedCount, dueExtraCount, dueTotalCents, adminUrl, lang }) {
  if (photographerMailLanguage(lang) === "en") return selectionValidatedEn({ galleryTitle, clientName, selectedCount, dueExtraCount, dueTotalCents, adminUrl });
  const subject = `Sélection validée sur « ${galleryTitle} »`;
  const dueLine = dueExtraCount > 0
    ? `Supplément à régler : ${dueExtraCount} photo${dueExtraCount > 1 ? "s" : ""} au-delà du forfait, soit ${formatEuros(dueTotalCents)}.`
    : "Aucun supplément à régler.";
  const bodyHtml =
    eyebrow("Sélection validée") +
    heading(`${escapeHtml(clientName || "Votre client")} a validé sa sélection`) +
    paragraph(`Galerie « <strong>${escapeHtml(galleryTitle)}</strong> » : <strong>${selectedCount} photo${selectedCount > 1 ? "s" : ""}</strong> choisie${selectedCount > 1 ? "s" : ""}.`) +
    paragraph(escapeHtml(dueLine)) +
    (adminUrl ? emailButton(adminUrl, "Voir la sélection") : "");
  const text = `${clientName || "Votre client"} a validé sa sélection sur « ${galleryTitle} » : ${selectedCount} photo(s). ${dueLine}${adminUrl ? `\n\nTableau de bord : ${adminUrl}` : ""}`;
  return { subject, html: emailShell({ preheader: subject, bodyHtml }), text };
}

// Lignes d'une commande de tirages, en HTML et en texte, pour les e-mails.
function printLinesHtml(lines) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin:6px 0 16px;font-family:${SANS};font-size:14px;color:${CHARCOAL};">` +
    lines.map((l) =>
      `<tr><td style="padding:4px 0;">${l.copies} × ${escapeHtml(l.label)} <span style="color:${MUTED};">— photo n° ${l.photoNumber}</span></td>` +
      `<td style="padding:4px 0;text-align:right;white-space:nowrap;">${formatEuros(l.lineCents)}</td></tr>`
    ).join("") +
    `</table>`;
}

function printLinesText(lines) {
  return lines.map((l) => `- ${l.copies} × ${l.label} (photo n° ${l.photoNumber}) : ${formatEuros(l.lineCents)}`).join("\n");
}

// Confirmation au client après paiement d'une commande de tirages (la
// facture est jointe par l'appelant).
export function buildPrintOrderConfirmationEmail({ studioName, galleryTitle, recipientName, lines, shippingCents, totalCents, invoiceNumber, lang }) {
  if (lang === "nl") return printOrderConfirmationNl({ studioName, galleryTitle, recipientName, lines, shippingCents, totalCents, invoiceNumber });
  if (lang === "en") return printOrderConfirmationEn({ studioName, galleryTitle, recipientName, lines, shippingCents, totalCents, invoiceNumber });
  const subject = `Votre commande de tirages est confirmée — ${galleryTitle}`;
  const bodyHtml =
    eyebrow(studioName || "Commande de tirages") +
    heading("Merci pour votre commande !") +
    paragraph(`${recipientName ? escapeHtml(recipientName) + ", v" : "V"}otre paiement est bien reçu. Vos tirages de « <strong>${escapeHtml(galleryTitle)}</strong> » partent en fabrication chez notre laboratoire, puis directement chez vous.`) +
    printLinesHtml(lines) +
    paragraph(`Frais de port : ${formatEuros(shippingCents)}<br /><strong>Total réglé : ${formatEuros(totalCents)}</strong>`) +
    paragraph(`Vous recevrez un e-mail avec le lien de suivi dès l'expédition.${invoiceNumber ? ` Votre facture n° ${escapeHtml(invoiceNumber)} est jointe à ce message.` : ""}`, { small: true });
  const text = [
    `Votre commande de tirages pour « ${galleryTitle} » est confirmée.`,
    "",
    printLinesText(lines),
    `Frais de port : ${formatEuros(shippingCents)}`,
    `Total réglé : ${formatEuros(totalCents)}`,
    "",
    "Vous recevrez un e-mail avec le lien de suivi dès l'expédition.",
  ].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml }), text };
}

// Montants et dates des e-mails aux familles, dans leur langue.
function moneyIn(cents, lang) {
  return pick(lang, formatEuros(cents), formatEurosEn(cents), formatEurosNl(cents));
}
function dayIn(ts, lang) {
  return pick(lang, formatDay(ts), formatDayEn(ts), formatDayNl(ts));
}

// Aux parents : commande de photos scolaires payée. Livraison groupée à
// l'établissement (distribuée aux enfants) ou à domicile. `lang` : la langue
// choisie par la famille dans son espace (fr, en ou nl).
export function buildSchoolOrderConfirmationEmail({ studioName, schoolName, delivery, lines, shippingCents, totalCents, familyUrl, hasDigital, lang }) {
  const l = languageOf(lang);
  const money = (cents) => moneyIn(cents, l);
  const subject = pick(l, `Votre commande de photos est confirmée — ${schoolName}`, `Your photo order is confirmed — ${schoolName}`, `Je fotobestelling is bevestigd — ${schoolName}`);
  const rows = lines.map((r) => ({ copies: r.quantity, label: `${r.name} — ${r.childName}`, lineCents: r.priceCents * r.quantity }));
  const tableHtml = `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin:6px 0 16px;font-family:${SANS};font-size:14px;color:${CHARCOAL};">` +
    rows.map((r) => `<tr><td style="padding:4px 0;">${r.copies} × ${escapeHtml(r.label)}</td><td style="padding:4px 0;text-align:right;white-space:nowrap;">${money(r.lineCents)}</td></tr>`).join("") +
    `</table>`;
  const where = delivery === "home"
    ? pick(l,
      "Vos photos sont imprimées puis envoyées à l'adresse indiquée lors du paiement.",
      "Your photos will be printed, then sent to the address you gave at checkout.",
      "Je foto's worden afgedrukt en daarna verstuurd naar het adres dat je bij de betaling hebt opgegeven.")
    : pick(l,
      `Vos photos sont imprimées avec celles de toute l'école puis remises à vos enfants par « ${escapeHtml(schoolName)} ».`,
      `Your photos will be printed with the rest of the school's, then handed to your children by “${escapeHtml(schoolName)}”.`,
      `Je foto's worden samen met die van de hele school afgedrukt en daarna via “${escapeHtml(schoolName)}” aan je kinderen gegeven.`);
  const shippingLabel = pick(l, "Livraison à domicile : ", "Home delivery: ", "Levering aan huis: ");
  const totalLabel = pick(l, "Total réglé : ", "Total paid: ", "Totaal betaald: ");
  const bodyHtml =
    eyebrow(studioName || pick(l, "Photos scolaires", "School photos", "Schoolfoto's")) +
    heading(pick(l, "Merci pour votre commande !", "Thank you for your order!", "Bedankt voor je bestelling!")) +
    paragraph(`${pick(l, "Votre paiement est bien reçu.", "We've received your payment.", "We hebben je betaling goed ontvangen.")} ${where}`) +
    tableHtml +
    paragraph(`${shippingCents ? `${shippingLabel}${money(shippingCents)}<br />` : ""}<strong>${totalLabel}${money(totalCents)}</strong>`) +
    (hasDigital
      ? paragraph(pick(l,
        "Vos fichiers numériques sont déjà à télécharger dans votre espace famille.",
        "Your digital files are ready to download in your family area.",
        "Je digitale bestanden staan al klaar om te downloaden in je gezinsruimte.")) +
        emailButton(familyUrl, pick(l, "Ouvrir mon espace famille", "Open my family area", "Mijn gezinsruimte openen"))
      : "");
  const text = [
    pick(l, `Votre commande de photos (${schoolName}) est confirmée.`, `Your photo order (${schoolName}) is confirmed.`, `Je fotobestelling (${schoolName}) is bevestigd.`),
    "",
    ...rows.map((r) => `- ${r.copies} × ${r.label}${pick(l, " : ", ": ", ": ")}${money(r.lineCents)}`),
    ...(shippingCents ? [`${shippingLabel}${money(shippingCents)}`] : []),
    `${totalLabel}${money(totalCents)}`,
    "",
    delivery === "home"
      ? pick(l, "Vos photos seront envoyées à l'adresse indiquée lors du paiement.", "Your photos will be sent to the address you gave at checkout.", "Je foto's worden verstuurd naar het adres dat je bij de betaling hebt opgegeven.")
      : pick(l, "Vos photos seront remises à vos enfants par l'établissement.", "Your photos will be handed to your children by the school.", "Je foto's worden via de school aan je kinderen gegeven."),
    ...(hasDigital ? [`${pick(l, "Vos fichiers numériques : ", "Your digital files: ", "Je digitale bestanden: ")}${familyUrl}`] : []),
  ].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang: l }), text };
}

// Rappel de commande à une famille (module scolaire) : 7 et 2 jours avant
// la date de commande groupée (« j7 », « j2 »), 2 jours avant la fin de la
// commande à domicile (« late2 »). Toujours avec le lien pour ne plus en
// recevoir. Dans la langue choisie par la famille (`lang` : fr, en ou nl).
function childrenLabel(names, count, lang) {
  if (names.length === 1 && count === 1) return names[0];
  if (names.length && names.length === count) return names.slice(0, -1).join(", ") + pick(lang, " et ", " and ", " en ") + names[names.length - 1];
  return count > 1 ? pick(lang, "vos enfants", "your children", "je kinderen") : pick(lang, "votre enfant", "your child", "je kind");
}

export function buildSchoolReminderEmail({ kind, studioName, schoolName, childNames = [], childrenCount = 1, deadline, familyUrl, stopUrl, lang }) {
  const l = languageOf(lang);
  const who = childrenLabel(childNames, childrenCount, l);
  const day = dayIn(deadline, l);
  const subject = kind === "late2"
    ? pick(l, `Encore deux jours pour commander les photos de ${who}`, `Two more days to order the photos of ${who}`, `Nog twee dagen om de foto's van ${who} te bestellen`)
    : kind === "j2"
      ? pick(l, `Dernier rappel : commande des photos de ${who} jusqu'au ${day}`, `Last reminder: order the photos of ${who} by ${day}`, `Laatste herinnering: de foto's van ${who} bestellen kan tot ${day}`)
      : pick(l, `Les photos de ${who} vous attendent — commande jusqu'au ${day}`, `The photos of ${who} are waiting for you — order by ${day}`, `De foto's van ${who} wachten op je — bestellen kan tot ${day}`);
  const w = escapeHtml(who);
  const s = escapeHtml(schoolName);
  const d = escapeHtml(day);
  const lead = kind === "late2"
    ? pick(l,
      `La commande groupée de « <strong>${s}</strong> » est terminée, mais vous pouvez encore commander les photos de ${w} jusqu'au <strong>${d}</strong>, avec livraison à domicile.`,
      `The group order for “<strong>${s}</strong>” has ended, but you can still order the photos of ${w} until <strong>${d}</strong>, with home delivery.`,
      `De groepsbestelling van “<strong>${s}</strong>” is afgelopen, maar je kunt de foto's van ${w} nog bestellen tot <strong>${d}</strong>, met levering aan huis.`)
    : pick(l,
      `Les photos de ${w} (« <strong>${s}</strong> ») sont dans votre espace famille. Commandez avant le <strong>${d}</strong> : elles seront livrées à l'établissement, sans frais de port.`,
      `The photos of ${w} (“<strong>${s}</strong>”) are in your family area. Order by <strong>${d}</strong>: they'll be delivered to the school, with no shipping costs.`,
      `De foto's van ${w} (“<strong>${s}</strong>”) staan in je gezinsruimte. Bestel uiterlijk op <strong>${d}</strong>: ze worden dan zonder verzendkosten op school geleverd.`);
  const studio = studioName ? escapeHtml(studioName) : "";
  const bodyHtml =
    eyebrow(studioName || pick(l, "Photos scolaires", "School photos", "Schoolfoto's")) +
    heading(kind === "j2"
      ? pick(l, "C'est bientôt la fin de la commande", "Ordering closes soon", "De bestelling sluit binnenkort")
      : kind === "late2"
        ? pick(l, "Dernière chance", "Last chance", "Laatste kans")
        : pick(l, "Vos photos vous attendent", "Your photos are waiting for you", "Je foto's wachten op je")) +
    paragraph(lead) +
    emailButton(familyUrl, pick(l, "Voir les photos et commander", "See the photos and order", "Foto's bekijken en bestellen")) +
    `<div style="height:20px;"></div>` +
    paragraph(pick(l,
      `Une question ? Répondez simplement à cet e-mail${studio ? ` : il arrive chez ${studio}` : ""}.`,
      `A question? Simply reply to this email${studio ? `: it goes straight to ${studio}` : ""}.`,
      `Een vraag? Antwoord gewoon op deze e-mail${studio ? `: je bericht komt rechtstreeks bij ${studio} terecht` : ""}.`), { small: true }) +
    paragraph(pick(l,
      "Vous recevez ce rappel parce que vous avez ouvert un espace famille.",
      "You're receiving this reminder because you opened a family area.",
      "Je krijgt deze herinnering omdat je een gezinsruimte hebt geopend.") +
      ` <a href="${escapeHtml(stopUrl)}" style="color:${MUTED};">${pick(l, "Ne plus recevoir de rappels", "Stop receiving reminders", "Geen herinneringen meer ontvangen")}</a>.`, { small: true });
  const text = [
    kind === "late2"
      ? pick(l,
        `La commande groupée (${schoolName}) est terminée, mais vous pouvez encore commander les photos de ${who} jusqu'au ${day}, avec livraison à domicile.`,
        `The group order (${schoolName}) has ended, but you can still order the photos of ${who} until ${day}, with home delivery.`,
        `De groepsbestelling (${schoolName}) is afgelopen, maar je kunt de foto's van ${who} nog bestellen tot ${day}, met levering aan huis.`)
      : pick(l,
        `Les photos de ${who} (${schoolName}) sont dans votre espace famille. Commandez avant le ${day} : livraison à l'établissement, sans frais de port.`,
        `The photos of ${who} (${schoolName}) are in your family area. Order by ${day}: delivery to the school, with no shipping costs.`,
        `De foto's van ${who} (${schoolName}) staan in je gezinsruimte. Bestel uiterlijk op ${day}: levering op school, zonder verzendkosten.`),
    "",
    pick(l, `Voir les photos et commander : ${familyUrl}`, `See the photos and order: ${familyUrl}`, `Foto's bekijken en bestellen: ${familyUrl}`),
    "",
    pick(l, "Une question ? Répondez simplement à cet e-mail.", "A question? Simply reply to this email.", "Een vraag? Antwoord gewoon op deze e-mail."),
    pick(l, `Ne plus recevoir de rappels : ${stopUrl}`, `Stop receiving reminders: ${stopUrl}`, `Geen herinneringen meer ontvangen: ${stopUrl}`),
  ].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang: l }), text };
}

// Au photographe : nouvelle commande payée, et ce qu'il en est côté labo.
export function buildPrintOrderPhotographerEmail({ galleryTitle, recipientName, lines, totalCents, labStatus, labError, adminUrl, lang }) {
  if (photographerMailLanguage(lang) === "en") return printOrderPhotographerEn({ galleryTitle, recipientName, lines, totalCents, labStatus, labError, adminUrl });
  const failed = labStatus === "failed";
  const subject = failed
    ? `⚠️ Commande de tirages à relancer — ${galleryTitle}`
    : `Nouvelle commande de tirages — ${galleryTitle}`;
  const bodyHtml =
    eyebrow(failed ? "Action requise" : "Nouvelle commande") +
    heading(`${escapeHtml(recipientName || "Un client")} a commandé des tirages`) +
    paragraph(`Galerie « <strong>${escapeHtml(galleryTitle)}</strong> », ${formatEuros(totalCents)} réglés en ligne.`) +
    printLinesHtml(lines) +
    paragraph(failed
      ? `<strong>Le laboratoire a refusé la commande :</strong> ${escapeHtml(labError || "raison inconnue")}. Corrigez le format en cause dans Paramètres → Boutique, puis relancez la commande depuis la fiche de la galerie.`
      : "La commande a été transmise automatiquement au laboratoire. Rien à faire de votre côté : le client recevra le suivi à l'expédition.") +
    (adminUrl ? emailButton(adminUrl, "Ouvrir le tableau de bord") : "");
  const text = `${recipientName || "Un client"} a commandé des tirages sur « ${galleryTitle} » (${formatEuros(totalCents)}).\n\n${printLinesText(lines)}\n\n` +
    (failed ? `Le laboratoire a refusé la commande : ${labError || "raison inconnue"}. Relancez-la depuis la fiche de la galerie.` : "Commande transmise automatiquement au laboratoire.");
  return { subject, html: emailShell({ preheader: subject, bodyHtml }), text };
}

// Au client : ses tirages sont expédiés.
// Galerie en ligne : le lien et le mot de passe, envoyés par le photographe
// depuis Holypixx (admin.js, sendGalleryInvite) plutôt que recopiés à la main.
export function buildGalleryInviteEmail({ studioName, galleryTitle, clientName, galleryUrl, password, note, expiresAt, lang }) {
  if (lang === "nl") return galleryInviteNl({ studioName, galleryTitle, clientName, galleryUrl, password, note, expiresAt });
  const en = lang === "en";
  const first = String(clientName || "").trim().split(/\s+/)[0] || "";
  const subject = en ? `Your gallery “${galleryTitle}” is online` : `Votre galerie « ${galleryTitle} » est en ligne`;
  const until = expiresAt
    ? new Date(expiresAt * 1000).toLocaleDateString(en ? "en-GB" : "fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Brussels" })
    : "";
  const passwordBox = `<div style="margin:0 0 14px;padding:14px 16px;background:${CREAM};border-radius:10px;font-family:${SANS};font-size:15px;line-height:1.6;color:${CHARCOAL};">` +
    `<span style="display:block;font-size:13px;opacity:.75;">${en ? "Your password" : "Votre mot de passe"}</span>` +
    `<strong style="font-family:ui-monospace,Menlo,Consolas,monospace;font-size:18px;letter-spacing:.04em;">${escapeHtml(password)}</strong></div>`;
  const bodyHtml =
    eyebrow(studioName || (en ? "Your photographer" : "Votre photographe")) +
    heading(en ? (first ? `${escapeHtml(first)}, your photos are online` : "Your photos are online") : (first ? `${escapeHtml(first)}, vos photos sont en ligne` : "Vos photos sont en ligne")) +
    (note ? `<div style="margin:0 0 14px;font-family:${SANS};font-size:15px;line-height:1.6;color:${CHARCOAL};white-space:pre-wrap;">${escapeHtml(note)}</div>` : "") +
    paragraph(en
      ? `Your private gallery “<strong>${escapeHtml(galleryTitle)}</strong>” is ready. Open it with the button below and this password:`
      : `Votre galerie privée « <strong>${escapeHtml(galleryTitle)}</strong> » est prête. Ouvrez-la avec le bouton ci-dessous et ce mot de passe :`) +
    passwordBox +
    emailButton(galleryUrl, en ? "Open my gallery" : "Ouvrir ma galerie") +
    (until ? paragraph(en ? `The gallery is open until ${escapeHtml(until)}.` : `La galerie est ouverte jusqu'au ${escapeHtml(until)}.`, { small: true }) : "") +
    paragraph(en ? "Keep this password to yourself: it is asked at each visit. A question? Just reply to this email." : "Gardez ce mot de passe pour vous : il vous sera demandé à chaque visite. Une question ? Répondez simplement à cet e-mail.", { small: true });
  const text = [
    en ? `Your private gallery “${galleryTitle}” is ready.` : `Votre galerie privée « ${galleryTitle} » est prête.`,
    note ? `\n${note}\n` : "",
    `${en ? "Link: " : "Lien : "}${galleryUrl}`,
    `${en ? "Password: " : "Mot de passe : "}${password}`,
    until ? (en ? `\nOpen until ${until}.` : `\nOuverte jusqu'au ${until}.`) : "",
  ].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang: en ? "en" : undefined }), text };
}

// Galerie prolongée par le photographe : le client a plus de temps pour
// choisir. `expiresAt` null : galerie ouverte sans limite de date.
export function buildGalleryExtendedEmail({ studioName, galleryTitle, clientName, galleryUrl, expiresAt, note, lang }) {
  lang = lang === "en" || lang === "nl" ? lang : "fr";
  const first = String(clientName || "").trim().split(/\s+/)[0] || "";
  const until = expiresAt
    ? new Date(expiresAt * 1000).toLocaleDateString(pick(lang, "fr-BE", "en-GB", "nl-BE"), { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Brussels" })
    : "";
  const title = escapeHtml(galleryTitle);
  const subject = pick(lang, `Votre galerie « ${galleryTitle} » est prolongée`, `Your gallery “${galleryTitle}” has been extended`, `Je galerij ‘${galleryTitle}’ is verlengd`);
  const lede = until
    ? pick(lang, `Bonne nouvelle : votre galerie « <strong>${title}</strong> » reste ouverte jusqu'au <strong>${escapeHtml(until)}</strong>. Prenez le temps de choisir vos photos.`,
      `Good news: your gallery “<strong>${title}</strong>” stays open until <strong>${escapeHtml(until)}</strong>. Take your time to choose your photos.`,
      `Goed nieuws: je galerij ‘<strong>${title}</strong>’ blijft open tot <strong>${escapeHtml(until)}</strong>. Neem rustig de tijd om je foto's te kiezen.`)
    : pick(lang, `Bonne nouvelle : votre galerie « <strong>${title}</strong> » reste ouverte, sans date limite. Prenez le temps de choisir vos photos.`,
      `Good news: your gallery “<strong>${title}</strong>” stays open, with no end date. Take your time to choose your photos.`,
      `Goed nieuws: je galerij ‘<strong>${title}</strong>’ blijft open, zonder einddatum. Neem rustig de tijd om je foto's te kiezen.`);
  const bodyHtml =
    eyebrow(studioName || pick(lang, "Votre photographe", "Your photographer", "Je fotograaf")) +
    heading(first
      ? pick(lang, `${escapeHtml(first)}, votre galerie est prolongée`, `${escapeHtml(first)}, your gallery has been extended`, `${escapeHtml(first)}, je galerij is verlengd`)
      : pick(lang, "Votre galerie est prolongée", "Your gallery has been extended", "Je galerij is verlengd")) +
    (note ? `<div style="margin:0 0 14px;font-family:${SANS};font-size:15px;line-height:1.6;color:${CHARCOAL};white-space:pre-wrap;">${escapeHtml(note)}</div>` : "") +
    paragraph(lede) +
    emailButton(galleryUrl, pick(lang, "Ouvrir ma galerie", "Open my gallery", "Mijn galerij openen")) +
    paragraph(pick(lang, "Le mot de passe ne change pas. Une question ? Répondez simplement à cet e-mail.",
      "Your password stays the same. Any questions? Just reply to this email.",
      "Je wachtwoord blijft hetzelfde. Een vraag? Antwoord gewoon op deze e-mail."), { small: true });
  const text = [
    lede.replace(/<[^>]+>/g, ""),
    note ? `\n${note}\n` : "",
    `${pick(lang, "Lien :", "Link:", "Link:")} ${galleryUrl}`,
  ].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang }), text };
}

export function buildDeliveryReadyEmail({ studioName, galleryTitle, clientName, count, galleryUrl, lang, prints = false }) {
  if (lang === "nl") return deliveryReadyNl({ studioName, galleryTitle, clientName, count, galleryUrl, prints });
  if (lang === "en") return deliveryReadyEn({ studioName, galleryTitle, clientName, count, galleryUrl, prints });
  const printsText = "Envie d'un tirage, d'une toile ou d'un cadre ? Commandez-les depuis votre galerie : ils sont imprimés à partir de vos photos haute définition et livrés chez vous.";
  const subject = `Vos photos « ${galleryTitle} » sont prêtes`;
  const countText = `${count} photo${count > 1 ? "s" : ""}`;
  const bodyHtml =
    eyebrow(studioName || "Vos photos") +
    heading("Vos photos sont prêtes") +
    paragraph(`${clientName ? escapeHtml(clientName) + ", v" : "V"}os photos définitives de « <strong>${escapeHtml(galleryTitle)}</strong> » vous attendent : ${escapeHtml(countText)} en haute définition, à télécharger une par une ou toutes d'un coup.`) +
    (galleryUrl ? emailButton(galleryUrl, "Télécharger mes photos") : "") +
    (prints ? paragraph(printsText) : "") +
    paragraph("Connectez-vous avec le mot de passe habituel de votre galerie. Pensez à enregistrer vos photos avant la fermeture de la galerie.", { small: true });
  const text = [
    `Vos photos définitives de « ${galleryTitle} » sont prêtes : ${countText} en haute définition.`,
    galleryUrl ? `\nTélécharger mes photos : ${galleryUrl}` : "",
    prints ? `\n${printsText}` : "",
    "\nConnectez-vous avec le mot de passe habituel de votre galerie.",
  ].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml }), text };
}

function formatDay(ts) {
  return new Date(ts * 1000).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Brussels" });
}

function promoLine(promo) {
  return promo ? `−${promo.percent} % sur tous les tirages jusqu'au ${formatDay(promo.endsAt)}` : "";
}

export function buildPrintPromoEmail({ studioName, galleryTitle, clientName, percent, endsAt, favoritesCount, galleryUrl, lang }) {
  if (lang === "nl") return printPromoNl({ studioName, galleryTitle, clientName, percent, endsAt, favoritesCount, galleryUrl });
  if (lang === "en") return printPromoEn({ studioName, galleryTitle, clientName, percent, endsAt, favoritesCount, galleryUrl });
  const until = formatDay(endsAt);
  const subject = `−${percent} % sur vos tirages jusqu'au ${until}`;
  const favorites = favoritesCount > 0
    ? `Vos ${favoritesCount} coup${favoritesCount > 1 ? "s" : ""} de cœur n'attendent que ça : tirage photo, toile, cadre…`
    : "Tirages photo, toiles, cadres : choisissez vos préférées et recevez-les chez vous.";
  const bodyHtml =
    eyebrow(studioName || "Vos photos") +
    heading(`−${percent} % sur vos tirages`) +
    paragraph(`${clientName ? escapeHtml(clientName) + ", j" : "J"}usqu'au <strong>${escapeHtml(until)}</strong>, tous les tirages de votre galerie « <strong>${escapeHtml(galleryTitle)}</strong> » sont à −${percent} %.`) +
    paragraph(escapeHtml(favorites)) +
    (galleryUrl ? emailButton(galleryUrl, "Choisir mes tirages") : "") +
    paragraph("Ouvrez une photo, puis « Tirages » : la remise est appliquée automatiquement. Livraison à domicile.", { small: true });
  const text = [
    `Jusqu'au ${until}, tous les tirages de votre galerie « ${galleryTitle} » sont à −${percent} %.`,
    favorites,
    galleryUrl ? `\nChoisir mes tirages : ${galleryUrl}` : "",
  ].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml }), text };
}

export function buildCartReminderEmail({ studioName, galleryTitle, clientName, items, promo, galleryUrl, lang }) {
  if (lang === "nl") return cartReminderNl({ studioName, galleryTitle, clientName, items, promo, galleryUrl });
  if (lang === "en") return cartReminderEn({ studioName, galleryTitle, clientName, items, promo, galleryUrl });
  const count = items.reduce((n, i) => n + i.copies, 0);
  const subject = `Votre panier vous attend : ${count} tirage${count > 1 ? "s" : ""}`;
  const list = items.map((i) => `${i.copies} × ${i.label}`);
  const bodyHtml =
    eyebrow(studioName || "Vos tirages") +
    heading("Votre panier vous attend") +
    paragraph(`${clientName ? escapeHtml(clientName) + ", v" : "V"}ous avez préparé une commande de tirages dans votre galerie « <strong>${escapeHtml(galleryTitle)}</strong> » sans la finaliser :`) +
    `<ul style="margin:0 0 18px;padding-left:20px;color:#3a332e;font-size:15px;line-height:1.6;">${list.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>` +
    (promo ? paragraph(`<strong>${escapeHtml(promoLine(promo))}</strong>`) : "") +
    (galleryUrl ? emailButton(galleryUrl, "Finaliser ma commande") : "") +
    paragraph("Votre panier est enregistré : il vous suffit d'ouvrir votre galerie, puis « Mes tirages ».", { small: true });
  const text = [
    `Vous avez préparé une commande de tirages dans votre galerie « ${galleryTitle} » sans la finaliser :`,
    ...list.map((l) => `- ${l}`),
    promo ? `\n${promoLine(promo)}` : "",
    galleryUrl ? `\nFinaliser ma commande : ${galleryUrl}` : "",
  ].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml }), text };
}

export function buildFavoritesPrintEmail({ studioName, galleryTitle, clientName, favoritesCount, promo, galleryUrl, lang }) {
  if (lang === "nl") return favoritesPrintNl({ studioName, galleryTitle, clientName, favoritesCount, promo, galleryUrl });
  if (lang === "en") return favoritesPrintEn({ studioName, galleryTitle, clientName, favoritesCount, promo, galleryUrl });
  const subject = "Vos coups de cœur méritent d'être imprimés";
  const bodyHtml =
    eyebrow(studioName || "Vos photos") +
    heading("Et si vous les imprimiez ?") +
    paragraph(`${clientName ? escapeHtml(clientName) + ", v" : "V"}ous avez choisi ${favoritesCount} coup${favoritesCount > 1 ? "s" : ""} de cœur dans « <strong>${escapeHtml(galleryTitle)}</strong> ». Tirage photo, toile, cadre ou plexiglas : vos photos préférées méritent mieux qu'un écran.`) +
    (promo ? paragraph(`<strong>${escapeHtml(promoLine(promo))}</strong>`) : "") +
    (galleryUrl ? emailButton(galleryUrl, "Voir les tirages") : "") +
    paragraph("Fabriqués par notre laboratoire partenaire et livrés chez vous.", { small: true });
  const text = [
    `Vous avez choisi ${favoritesCount} coup${favoritesCount > 1 ? "s" : ""} de cœur dans « ${galleryTitle} ». Tirage photo, toile, cadre : vos photos préférées méritent mieux qu'un écran.`,
    promo ? promoLine(promo) : "",
    galleryUrl ? `\nVoir les tirages : ${galleryUrl}` : "",
  ].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml }), text };
}

export function buildPrintOrderShippedEmail({ studioName, galleryTitle, recipientName, trackingUrl, lang }) {
  if (lang === "nl") return printOrderShippedNl({ studioName, galleryTitle, recipientName, trackingUrl });
  if (lang === "en") return printOrderShippedEn({ studioName, galleryTitle, recipientName, trackingUrl });
  const subject = `Vos tirages sont en route — ${galleryTitle}`;
  const bodyHtml =
    eyebrow(studioName || "Commande de tirages") +
    heading("Vos tirages sont en route") +
    paragraph(`${recipientName ? escapeHtml(recipientName) + ", v" : "V"}os tirages de « <strong>${escapeHtml(galleryTitle)}</strong> » viennent d'être expédiés.`) +
    (trackingUrl ? emailButton(trackingUrl, "Suivre mon colis") : paragraph("Le transporteur ne fournit pas de lien de suivi pour cet envoi.", { small: true }));
  const text = `Vos tirages de « ${galleryTitle} » viennent d'être expédiés.${trackingUrl ? `\n\nSuivi : ${trackingUrl}` : ""}`;
  return { subject, html: emailShell({ preheader: subject, bodyHtml }), text };
}

export function buildStoragePurgeNoticeEmail({ studioName, galleryTitle, deliveryCount, originalCount, sizeLabel, purgeAt, adminUrl, lang }) {
  if (photographerMailLanguage(lang) === "en") return storagePurgeEn({ studioName, galleryTitle, deliveryCount, originalCount, sizeLabel, purgeAt, adminUrl });
  const subject = `Fichiers HD de « ${galleryTitle} » effacés le ${formatDay(purgeAt)}`;
  const what = [
    deliveryCount ? `${deliveryCount} photo${deliveryCount > 1 ? "s" : ""} livrée${deliveryCount > 1 ? "s" : ""} en haute définition (${sizeLabel})` : "",
    originalCount ? `${originalCount} fichier${originalCount > 1 ? "s" : ""} d'impression` : "",
  ].filter(Boolean).join(" et ");
  const bodyHtml =
    eyebrow(studioName || "Votre espace de stockage") +
    heading("Des fichiers vont être effacés") +
    paragraph(`La galerie « <strong>${escapeHtml(galleryTitle)}</strong> » a expiré. Pour libérer votre espace de stockage, ${escapeHtml(what)} seront effacés le <strong>${escapeHtml(formatDay(purgeAt))}</strong>.`) +
    paragraph("Les photos de la galerie elle-même restent en ligne. Pour garder ces fichiers, prolongez simplement la galerie : la date d'effacement sera repoussée d'autant.") +
    (adminUrl ? emailButton(adminUrl, "Ouvrir la galerie") : "") +
    paragraph("Vous avez les originaux sur votre ordinateur ? Rien à faire : ils pourront toujours être déposés à nouveau.", { small: true });
  const text = [
    `La galerie « ${galleryTitle} » a expiré : ${what} seront effacés le ${formatDay(purgeAt)}.`,
    "Les photos de la galerie restent en ligne. Prolongez la galerie pour garder ces fichiers.",
    adminUrl ? `\nOuvrir la galerie : ${adminUrl}` : "",
  ].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml }), text };
}

export function buildPortfolioContactEmail({ studioName, name, email, phone, eventDate, message }) {
  const subject = `Nouveau message de ${name} via votre portfolio`;
  const details = [
    `<strong>E-mail :</strong> <a href="mailto:${escapeHtml(email)}" style="color:${ROSE_DEEP};">${escapeHtml(email)}</a>`,
    phone ? `<strong>Téléphone :</strong> ${escapeHtml(phone)}` : "",
    eventDate ? `<strong>Date souhaitée :</strong> ${escapeHtml(eventDate)}` : "",
  ].filter(Boolean).join("<br>");
  const bodyHtml =
    eyebrow(studioName || "Votre portfolio") +
    heading(`${escapeHtml(name)} vous a écrit`) +
    paragraph(details) +
    `<div style="margin:0 0 14px;padding:14px 16px;background:${CREAM};border-radius:10px;font-family:${SANS};font-size:15px;line-height:1.6;color:${CHARCOAL};white-space:pre-wrap;">${escapeHtml(message)}</div>` +
    paragraph("Répondez directement à cet e-mail : votre réponse partira vers l'adresse du visiteur. Le message est aussi enregistré dans l'onglet Portfolio de votre tableau de bord.", { small: true });
  const text = [
    `${name} vous a écrit depuis votre portfolio.`,
    `E-mail : ${email}`,
    phone ? `Téléphone : ${phone}` : "",
    eventDate ? `Date souhaitée : ${eventDate}` : "",
    "",
    message,
  ].filter((l, i) => l !== "" || i === 4).join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml }), text };
}

/* ---------- Réservations (booking.js) ---------- */

function durationLabel(minutes) {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}

// « 10 photos retouchées (Complète) » pour une formule à plusieurs tarifs.
function bookingTierLabel({ photos, tierLabel, lang }) {
  if (!photos) return "";
  const many = photos > 1;
  const label = pick(lang,
    `${photos} photo${many ? "s" : ""} retouchée${many ? "s" : ""}`,
    `${photos} edited photo${many ? "s" : ""}`,
    `${photos} bewerkte foto${many ? "'s" : ""}`);
  return `${label}${tierLabel ? ` (${tierLabel})` : ""}`;
}

// Langue du client (fr, en, nl) : réservations, contrats, factures et bons.
function clientLang(p) {
  return p && (p.lang === "en" || p.lang === "nl") ? p.lang : "fr";
}

function bookingLines(params) {
  const { offerTitle, when, durationMin, location, depositCents, priceCents, photos, tierLabel, giftNote } = params;
  const lang = clientLang(params);
  const rest = priceCents > depositCents ? priceCents - depositCents : 0;
  const tier = bookingTierLabel({ photos, tierLabel, lang });
  const m = (c) => moneyIn(c, lang);
  return [
    giftNote ? [pick(lang, "Bon cadeau", "Gift card", "Cadeaubon"), giftNote] : null,
    [pick(lang, "Séance", "Session", "Shoot"), `${offerTitle} (${durationLabel(durationMin)})`],
    tier ? [pick(lang, "Formule", "Package", "Formule"), `${tier}, ${m(priceCents)}`] : null,
    [pick(lang, "Quand", "When", "Wanneer"), when],
    location ? [pick(lang, "Où", "Where", "Waar"), location] : null,
    depositCents ? [pick(lang, "Acompte réglé", "Deposit paid", "Voorschot betaald"), m(depositCents)] : null,
    rest && depositCents ? [pick(lang, "Reste à régler", "Balance due", "Nog te betalen"), m(rest)] : null,
    priceCents && !depositCents && !giftNote ? [pick(lang, "Prix", "Price", "Prijs"), m(priceCents)] : null,
  ].filter(Boolean);
}

function bookingDetailsHtml(params) {
  const sep = clientLang(params) === "fr" ? " :" : ":";
  return bookingLines(params).map(([k, v]) => `<strong>${escapeHtml(k)}${sep}</strong> ${escapeHtml(v)}`).join("<br>");
}

function bookingDetailsText(params) {
  const sep = clientLang(params) === "fr" ? " :" : ":";
  return bookingLines(params).map(([k, v]) => `${k}${sep} ${v}`).join("\n");
}

// Ce que le client doit savoir avant de venir : ce qui est compris dans son
// forfait, et le conseil vestimentaire du photographe.
function bookingNoteHtml(title, text) {
  return `<div style="margin:0 0 14px;padding:14px 16px;background:${CREAM};border-radius:10px;font-family:${SANS};font-size:15px;line-height:1.6;color:${CHARCOAL};">` +
    `<strong style="display:block;margin-bottom:4px;">${escapeHtml(title)}</strong><span style="white-space:pre-wrap;">${escapeHtml(text)}</span></div>`;
}

function bookingNotesHtml({ included, dressCode, lang }, { withIncluded = true } = {}) {
  return (withIncluded && included ? bookingNoteHtml(pick(lang, "Compris dans votre forfait", "Included in your package", "Inbegrepen in je pakket"), included) : "") +
    (dressCode ? bookingNoteHtml(pick(lang, "Conseil vestimentaire", "What to wear", "Kledingtip"), dressCode) : "");
}

function bookingNotesText({ included, dressCode, lang }, { withIncluded = true } = {}) {
  const sep = clientLang({ lang }) === "fr" ? " :" : ":";
  return [
    withIncluded && included ? `\n\n${pick(lang, "Compris dans votre forfait", "Included in your package", "Inbegrepen in je pakket")}${sep}\n${included}` : "",
    dressCode ? `\n\n${pick(lang, "Conseil vestimentaire", "What to wear", "Kledingtip")}${sep}\n${dressCode}` : "",
  ].join("");
}

function studioContactLine({ studioName, studioEmail, studioPhone, lang }) {
  if (![studioEmail, studioPhone].filter(Boolean).length) return "";
  const name = escapeHtml(studioName);
  const phone = escapeHtml(studioPhone || "");
  return studioPhone
    ? pick(lang, `Une question ? Répondez simplement à cet e-mail ou appelez ${name} au ${phone}.`,
      `Any questions? Just reply to this email or call ${name} on ${phone}.`,
      `Een vraag? Antwoord gewoon op deze e-mail of bel ${name} op ${phone}.`)
    : pick(lang, "Une question ? Répondez simplement à cet e-mail.", "Any questions? Just reply to this email.", "Een vraag? Antwoord gewoon op deze e-mail.");
}

/* ---------- Bons cadeaux (giftcards.js) ---------- */

function giftSummaryLines(p) {
  const lang = clientLang(p);
  const photos = p.tierPhotos ? pick(lang, ` · ${p.tierPhotos} photo${p.tierPhotos > 1 ? "s" : ""}`, ` · ${p.tierPhotos} photo${p.tierPhotos > 1 ? "s" : ""}`, ` · ${p.tierPhotos} foto${p.tierPhotos > 1 ? "'s" : ""}`) : "";
  const sep = lang === "fr" ? " :" : ":";
  return {
    seance: p.offerTitle ? { strong: p.offerTitle, rest: `${p.duration ? ` · ${p.duration}` : ""}${photos}` }
      : { strong: pick(lang, "Une séance photo, au choix", "A photo session of your choice", "Een fotoshoot naar keuze"), rest: "" },
    // Valeur masquée sur le bon : absente de l'e-mail du bénéficiaire.
    value: p.amount ? [pick(lang, "Valeur", "Value", "Waarde") + sep, p.amount] : null,
    forFrom: pick(lang, `Pour ${p.toName}, de la part de ${p.fromName}`, `For ${p.toName}, from ${p.fromName}`, `Voor ${p.toName}, van ${p.fromName}`),
    valid: pick(lang, `Valable jusqu'au ${p.validUntil}`, `Valid until ${p.validUntil}`, `Geldig tot ${p.validUntil}`),
    code: [pick(lang, "Code", "Code", "Code") + sep, p.code],
  };
}

function giftSummaryHtml(p) {
  const s = giftSummaryLines(p);
  return [
    `<strong>${escapeHtml(s.seance.strong)}</strong>${escapeHtml(s.seance.rest)}`,
    s.value ? `${escapeHtml(s.value[0])} <strong>${escapeHtml(s.value[1])}</strong>` : "",
    escapeHtml(s.forFrom),
    escapeHtml(s.valid),
    `${escapeHtml(s.code[0])} <strong style="letter-spacing:.06em;">${escapeHtml(s.code[1])}</strong>`,
  ].filter(Boolean).join("<br>");
}

function giftSummaryText(p) {
  const s = giftSummaryLines(p);
  return [
    s.seance.strong + s.seance.rest,
    s.value ? `${s.value[0]} ${s.value[1]}` : "",
    s.forFrom,
    s.valid,
    `${s.code[0]} ${s.code[1]}`,
  ].filter(Boolean).join("\n");
}

function giftMessageHtml(message, lang) {
  const [open, close] = clientLang({ lang }) === "fr" ? ["« ", " »"] : ["“", "”"];
  return message
    ? `<div style="margin:0 0 14px;padding:14px 16px;background:${CREAM};border-radius:10px;font-family:${SERIF};font-style:italic;font-size:16px;line-height:1.6;color:${CHARCOAL};white-space:pre-wrap;">${open}${escapeHtml(message)}${close}</div>`
    : "";
}

export function buildGiftCardBuyerEmail(p) {
  const lang = clientLang(p);
  const to = escapeHtml(p.toName);
  const [open, close] = lang === "fr" ? ["« ", " »"] : ["“", "”"];
  const subject = pick(lang, `Votre bon cadeau pour ${p.toName} — ${p.studioName}`, `Your gift card for ${p.toName} — ${p.studioName}`, `Je cadeaubon voor ${p.toName} — ${p.studioName}`);
  const bodyHtml =
    eyebrow(p.studioName || pick(lang, "Votre photographe", "Your photographer", "Je fotograaf")) +
    heading(pick(lang, "Votre bon cadeau est prêt", "Your gift card is ready", "Je cadeaubon is klaar")) +
    paragraph(pick(lang,
      `Merci ! Voici le bon cadeau offert à ${to}, en PDF dans cet e-mail : imprimez-le, ou transférez-le simplement.`,
      `Thank you! Here is the gift card for ${to}, as a PDF in this email: print it, or simply forward it.`,
      `Bedankt! Hier is de cadeaubon voor ${to}, als pdf in deze e-mail: druk hem af of stuur hem gewoon door.`)) +
    paragraph(giftSummaryHtml(p)) +
    giftMessageHtml(p.message, lang) +
    paragraph(pick(lang,
      `En scannant le QR code du bon, ou sur ${escapeHtml(p.typedUrl)} avec le code, ${to} découvrira ce qui lui est offert.`,
      `By scanning the QR code on the card, or at ${escapeHtml(p.typedUrl)} with the code, ${to} will discover their gift.`,
      `Door de QR-code op de bon te scannen, of op ${escapeHtml(p.typedUrl)} met de code, ontdekt ${to} het cadeau.`)) +
    emailButton(p.pageUrl, pick(lang, "Voir le bon cadeau", "See the gift card", "Bekijk de cadeaubon")) +
    (studioContactLine(p) ? paragraph(studioContactLine(p), { small: true }) : "");
  const text = [
    pick(lang, `Votre bon cadeau pour ${p.toName} est prêt (PDF joint).`, `Your gift card for ${p.toName} is ready (PDF attached).`, `Je cadeaubon voor ${p.toName} is klaar (pdf in bijlage).`),
    "",
    giftSummaryText(p),
    p.message ? `\n${open}${p.message}${close}` : "",
    "",
    `${pick(lang, "Le bon en ligne :", "The gift card online:", "De bon online:")} ${p.pageUrl}`,
  ].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang }), text };
}

export function buildGiftCardRecipientEmail(p) {
  const lang = clientLang(p);
  const [open, close] = lang === "fr" ? ["« ", " »"] : ["“", "”"];
  const subject = pick(lang, `${p.fromName} vous offre une séance photo chez ${p.studioName}`, `${p.fromName} is giving you a photo session with ${p.studioName}`, `${p.fromName} geeft je een fotoshoot bij ${p.studioName}`);
  const bodyHtml =
    eyebrow(p.studioName || pick(lang, "Votre photographe", "Your photographer", "Je fotograaf")) +
    heading(pick(lang, `Un cadeau pour vous, ${escapeHtml(p.toName)} !`, `A gift for you, ${escapeHtml(p.toName)}!`, `Een cadeau voor jou, ${escapeHtml(p.toName)}!`)) +
    paragraph(pick(lang,
      `${escapeHtml(p.fromName)} vous offre un bon cadeau chez ${escapeHtml(p.studioName)}.`,
      `${escapeHtml(p.fromName)} is giving you a gift card for ${escapeHtml(p.studioName)}.`,
      `${escapeHtml(p.fromName)} geeft je een cadeaubon bij ${escapeHtml(p.studioName)}.`)) +
    giftMessageHtml(p.message, lang) +
    paragraph(giftSummaryHtml(p)) +
    emailButton(p.pageUrl, pick(lang, "Découvrir mon cadeau", "Discover my gift", "Ontdek mijn cadeau")) +
    paragraph(p.canBookOnline
      ? pick(lang, "Le bon est joint en PDF. Réservez votre séance depuis sa page, ou contactez le studio en indiquant votre code.",
        "The gift card is attached as a PDF. Book your session from its page, or contact the studio with your code.",
        "De bon zit als pdf in bijlage. Boek je shoot via de pagina van de bon, of neem contact op met de studio met je code.")
      : pick(lang, "Le bon est joint en PDF. Pour réserver votre séance, contactez le studio en indiquant votre code.",
        "The gift card is attached as a PDF. To book your session, contact the studio with your code.",
        "De bon zit als pdf in bijlage. Neem contact op met de studio met je code om je shoot te boeken."), { small: true });
  const text = [
    pick(lang, `${p.fromName} vous offre un bon cadeau chez ${p.studioName}.`, `${p.fromName} is giving you a gift card for ${p.studioName}.`, `${p.fromName} geeft je een cadeaubon bij ${p.studioName}.`),
    p.message ? `\n${open}${p.message}${close}` : "",
    "",
    giftSummaryText(p),
    "",
    `${pick(lang, "Votre bon :", "Your gift card:", "Je bon:")} ${p.pageUrl}`,
  ].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang }), text };
}

export function buildGiftCardSoldEmail(p) {
  const subject = `Bon cadeau vendu : ${p.amount} pour ${p.toName}`;
  const bodyHtml =
    eyebrow("Bon cadeau") +
    heading("Un bon cadeau vient d'être offert") +
    paragraph(giftSummaryHtml(p)) +
    giftMessageHtml(p.message) +
    paragraph(`<strong>Acheteur :</strong> <a href="mailto:${escapeHtml(p.buyerEmail)}" style="color:${ROSE_DEEP};">${escapeHtml(p.buyerEmail)}</a>`) +
    (p.adminUrl ? emailButton(p.adminUrl, "Voir mes bons cadeaux") : "") +
    paragraph("Le montant arrive sur votre compte Stripe. À la séance, marquez le bon comme utilisé.", { small: true });
  const text = [
    "Un bon cadeau vient d'être offert.",
    "",
    giftSummaryText(p),
    "",
    `Acheteur : ${p.buyerEmail}`,
    p.adminUrl ? `\nVos bons cadeaux : ${p.adminUrl}` : "",
  ].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml }), text };
}

// Bon cadeau ouvert pour la première fois par la personne qui l'a reçu :
// le photographe peut l'inviter à réserver, ou noter la date convenue.
export function buildGiftCardOpenedEmail(p) {
  const lang = p.lang === "en" || p.lang === "nl" ? p.lang : "fr";
  const who = p.toName || pick(lang, "la personne qui l'a reçu", "the recipient", "de ontvanger");
  const subject = pick(lang, `Bon cadeau ouvert : ${who}`, `Gift card opened: ${who}`, `Cadeaubon geopend: ${who}`);
  const lines = [
    `<strong>${escapeHtml(pick(lang, "Bon", "Card", "Bon"))} :</strong> ${escapeHtml(p.code)} · ${escapeHtml(p.amount)}`,
    p.offerTitle ? `<strong>${escapeHtml(pick(lang, "Séance", "Session", "Shoot"))} :</strong> ${escapeHtml(p.offerTitle)}` : "",
    p.toName ? `<strong>${escapeHtml(pick(lang, "Pour", "For", "Voor"))} :</strong> ${escapeHtml(p.toName)}` : "",
    p.fromName ? `<strong>${escapeHtml(pick(lang, "De la part de", "From", "Van"))} :</strong> ${escapeHtml(p.fromName)}` : "",
    `<strong>${escapeHtml(pick(lang, "Valable jusqu'au", "Valid until", "Geldig tot"))} :</strong> ${escapeHtml(p.validUntil)}`,
  ].filter(Boolean).join("<br>");
  const next = p.canBookOnline
    ? pick(lang, "Sa page propose de réserver une date en ligne, avec le bon. Si vous convenez de la date autrement (téléphone, message), notez-la dans Bons cadeaux : la suite se fait toute seule.",
      "Their page offers to book a date online with the card. If you agree on the date another way (phone, message), record it under Gift cards: everything else follows.",
      "Op de pagina kan een datum online geboekt worden met de bon. Spreek je de datum anders af (telefoon, bericht), noteer hem dan bij Cadeaubonnen: de rest volgt vanzelf.")
    : pick(lang, "Quand vous aurez convenu de la date, notez-la dans Bons cadeaux : confirmation, rappel la veille et fiche client suivent seuls.",
      "Once you have agreed on the date, record it under Gift cards: confirmation, day-before reminder and client record follow on their own.",
      "Zodra jullie de datum hebben afgesproken, noteer je hem bij Cadeaubonnen: bevestiging, herinnering de dag ervoor en klantenfiche volgen vanzelf.");
  const bodyHtml =
    eyebrow(pick(lang, "Bon cadeau", "Gift card", "Cadeaubon")) +
    heading(pick(lang, `${escapeHtml(who)} vient d'ouvrir son bon cadeau`, `${escapeHtml(who)} has just opened their gift card`, `${escapeHtml(who)} heeft net de cadeaubon geopend`)) +
    paragraph(lines) +
    paragraph(escapeHtml(next)) +
    (p.adminUrl ? emailButton(p.adminUrl, pick(lang, "Voir le bon cadeau", "See the gift card", "Bekijk de cadeaubon")) : "");
  const text = [
    pick(lang, `${who} vient d'ouvrir son bon cadeau.`, `${who} has just opened their gift card.`, `${who} heeft net de cadeaubon geopend.`),
    "",
    `${p.code} · ${p.amount}${p.offerTitle ? ` · ${p.offerTitle}` : ""}`,
    "",
    next,
    p.adminUrl ? `\n${p.adminUrl}` : "",
  ].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang }), text };
}

export function buildBookingConfirmationEmail(params) {
  const { studioName, clientName, offerTitle } = params;
  const lang = clientLang(params);
  const subject = pick(lang, `Votre séance « ${offerTitle} » est réservée`, `Your “${offerTitle}” session is booked`, `Je shoot ‘${offerTitle}’ is geboekt`);
  const ics = pick(lang, "L'invitation jointe ajoute la séance à votre agenda. Vous recevrez un petit rappel la veille.",
    "The attached invitation adds the session to your calendar. You'll get a short reminder the day before.",
    "Met de uitnodiging in bijlage zet je de shoot in je agenda. De dag ervoor krijg je een herinnering.");
  const bodyHtml =
    eyebrow(studioName || pick(lang, "Votre photographe", "Your photographer", "Je fotograaf")) +
    heading(clientName
      ? pick(lang, `C'est noté, ${escapeHtml(clientName)} !`, `You're booked, ${escapeHtml(clientName)}!`, `Genoteerd, ${escapeHtml(clientName)}!`)
      : pick(lang, "C'est noté !", "You're booked!", "Genoteerd!")) +
    paragraph(bookingDetailsHtml(params)) +
    bookingNotesHtml(params) +
    paragraph(ics) +
    (studioContactLine(params) ? paragraph(studioContactLine(params), { small: true }) : "");
  const text = [
    pick(lang, `Votre séance avec ${studioName} est réservée.`, `Your session with ${studioName} is booked.`, `Je shoot bij ${studioName} is geboekt.`),
    "",
    bookingDetailsText(params) + bookingNotesText(params),
    "",
    ics,
  ].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang }), text };
}

export function buildBookingPhotographerEmail(params) {
  const { clientName, clientEmail, clientPhone, message, when, adminUrl } = params;
  const subject = `Nouvelle réservation : ${clientName}, ${when}`;
  const contact = [
    `<strong>Client :</strong> ${escapeHtml(clientName)}`,
    `<strong>E-mail :</strong> <a href="mailto:${escapeHtml(clientEmail)}" style="color:${ROSE_DEEP};">${escapeHtml(clientEmail)}</a>`,
    clientPhone ? `<strong>Téléphone :</strong> ${escapeHtml(clientPhone)}` : "",
  ].filter(Boolean).join("<br>");
  const bodyHtml =
    eyebrow("Réservation en ligne") +
    heading("Une séance vient d'être réservée") +
    paragraph(bookingDetailsHtml(params)) +
    paragraph(contact) +
    (message ? `<div style="margin:0 0 14px;padding:14px 16px;background:${CREAM};border-radius:10px;font-family:${SANS};font-size:15px;line-height:1.6;color:${CHARCOAL};white-space:pre-wrap;">${escapeHtml(message)}</div>` : "") +
    (adminUrl ? emailButton(adminUrl, "Voir mes réservations") : "") +
    paragraph("L'invitation jointe ajoute la séance à votre agenda. Répondez à cet e-mail pour écrire au client.", { small: true });
  const text = [
    "Une séance vient d'être réservée.",
    "",
    bookingDetailsText(params),
    "",
    `Client : ${clientName} — ${clientEmail}${clientPhone ? " — " + clientPhone : ""}`,
    message ? `\n${message}` : "",
    adminUrl ? `\nVos réservations : ${adminUrl}` : "",
  ].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml }), text };
}

export function buildBookingReminderEmail(params) {
  const { studioName, offerTitle, when } = params;
  const lang = clientLang(params);
  const subject = pick(lang, `Rappel : votre séance ${when}`, `Reminder: your session ${when}`, `Herinnering: je shoot ${when}`);
  const bodyHtml =
    eyebrow(studioName || pick(lang, "Votre photographe", "Your photographer", "Je fotograaf")) +
    heading(pick(lang, "À très vite !", "See you soon!", "Tot heel binnenkort!")) +
    paragraph(pick(lang, `Petit rappel de votre séance « ${escapeHtml(offerTitle)} ».`, `A quick reminder of your “${escapeHtml(offerTitle)}” session.`, `Een korte herinnering aan je shoot ‘${escapeHtml(offerTitle)}’.`)) +
    paragraph(bookingDetailsHtml(params)) +
    bookingNotesHtml(params, { withIncluded: false }) +
    (studioContactLine(params) ? paragraph(studioContactLine(params), { small: true }) : "");
  const text = [
    pick(lang, `Rappel de votre séance avec ${studioName}.`, `Reminder of your session with ${studioName}.`, `Herinnering aan je shoot bij ${studioName}.`),
    "",
    bookingDetailsText(params) + bookingNotesText(params, { withIncluded: false }),
  ].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang }), text };
}

// Créneau privé : le photographe envoie à son client le lien qui lui
// réserve ce créneau sur le mini-site (booking.js, inviteToPrivateSlot).
export function buildPrivateSlotInviteEmail(params) {
  const { studioName, clientName, offerTitle, when, durationMin, location, priceCents, depositCents, hasTiers, url } = params;
  const lang = clientLang(params);
  const sep = lang === "fr" ? " :" : ":";
  const first = String(clientName || "").trim().split(/\s+/)[0] || "";
  const subject = pick(lang, `${studioName} vous réserve un créneau : ${when}`, `${studioName} is holding a slot for you: ${when}`, `${studioName} houdt een tijdslot voor je vrij: ${when}`);
  const rows = [
    [pick(lang, "Séance", "Session", "Shoot"), `${offerTitle}${durationMin ? ` (${durationLabel(durationMin)})` : ""}`],
    [pick(lang, "Quand", "When", "Wanneer"), when],
    location ? [pick(lang, "Où", "Where", "Waar"), location] : null,
    priceCents && !hasTiers ? [pick(lang, "Prix", "Price", "Prijs"), moneyIn(priceCents, lang)] : null,
    depositCents ? [pick(lang, "Acompte à la réservation", "Deposit when booking", "Voorschot bij het boeken"), moneyIn(depositCents, lang)] : null,
  ].filter(Boolean);
  const name = escapeHtml(studioName);
  const bodyHtml =
    eyebrow(studioName || pick(lang, "Votre photographe", "Your photographer", "Je fotograaf")) +
    heading(first
      ? pick(lang, `${escapeHtml(first)}, ce créneau est pour vous`, `${escapeHtml(first)}, this slot is for you`, `${escapeHtml(first)}, dit tijdslot is voor jou`)
      : pick(lang, "Ce créneau est pour vous", "This slot is for you", "Dit tijdslot is voor jou")) +
    paragraph(depositCents
      ? pick(lang, `${name} a gardé ce créneau rien que pour vous. Il n'est visible par personne d'autre : confirmez-le en quelques secondes, avec le règlement de l'acompte.`,
        `${name} has kept this slot just for you. Nobody else can see it: confirm it in a few seconds, with the deposit payment.`,
        `${name} heeft dit tijdslot speciaal voor jou vrijgehouden. Niemand anders ziet het: bevestig het in een paar seconden, met de betaling van het voorschot.`)
      : pick(lang, `${name} a gardé ce créneau rien que pour vous. Il n'est visible par personne d'autre : confirmez-le en quelques secondes.`,
        `${name} has kept this slot just for you. Nobody else can see it: confirm it in a few seconds.`,
        `${name} heeft dit tijdslot speciaal voor jou vrijgehouden. Niemand anders ziet het: bevestig het in een paar seconden.`)) +
    paragraph(rows.map(([k, v]) => `<strong>${escapeHtml(k)}${sep}</strong> ${escapeHtml(v)}`).join("<br>")) +
    emailButton(url, pick(lang, "Réserver ce créneau", "Book this slot", "Dit tijdslot boeken")) +
    paragraph(pick(lang, "Ce lien vous est personnel. Le créneau ne peut être réservé qu'une fois.", "This link is personal. The slot can only be booked once.", "Deze link is persoonlijk. Het tijdslot kan maar één keer geboekt worden."), { small: true }) +
    (studioContactLine(params) ? paragraph(studioContactLine(params), { small: true }) : "");
  const text = [
    pick(lang, `${studioName} a gardé ce créneau rien que pour vous.`, `${studioName} has kept this slot just for you.`, `${studioName} heeft dit tijdslot speciaal voor jou vrijgehouden.`),
    "",
    ...rows.map(([k, v]) => `${k}${sep} ${v}`),
    "",
    `${pick(lang, "Réserver ce créneau", "Book this slot", "Dit tijdslot boeken")}${sep} ${url}`,
  ].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang }), text };
}

// Liste récapitulative envoyée avant la séance (booking.js, sendPrep) : ce
// qu'il faut prévoir — tenues, ambiance, accessoires —, une ligne par point,
// reprise de la formule et ajustable par le photographe avant l'envoi.
export function prepItems(prep) {
  return String(prep || "")
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-–—•*·]|\d+[.)])\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 40);
}

// Catalogues joints aux infos de séance (robes, accessoires…) : un lien
// vers la page où le client coche ses préférences.
function catalogIntro(lang, catalogs) {
  const names = (catalogs || []).filter(Boolean);
  const list = names.length ? names.join(", ") : "";
  return list
    ? pick(lang, `Choisissez vos préférences dans notre catalogue (${list}) :`, `Choose your favourites in our catalogue (${list}):`, `Kies je favorieten in onze catalogus (${list}):`)
    : pick(lang, "Choisissez vos préférences dans notre catalogue :", "Choose your favourites in our catalogue:", "Kies je favorieten in onze catalogus:");
}
function catalogBlockHtml(lang, catalogs, url) {
  return paragraph(`<strong>${escapeHtml(catalogIntro(lang, catalogs).replace(/ ?:$/, ""))}</strong>`) +
    paragraph(pick(lang, "Cochez ce qui vous plaît et envoyez vos choix : nous préparerons tout pour le jour J.",
      "Tick what you like and send your choices: we'll have everything ready on the day.",
      "Vink aan wat je mooi vindt en stuur je keuze: we zorgen dat alles klaar is op de dag zelf.")) +
    emailButton(url, pick(lang, "Voir le catalogue", "See the catalogue", "Bekijk de catalogus"));
}

export function buildBookingPrepEmail(params) {
  const { studioName, clientName, offerTitle, when, prep, note, catalogs, catalogUrl } = params;
  const lang = clientLang(params);
  const first = String(clientName || "").trim().split(/\s+/)[0] || "";
  const items = prepItems(prep);
  const subject = pick(lang, `Préparer votre séance « ${offerTitle} » (${when})`, `Getting ready for your “${offerTitle}” session (${when})`, `Je shoot ‘${offerTitle}’ voorbereiden (${when})`);
  const toBring = pick(lang, "À prévoir", "What to bring", "Mee te brengen");
  const listHtml = items.length
    ? `<ul style="margin:0 0 14px;padding:14px 16px 14px 34px;background:${CREAM};border-radius:10px;font-family:${SANS};font-size:15px;line-height:1.7;color:${CHARCOAL};">` +
      items.map((item) => `<li style="margin:0 0 4px;">${escapeHtml(item)}</li>`).join("") + "</ul>"
    : "";
  const details = { ...params, depositCents: 0, priceCents: 0, photos: null, tierLabel: "" };
  const bodyHtml =
    eyebrow(studioName || pick(lang, "Votre photographe", "Your photographer", "Je fotograaf")) +
    heading(first
      ? pick(lang, `${escapeHtml(first)}, tout pour préparer votre séance`, `${escapeHtml(first)}, everything to get ready for your session`, `${escapeHtml(first)}, alles om je shoot voor te bereiden`)
      : pick(lang, "Tout pour préparer votre séance", "Everything to get ready for your session", "Alles om je shoot voor te bereiden")) +
    (note ? `<div style="margin:0 0 14px;font-family:${SANS};font-size:15px;line-height:1.6;color:${CHARCOAL};white-space:pre-wrap;">${escapeHtml(note)}</div>` : "") +
    paragraph(bookingDetailsHtml(details)) +
    (items.length ? paragraph(`<strong>${escapeHtml(toBring)}</strong>`) + listHtml : "") +
    (catalogUrl ? catalogBlockHtml(lang, catalogs, catalogUrl) : "") +
    (studioContactLine(params) ? paragraph(studioContactLine(params), { small: true }) : "");
  const text = [
    first ? pick(lang, `Bonjour ${first},`, `Hello ${first},`, `Hallo ${first},`) : pick(lang, "Bonjour,", "Hello,", "Hallo,"),
    note ? `\n${note}` : "",
    "",
    bookingDetailsText(details),
    items.length ? `\n${toBring}${lang === "fr" ? " :" : ":"}\n` + items.map((item) => `- ${item}`).join("\n") : "",
    catalogUrl ? `\n${catalogIntro(lang, catalogs)}\n${catalogUrl}` : "",
  ].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang }), text };
}

export function buildBookingCancelledEmail(params) {
  const { studioName, offerTitle, when, depositCents, note } = params;
  const lang = clientLang(params);
  const subject = pick(lang, `Séance annulée : ${offerTitle}, ${when}`, `Session cancelled: ${offerTitle}, ${when}`, `Shoot geannuleerd: ${offerTitle}, ${when}`);
  const cancelled = (esc) => {
    const e = esc ? escapeHtml : (s) => s;
    return pick(lang, `${e(studioName)} a annulé la séance « ${e(offerTitle)} » prévue ${e(when)}.`,
      `${e(studioName)} has cancelled the “${e(offerTitle)}” session planned for ${e(when)}.`,
      `${e(studioName)} heeft de shoot ‘${e(offerTitle)}’ van ${e(when)} geannuleerd.`);
  };
  const refund = (amount) => pick(lang, `L'acompte de ${amount} vous sera remboursé par le studio.`, `The studio will refund your deposit of ${amount}.`, `De studio betaalt je voorschot van ${amount} terug.`);
  const bodyHtml =
    eyebrow(studioName || pick(lang, "Votre photographe", "Your photographer", "Je fotograaf")) +
    heading(pick(lang, "Votre séance est annulée", "Your session is cancelled", "Je shoot is geannuleerd")) +
    paragraph(cancelled(true)) +
    (note ? `<div style="margin:0 0 14px;padding:14px 16px;background:${CREAM};border-radius:10px;font-family:${SANS};font-size:15px;line-height:1.6;color:${CHARCOAL};white-space:pre-wrap;">${escapeHtml(note)}</div>` : "") +
    (depositCents ? paragraph(refund(escapeHtml(moneyIn(depositCents, lang)))) : "") +
    (studioContactLine(params) ? paragraph(studioContactLine(params), { small: true }) : "");
  const text = [
    cancelled(false),
    note ? `\n${note}` : "",
    depositCents ? `\n${refund(moneyIn(depositCents, lang))}` : "",
  ].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang }), text };
}

export function buildBookingConflictEmail(params) {
  const { clientName, clientEmail, when, offerTitle, depositCents, adminUrl } = params;
  const subject = `À rembourser : acompte de ${clientName} (créneau déjà repris)`;
  const bodyHtml =
    eyebrow("Réservation en ligne") +
    heading("Un acompte est arrivé trop tard") +
    paragraph(`${escapeHtml(clientName)} (${escapeHtml(clientEmail)}) a payé l'acompte de ${escapeHtml(formatEuros(depositCents))} pour « ${escapeHtml(offerTitle)} », ${escapeHtml(when)}, après l'expiration du délai de paiement : le créneau avait été repris entre-temps.`) +
    paragraph("Proposez-lui un autre horaire, ou remboursez l'acompte depuis votre tableau de bord Stripe (Paiements).") +
    (adminUrl ? emailButton(adminUrl, "Voir mes réservations") : "");
  const text = `${clientName} (${clientEmail}) a payé l'acompte de ${formatEuros(depositCents)} pour « ${offerTitle} », ${when}, mais le créneau avait été repris. Proposez un autre horaire ou remboursez l'acompte depuis Stripe.`;
  return { subject, html: emailShell({ preheader: subject, bodyHtml }), text };
}

/* ---------- Devis et contrats (contracts.js) ---------- */

function contractSummaryHtml(params) {
  const { title, sessionDate, totalCents, depositCents } = params;
  const lang = clientLang(params);
  const sep = lang === "fr" ? " :" : ":";
  return [
    `<strong>${escapeHtml(title)}</strong>`,
    sessionDate ? `${pick(lang, "Date prévue", "Planned date", "Geplande datum")}${sep} ${escapeHtml(sessionDate)}` : "",
    `${pick(lang, "Total", "Total", "Totaal")}${sep} ${escapeHtml(moneyIn(totalCents, lang))}`,
    depositCents ? `${pick(lang, "Acompte à la signature", "Deposit on signing", "Voorschot bij ondertekening")}${sep} ${escapeHtml(moneyIn(depositCents, lang))}` : "",
  ].filter(Boolean).join("<br>");
}

export function buildContractToClientEmail(params) {
  const { studioName, clientName, number, title, url, validUntil, depositCents, reminder } = params;
  const lang = clientLang(params);
  const n = escapeHtml(number);
  const subject = reminder
    ? pick(lang, `Rappel : votre contrat « ${title} » attend votre signature`, `Reminder: your “${title}” contract is waiting for your signature`, `Herinnering: je contract ‘${title}’ wacht op je handtekening`)
    : pick(lang, `${studioName} : votre devis « ${title} »`, `${studioName}: your quote “${title}”`, `${studioName}: je offerte ‘${title}’`);
  const lede = reminder
    ? (depositCents
      ? pick(lang, `Petit rappel : votre contrat n° ${n} n'est pas encore signé. Il suffit d'une minute pour le lire et le signer en ligne, puis régler l'acompte, depuis le lien ci-dessous.`,
        `A quick reminder: your contract no. ${n} isn't signed yet. It only takes a minute to read and sign it online, then pay the deposit, from the link below.`,
        `Een korte herinnering: je contract nr. ${n} is nog niet ondertekend. Het lezen en online ondertekenen, en daarna het voorschot betalen, duurt maar een minuut, via de link hieronder.`)
      : pick(lang, `Petit rappel : votre contrat n° ${n} n'est pas encore signé. Il suffit d'une minute pour le lire et le signer en ligne, depuis le lien ci-dessous.`,
        `A quick reminder: your contract no. ${n} isn't signed yet. It only takes a minute to read and sign it online, from the link below.`,
        `Een korte herinnering: je contract nr. ${n} is nog niet ondertekend. Het lezen en online ondertekenen duurt maar een minuut, via de link hieronder.`))
    : (depositCents
      ? pick(lang, `Voici votre devis n° ${n}. Vous pouvez le lire, puis le signer en ligne et régler l'acompte : tout se fait depuis le lien ci-dessous, sans compte à créer.`,
        `Here is your quote no. ${n}. You can read it, then sign it online and pay the deposit: everything happens from the link below, with no account to create.`,
        `Hier is je offerte nr. ${n}. Je kunt ze lezen, online ondertekenen en het voorschot betalen: alles gebeurt via de link hieronder, zonder account.`)
      : pick(lang, `Voici votre devis n° ${n}. Vous pouvez le lire, puis le signer en ligne : tout se fait depuis le lien ci-dessous, sans compte à créer.`,
        `Here is your quote no. ${n}. You can read it, then sign it online: everything happens from the link below, with no account to create.`,
        `Hier is je offerte nr. ${n}. Je kunt ze lezen en online ondertekenen: alles gebeurt via de link hieronder, zonder account.`));
  const valid = validUntil ? pick(lang, `Ce devis est valable jusqu'au ${dayIn(validUntil, lang)}.`, `This quote is valid until ${dayIn(validUntil, lang)}.`, `Deze offerte is geldig tot ${dayIn(validUntil, lang)}.`) : "";
  const hello = pick(lang, `Bonjour ${clientName},`, `Hello ${clientName},`, `Hallo ${clientName},`);
  const bodyHtml =
    eyebrow(studioName || pick(lang, "Votre photographe", "Your photographer", "Je fotograaf")) +
    heading(escapeHtml(hello)) +
    paragraph(lede) +
    paragraph(contractSummaryHtml(params)) +
    emailButton(url, pick(lang, "Consulter et signer", "Read and sign", "Bekijken en ondertekenen")) +
    (valid ? paragraph(escapeHtml(valid), { small: true }) : "") +
    paragraph(pick(lang, "Une question ? Répondez simplement à cet e-mail.", "Any questions? Just reply to this email.", "Een vraag? Antwoord gewoon op deze e-mail."), { small: true });
  const text = [
    hello,
    "",
    reminder
      ? pick(lang, `Petit rappel : votre contrat n° ${number} (${title}) n'est pas encore signé.`, `A quick reminder: your contract no. ${number} (${title}) isn't signed yet.`, `Een korte herinnering: je contract nr. ${number} (${title}) is nog niet ondertekend.`)
      : pick(lang, `Voici votre devis n° ${number} : ${title}.`, `Here is your quote no. ${number}: ${title}.`, `Hier is je offerte nr. ${number}: ${title}.`),
    `${pick(lang, "Consulter et signer :", "Read and sign:", "Bekijken en ondertekenen:")} ${url}`,
    validUntil ? pick(lang, `Valable jusqu'au ${dayIn(validUntil, lang)}.`, `Valid until ${dayIn(validUntil, lang)}.`, `Geldig tot ${dayIn(validUntil, lang)}.`) : "",
  ].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang }), text };
}

export function buildContractSignedEmail(params) {
  const { studioName, number, title, url, depositDue } = params;
  const lang = clientLang(params);
  const subject = pick(lang, `Contrat signé : ${title}`, `Contract signed: ${title}`, `Contract ondertekend: ${title}`);
  const bodyHtml =
    eyebrow(studioName || pick(lang, "Votre photographe", "Your photographer", "Je fotograaf")) +
    heading(pick(lang, "Merci, votre contrat est signé", "Thank you, your contract is signed", "Bedankt, je contract is ondertekend")) +
    paragraph(pick(lang, `Vous trouverez en pièce jointe le contrat n° ${escapeHtml(number)} signé, à conserver.`, `Your signed contract no. ${escapeHtml(number)} is attached: please keep it.`, `Je ondertekende contract nr. ${escapeHtml(number)} zit in bijlage: bewaar het goed.`)) +
    paragraph(contractSummaryHtml(params)) +
    (depositDue
      ? paragraph(pick(lang, "Il reste à régler l'acompte : si le paiement a été interrompu, reprenez-le depuis le lien ci-dessous.", "The deposit is still to be paid: if the payment was interrupted, resume it from the link below.", "Het voorschot moet nog betaald worden: werd de betaling onderbroken, ga dan verder via de link hieronder.")) +
        emailButton(url, pick(lang, "Régler l'acompte", "Pay the deposit", "Voorschot betalen"))
      : "");
  const text = [
    pick(lang, `Votre contrat n° ${number} (${title}) est signé : il est joint à cet e-mail.`, `Your contract no. ${number} (${title}) is signed: it is attached to this email.`, `Je contract nr. ${number} (${title}) is ondertekend: het zit in bijlage.`),
    depositDue ? `${pick(lang, "Acompte à régler :", "Deposit to pay:", "Voorschot te betalen:")} ${url}` : "",
  ].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang }), text };
}

export function buildContractSignedNoticeEmail(params) {
  const { clientName, signerName, number, title, adminUrl, depositCents } = params;
  const subject = `${clientName} a signé le contrat ${number}`;
  const bodyHtml =
    eyebrow("Devis et contrats") +
    heading("Contrat signé") +
    paragraph(`${escapeHtml(signerName || clientName)} a signé le contrat n° ${escapeHtml(number)} « ${escapeHtml(title)} ». Le PDF signé est joint.`) +
    paragraph(contractSummaryHtml(params)) +
    (depositCents ? paragraph("Vous recevrez un autre e-mail dès que l'acompte sera réglé.", { small: true }) : "") +
    (adminUrl ? emailButton(adminUrl, "Voir mes devis et contrats") : "");
  const text = `${signerName || clientName} a signé le contrat n° ${number} (${title}). Le PDF signé est joint.`;
  return { subject, html: emailShell({ preheader: subject, bodyHtml }), text };
}

export function buildContractDepositPaidEmail(params, forPhotographer) {
  const { studioName, clientName, number, title, depositCents, adminUrl } = params;
  if (forPhotographer) {
    const subject = `Acompte reçu : ${clientName}, contrat ${number}`;
    const bodyHtml = eyebrow("Devis et contrats") + heading("Acompte reçu") +
      paragraph(`${escapeHtml(clientName)} a réglé l'acompte de ${escapeHtml(formatEuros(depositCents))} pour le contrat n° ${escapeHtml(number)} « ${escapeHtml(title)} ».`) +
      (adminUrl ? emailButton(adminUrl, "Voir mes devis et contrats") : "");
    return { subject, html: emailShell({ preheader: subject, bodyHtml }), text: `${clientName} a réglé l'acompte de ${formatEuros(depositCents)} (contrat ${number}).` };
  }
  const lang = clientLang(params);
  const amount = moneyIn(depositCents, lang);
  const subject = pick(lang, `Acompte reçu, merci : ${title}`, `Deposit received, thank you: ${title}`, `Voorschot ontvangen, bedankt: ${title}`);
  const line = (e) => pick(lang, `Votre acompte de ${e(amount)} pour « ${e(title)} » est réglé : votre réservation est confirmée.`,
    `Your deposit of ${e(amount)} for “${e(title)}” is paid: your booking is confirmed.`,
    `Je voorschot van ${e(amount)} voor ‘${e(title)}’ is betaald: je boeking is bevestigd.`);
  const bodyHtml = eyebrow(studioName || pick(lang, "Votre photographe", "Your photographer", "Je fotograaf")) +
    heading(pick(lang, "Acompte bien reçu", "Deposit received", "Voorschot ontvangen")) +
    paragraph(line(escapeHtml)) +
    paragraph(pick(lang, "Une question ? Répondez simplement à cet e-mail.", "Any questions? Just reply to this email.", "Een vraag? Antwoord gewoon op deze e-mail."), { small: true });
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang }), text: line((s) => s) };
}

export function buildContractDeclinedEmail(params) {
  const { clientName, number, title, reason, adminUrl } = params;
  const subject = `${clientName} a refusé le devis ${number}`;
  const bodyHtml =
    eyebrow("Devis et contrats") +
    heading("Devis refusé") +
    paragraph(`${escapeHtml(clientName)} a refusé le devis n° ${escapeHtml(number)} « ${escapeHtml(title)} ».`) +
    (reason ? `<div style="margin:0 0 14px;padding:14px 16px;background:${CREAM};border-radius:10px;font-family:${SANS};font-size:15px;line-height:1.6;color:${CHARCOAL};white-space:pre-wrap;">${escapeHtml(reason)}</div>` : "") +
    (adminUrl ? emailButton(adminUrl, "Voir mes devis et contrats") : "");
  const text = `${clientName} a refusé le devis n° ${number} (${title}).${reason ? "\n\n" + reason : ""}`;
  return { subject, html: emailShell({ preheader: subject, bodyHtml }), text };
}

/* ---------- Factures libres et relances de paiement (clientinvoices.js) ---------- */

function invoiceDay(day, lang) {
  return day ? new Date(day + "T12:00:00Z").toLocaleDateString(pick(lang, "fr-BE", "en-GB", "nl-BE"), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "";
}

function scheduleHtml(schedule, lang) {
  if (!schedule || schedule.length < 2) return "";
  const sep = clientLang({ lang }) === "fr" ? " :" : ":";
  return paragraph(schedule.map((s) =>
    `${escapeHtml(s.label)}${sep} ${escapeHtml(moneyIn(s.amountCents, lang))} — ${s.paidAt
      ? pick(lang, "réglé", "paid", "betaald")
      : escapeHtml(pick(lang, `pour le ${invoiceDay(s.dueDate, lang)}`, `due ${invoiceDay(s.dueDate, lang)}`, `tegen ${invoiceDay(s.dueDate, lang)}`))}`
  ).join("<br>"));
}

function howToPayHtml(p) {
  const lang = clientLang(p);
  return paragraph([
    p.canPayOnline ? pick(lang, "Réglez en ligne (carte, Bancontact) depuis la facture.", "Pay online (card, Bancontact) from the invoice.", "Betaal online (kaart, Bancontact) via de factuur.") : "",
    p.iban ? pick(lang, `Ou par virement : ${escapeHtml(p.iban)}, communication « facture ${escapeHtml(p.number)} ».`,
      `Or by bank transfer: ${escapeHtml(p.iban)}, reference “invoice ${escapeHtml(p.number)}”.`,
      `Of via overschrijving: ${escapeHtml(p.iban)}, mededeling ‘factuur ${escapeHtml(p.number)}’.`) : "",
  ].filter(Boolean).join(" "), { small: true });
}

export function buildClientInvoiceEmail(p) {
  const lang = clientLang(p);
  const shellOf = (subject, bodyHtml) => emailShell({ preheader: subject, bodyHtml, lang });
  const question = pick(lang, "Une question ? Répondez simplement à cet e-mail.", "Any questions? Just reply to this email.", "Een vraag? Antwoord gewoon op deze e-mail.");
  const studio = p.studioName || pick(lang, "Votre photographe", "Your photographer", "Je fotograaf");
  if (p.credit) {
    const subject = pick(lang, `Note de crédit ${p.number} — ${p.studioName}`, `Credit note ${p.number} — ${p.studioName}`, `Creditnota ${p.number} — ${p.studioName}`);
    const titled = p.title ? pick(lang, ` (« ${escapeHtml(p.title)} »)`, ` (“${escapeHtml(p.title)}”)`, ` (‘${escapeHtml(p.title)}’)`) : "";
    const bodyHtml = eyebrow(studio) + heading(pick(lang, "Note de crédit", "Credit note", "Creditnota")) +
      paragraph(pick(lang, `Voici la note de crédit n° ${escapeHtml(p.number)}${titled}, en PDF dans cet e-mail.`, `Here is credit note no. ${escapeHtml(p.number)}${titled}, as a PDF in this email.`, `Hier is creditnota nr. ${escapeHtml(p.number)}${titled}, als pdf in deze e-mail.`)) +
      paragraph(question, { small: true });
    return { subject, html: shellOf(subject, bodyHtml), text: pick(lang, `Note de crédit n° ${p.number} (PDF joint).`, `Credit note no. ${p.number} (PDF attached).`, `Creditnota nr. ${p.number} (pdf in bijlage).`) };
  }
  const subject = pick(lang, `Facture ${p.number} — ${p.studioName}`, `Invoice ${p.number} — ${p.studioName}`, `Factuur ${p.number} — ${p.studioName}`);
  const due = p.nextDue;
  const total = moneyIn(p.totalCents, lang);
  const dueLine = due
    ? pick(lang, `À régler : ${moneyIn(due.amountCents, lang)} pour le ${invoiceDay(due.dueDate, lang)}.`, `To pay: ${moneyIn(due.amountCents, lang)} by ${invoiceDay(due.dueDate, lang)}.`, `Te betalen: ${moneyIn(due.amountCents, lang)} tegen ${invoiceDay(due.dueDate, lang)}.`)
    : pick(lang, "Elle est déjà réglée, merci !", "It has already been paid, thank you!", "Ze is al betaald, bedankt!");
  const head = pick(lang, `Facture n° ${escapeHtml(p.number)}`, `Invoice no. ${escapeHtml(p.number)}`, `Factuur nr. ${escapeHtml(p.number)}`);
  const bodyHtml =
    eyebrow(studio) +
    heading(p.clientName
      ? pick(lang, `Votre facture, ${escapeHtml(p.clientName)}`, `Your invoice, ${escapeHtml(p.clientName)}`, `Je factuur, ${escapeHtml(p.clientName)}`)
      : pick(lang, "Votre facture", "Your invoice", "Je factuur")) +
    paragraph(`${head}${p.title ? ` — ${escapeHtml(p.title)}` : ""}${lang === "fr" ? " :" : ":"} <strong>${escapeHtml(total)}</strong>.<br>${escapeHtml(dueLine)}`) +
    scheduleHtml(p.schedule, lang) +
    emailButton(p.pageUrl, due && p.canPayOnline
      ? pick(lang, "Voir et régler la facture", "View and pay the invoice", "Factuur bekijken en betalen")
      : pick(lang, "Voir la facture", "View the invoice", "Factuur bekijken")) +
    (due ? howToPayHtml(p) : "") +
    paragraph(pick(lang, "La facture est aussi jointe en PDF.", "The invoice is also attached as a PDF.", "De factuur zit ook als pdf in bijlage."), { small: true });
  const text = [
    pick(lang, `Facture n° ${p.number} — ${total}.`, `Invoice no. ${p.number} — ${total}.`, `Factuur nr. ${p.number} — ${total}.`),
    due ? dueLine : pick(lang, "Déjà réglée, merci !", "Already paid, thank you!", "Al betaald, bedankt!"),
    "",
    `${pick(lang, "La facture :", "The invoice:", "De factuur:")} ${p.pageUrl}`,
  ].join("\n");
  return { subject, html: shellOf(subject, bodyHtml), text };
}

// Étapes : 1 = trois jours avant l'échéance, 2 = le lendemain, 3 = une semaine après.
export function buildClientInvoiceReminderEmail(p) {
  const lang = clientLang(p);
  const i = p.installment;
  const amount = moneyIn(i.amountCents, lang);
  const day = invoiceDay(i.dueDate, lang);
  const subject = p.stage === 1
    ? pick(lang, `Rappel : ${amount} à régler le ${day} — facture ${p.number}`, `Reminder: ${amount} due on ${day} — invoice ${p.number}`, `Herinnering: ${amount} te betalen op ${day} — factuur ${p.number}`)
    : p.stage === 2
      ? pick(lang, `Facture ${p.number} : échéance du ${day} dépassée`, `Invoice ${p.number}: payment due on ${day} is overdue`, `Factuur ${p.number}: vervaldag van ${day} verstreken`)
      : pick(lang, `Second rappel : facture ${p.number} en attente de paiement`, `Second reminder: invoice ${p.number} awaiting payment`, `Tweede herinnering: factuur ${p.number} wacht op betaling`);
  const label = escapeHtml(i.label);
  const num = escapeHtml(p.number);
  const amt = `<strong>${escapeHtml(amount)}</strong>`;
  const lede = p.stage === 1
    ? pick(lang, `Petit rappel : l'échéance « ${label} » de la facture n° ${num}, soit ${amt}, est à régler le ${escapeHtml(day)}.`,
      `A quick reminder: the “${label}” instalment of invoice no. ${num}, ${amt}, is due on ${escapeHtml(day)}.`,
      `Een korte herinnering: de termijn ‘${label}’ van factuur nr. ${num}, ${amt}, moet betaald worden op ${escapeHtml(day)}.`)
    : pick(lang, `Sauf erreur de notre part, l'échéance « ${label} » de la facture n° ${num}, soit ${amt}, prévue le ${escapeHtml(day)}, n'est pas encore réglée.`,
      `Unless we are mistaken, the “${label}” instalment of invoice no. ${num}, ${amt}, due on ${escapeHtml(day)}, has not been paid yet.`,
      `Tenzij we ons vergissen, is de termijn ‘${label}’ van factuur nr. ${num}, ${amt}, met vervaldag ${escapeHtml(day)}, nog niet betaald.`);
  const bodyHtml =
    eyebrow(p.studioName || pick(lang, "Votre photographe", "Your photographer", "Je fotograaf")) +
    heading(p.stage === 1 ? pick(lang, "Petit rappel", "A quick reminder", "Een korte herinnering")
      : p.stage === 2 ? pick(lang, "Échéance dépassée", "Payment overdue", "Vervaldag verstreken")
        : pick(lang, "Second rappel", "Second reminder", "Tweede herinnering")) +
    paragraph(lede) +
    emailButton(p.pageUrl, p.canPayOnline ? pick(lang, "Régler en ligne", "Pay online", "Online betalen") : pick(lang, "Voir la facture", "View the invoice", "Factuur bekijken")) +
    howToPayHtml(p) +
    paragraph(pick(lang, "Si le paiement est déjà parti, merci de ne pas tenir compte de ce message. Une question ? Répondez simplement à cet e-mail.",
      "If you have already paid, please ignore this message. Any questions? Just reply to this email.",
      "Heb je al betaald, dan mag je dit bericht negeren. Een vraag? Antwoord gewoon op deze e-mail."), { small: true });
  const text = [
    p.stage === 1
      ? pick(lang, `Rappel : ${i.label}, ${amount}, facture n° ${p.number}, pour le ${day}.`, `Reminder: ${i.label}, ${amount}, invoice no. ${p.number}, due on ${day}.`, `Herinnering: ${i.label}, ${amount}, factuur nr. ${p.number}, te betalen op ${day}.`)
      : pick(lang, `Échéance dépassée : ${i.label}, ${amount}, facture n° ${p.number}, pour le ${day}.`, `Overdue: ${i.label}, ${amount}, invoice no. ${p.number}, due on ${day}.`, `Vervaldag verstreken: ${i.label}, ${amount}, factuur nr. ${p.number}, te betalen op ${day}.`),
    "",
    `${pick(lang, "La facture :", "The invoice:", "De factuur:")} ${p.pageUrl}`,
  ].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang }), text };
}

export function buildClientInvoicePaidEmail(p) {
  const subject = `Paiement reçu : ${formatEuros(p.amountCents)}, facture ${p.number}`;
  const bodyHtml =
    eyebrow("Facturation") + heading("Paiement reçu") +
    paragraph(`${escapeHtml(p.clientName || p.clientEmail)} a réglé en ligne « ${escapeHtml(p.label)} » de la facture n° ${escapeHtml(p.number)} : <strong>${escapeHtml(formatEuros(p.amountCents))}</strong>.`) +
    (p.adminUrl ? emailButton(p.adminUrl, "Voir mes factures") : "");
  return { subject, html: emailShell({ preheader: subject, bodyHtml }), text: `${p.clientName || p.clientEmail} a réglé ${formatEuros(p.amountCents)} (facture ${p.number}).` };
}

export function buildContractDepositReminderEmail(p) {
  const lang = clientLang(p);
  const amount = moneyIn(p.depositCents, lang);
  const subject = pick(lang, `Rappel : acompte à régler pour « ${p.title} »`, `Reminder: deposit to pay for “${p.title}”`, `Herinnering: voorschot te betalen voor ‘${p.title}’`);
  const t = escapeHtml(p.title);
  const bodyHtml =
    eyebrow(p.studioName || pick(lang, "Votre photographe", "Your photographer", "Je fotograaf")) +
    heading(p.stage === 1 ? pick(lang, "Votre acompte", "Your deposit", "Je voorschot") : pick(lang, "Dernier rappel pour votre acompte", "Last reminder for your deposit", "Laatste herinnering voor je voorschot")) +
    paragraph(pick(lang, `Merci d'avoir signé le contrat « ${t} » ! L'acompte de <strong>${escapeHtml(amount)}</strong> confirme votre date : il n'est pas encore réglé.`,
      `Thank you for signing the “${t}” contract! The deposit of <strong>${escapeHtml(amount)}</strong> confirms your date: it hasn't been paid yet.`,
      `Bedankt om het contract ‘${t}’ te ondertekenen! Het voorschot van <strong>${escapeHtml(amount)}</strong> bevestigt je datum: het is nog niet betaald.`)) +
    emailButton(p.url, pick(lang, "Régler l'acompte", "Pay the deposit", "Voorschot betalen")) +
    paragraph(pick(lang, "Si c'est déjà fait, merci de ne pas tenir compte de ce message. Une question ? Répondez simplement à cet e-mail.",
      "If you have already paid, please ignore this message. Any questions? Just reply to this email.",
      "Heb je al betaald, dan mag je dit bericht negeren. Een vraag? Antwoord gewoon op deze e-mail."), { small: true });
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang }), text: pick(lang, `Acompte de ${amount} à régler : ${p.url}`, `Deposit of ${amount} to pay: ${p.url}`, `Voorschot van ${amount} te betalen: ${p.url}`) };
}

/* ---------- Fiches clients (clients.js) ---------- */

export function buildClientDateReminderEmail({ clientName, clientEmail, title, date, daysUntil, message, mailto, adminUrl }) {
  const when = daysUntil === 0 ? "aujourd'hui" : daysUntil === 1 ? "demain" : `dans ${daysUntil} jours`;
  const day = new Date(`${date}T12:00:00Z`).toLocaleDateString("fr-BE", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Brussels" });
  const subject = `${title}, ${when} : proposez une séance à ${clientName}`;
  const bodyHtml =
    eyebrow("Vos clients") +
    heading(`${escapeHtml(title)}, ${escapeHtml(when)}`) +
    paragraph(`Le ${escapeHtml(day)} : une belle occasion de proposer une nouvelle séance à ${escapeHtml(clientName)} (${escapeHtml(clientEmail)}).`) +
    paragraph("Un message est prêt, à envoyer tel quel ou à retoucher :", { small: true }) +
    `<div style="margin:0 0 14px;padding:14px 16px;background:${CREAM};border-radius:10px;font-family:${SANS};font-size:15px;line-height:1.6;color:${CHARCOAL};white-space:pre-wrap;"><strong>${escapeHtml(message.subject)}</strong>\n\n${escapeHtml(message.body)}</div>` +
    emailButton(mailto, "Écrire à " + firstWord(clientName)) +
    (adminUrl ? paragraph(`<a href="${escapeHtml(adminUrl)}" style="color:${ROSE_DEEP};">Ouvrir la fiche client</a>`, { small: true }) : "");
  const text = [`${title}, ${when} (${day}).`, `Proposez une séance à ${clientName} (${clientEmail}).`, "", message.subject, "", message.body, adminUrl ? `\nFiche client : ${adminUrl}` : ""].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml }), text };
}

// Temps fort du studio (séances de Noël…) : rappel au photographe, avec un
// message à envoyer à tous ses clients en copie cachée.
export function buildStudioSeasonReminderEmail({ title, date, daysUntil, recipients, message, mailto, adminUrl }) {
  const when = daysUntil === 0 ? "aujourd'hui" : daysUntil === 1 ? "demain" : `dans ${daysUntil} jours`;
  const day = new Date(`${date}T12:00:00Z`).toLocaleDateString("fr-BE", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Brussels" });
  const who = recipients === 1 ? "votre client" : `vos ${recipients} clients`;
  const subject = `${title} ${when} : proposez-les à ${who}`;
  const bodyHtml =
    eyebrow("Temps forts du studio") +
    heading(`${escapeHtml(title)}, ${escapeHtml(when)}`) +
    paragraph(`Vos séances commencent le ${escapeHtml(day)} : c'est le bon moment pour les proposer à ${escapeHtml(who)}, avant que les agendas se remplissent.`) +
    paragraph("Un message est prêt, à envoyer tel quel ou à retoucher :", { small: true }) +
    `<div style="margin:0 0 14px;padding:14px 16px;background:${CREAM};border-radius:10px;font-family:${SANS};font-size:15px;line-height:1.6;color:${CHARCOAL};white-space:pre-wrap;"><strong>${escapeHtml(message.subject)}</strong>\n\n${escapeHtml(message.body)}</div>` +
    emailButton(mailto, "Écrire à tous, en copie cachée") +
    (adminUrl ? paragraph(`<a href="${escapeHtml(adminUrl)}" style="color:${ROSE_DEEP};">Copier les adresses depuis l'onglet Clients</a>`, { small: true }) : "");
  const text = [`${title}, ${when} (${day}).`, `Proposez-les à ${who}.`, "", message.subject, "", message.body, adminUrl ? `\nOnglet Clients : ${adminUrl}` : ""].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml }), text };
}

function firstWord(name) {
  return String(name || "").trim().split(/\s+/)[0] || "votre client";
}

function bytesToBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

// Supplément réglé sans carte (offlinepay.js). Au photographe : le client
// demande à régler en espèces ou par virement — répondre à cet e-mail
// écrit directement au client (reply_to), pour lui envoyer le numéro de
// compte par exemple. Rien n'est réglé tant que le photographe n'a pas
// cliqué « Marquer comme reçu ».
// « 3 photos en supplément + Retouche avancée × 2, Clé USB » : ce qui est
// dû, suppléments et options payantes (options.js) confondus.
// `en` : true (anglais), false (français) ou "nl" (néerlandais).
function dueParts(extraCount, options, en) {
  const parts = [];
  if (extraCount > 0) {
    parts.push(en === "nl"
      ? `${extraCount} extra foto${extraCount > 1 ? "'s" : ""}`
      : en ? `${extraCount} extra photo${extraCount > 1 ? "s" : ""}` : `${extraCount} photo${extraCount > 1 ? "s" : ""} en supplément`);
  }
  for (const o of options || []) parts.push(o.quantity > 1 ? `${o.label} × ${o.quantity}` : o.label);
  return parts.join(en ? " + " : " + ");
}

export function buildOfflinePaymentRequestEmail({ method, galleryTitle, clientName, clientEmail, extraCount, amountCents, options, cashAddress, adminUrl, lang }) {
  // Au photographe : français ou anglais seulement (voir photographerMailLanguage).
  const en = photographerMailLanguage(lang) === "en";
  const who = clientName || (en ? "Your client" : "Votre client");
  const what = `${dueParts(extraCount, options, en)}${en ? ", " : ", soit "}${formatEuros(amountCents)}`;
  const how = method === "cash" ? (en ? "in cash" : "en espèces") : (en ? "by bank transfer" : "par virement");
  const subject = en ? `${who} wants to pay ${how} — “${galleryTitle}”` : `${who} souhaite régler ${how} — « ${galleryTitle} »`;
  const next = method === "transfer"
    ? (clientEmail
      ? (en ? `Send them your bank account number: just reply to this email, it goes straight to ${clientEmail}.` : `Envoyez-lui votre numéro de compte : répondez simplement à cet e-mail, il part directement à ${clientEmail}.`)
      : (en ? "Send them your bank account number (no client email on file for this gallery)." : "Communiquez-lui votre numéro de compte (aucun e-mail client n'est renseigné pour cette galerie)."))
    : (en ? `They will come and pay at: ${cashAddress}.` : `Il ou elle passera régler à l'adresse : ${cashAddress}.`);
  const confirm = en
    ? "Once you've received the money, open the gallery and click “Mark as received”: the extras are unlocked and the invoice goes to your client."
    : "Une fois l'argent reçu, ouvrez la galerie et cliquez « Marquer comme reçu » : les suppléments sont réglés et la facture part à votre client.";
  const bodyHtml =
    eyebrow(en ? "Payment request" : "Demande de règlement") +
    heading(escapeHtml(subject)) +
    paragraph(`${en ? "Gallery" : "Galerie"} « <strong>${escapeHtml(galleryTitle)}</strong> » : ${escapeHtml(what)}.`) +
    paragraph(escapeHtml(next)) +
    paragraph(escapeHtml(confirm), { small: true }) +
    (adminUrl ? emailButton(adminUrl, en ? "Open my dashboard" : "Ouvrir mon espace") : "");
  const text = `${subject}\n\n${what}.\n${next}\n\n${confirm}${adminUrl ? `\n\n${adminUrl}` : ""}`;
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang: en ? "en" : undefined }), text };
}

// Au client : récapitulatif de sa demande, avec l'adresse (espèces) ou
// l'annonce du numéro de compte à venir (virement).
export function buildOfflinePaymentInstructionsEmail({ method, studioName, galleryTitle, extraCount, amountCents, options, cashAddress, photographerEmail, galleryUrl, lang }) {
  if (lang === "nl") return offlinePaymentInstructionsNl({ method, studioName, galleryTitle, extraCount, amountCents, options, cashAddress, photographerEmail, galleryUrl });
  const en = lang === "en";
  const studio = studioName || (en ? "Your photographer" : "Votre photographe");
  const amount = formatEuros(amountCents);
  const subject = en
    ? `Your extras for “${galleryTitle}”: ${amount} ${method === "cash" ? "in cash" : "by bank transfer"}`
    : `Vos suppléments « ${galleryTitle} » : ${amount} ${method === "cash" ? "en espèces" : "par virement"}`;
  const what = options && options.length
    ? `${dueParts(extraCount, options, en)} : ${amount}.`.replace(" : ", en ? ": " : " : ")
    : en
      ? `${extraCount} extra photo${extraCount > 1 ? "s" : ""} beyond your package: ${amount}.`
      : `${extraCount} photo${extraCount > 1 ? "s" : ""} au-delà de votre forfait : ${amount}.`;
  const how = method === "cash"
    ? (en ? `Please pay in cash at: ${cashAddress}.` : `Le règlement se fait en espèces à l'adresse : ${cashAddress}.`)
    : (en ? `${studio} will send you their bank account number shortly.` : `${studio} vous communique son numéro de compte très vite.`);
  const after = en
    ? "Your extras will show as paid in your gallery as soon as the payment is received, and your invoice will be emailed to you."
    : "Vos suppléments apparaîtront comme réglés dans votre galerie dès réception du paiement, et votre facture vous sera envoyée par e-mail.";
  const contact = photographerEmail ? (en ? `A question? Reply to this email or write to ${photographerEmail}.` : `Une question ? Répondez à cet e-mail ou écrivez à ${photographerEmail}.`) : "";
  const bodyHtml =
    eyebrow(studio) +
    heading(escapeHtml(subject)) +
    paragraph(escapeHtml(what)) +
    paragraph(`<strong>${escapeHtml(how)}</strong>`) +
    paragraph(escapeHtml(after)) +
    (contact ? paragraph(escapeHtml(contact), { small: true }) : "") +
    (galleryUrl ? emailButton(galleryUrl, en ? "Back to my gallery" : "Revoir ma galerie") : "");
  const text = [subject, "", what, how, after, contact, galleryUrl || ""].filter((l) => l !== undefined).join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang: en ? "en" : undefined }), text };
}

// Nom de la facture jointe, dans la langue de la galerie.
function invoiceFileName(lang) {
  return lang === "nl" ? "factuur" : lang === "en" ? "invoice" : "facture";
}

export async function sendInvoiceEmail(env, { to, galleryTitle, number, amountCents, pdfBytes, lang }) {
  await sendEmail(env, {
    to,
    ...buildInvoiceEmail({ galleryTitle, number, amountCents, lang }),
    attachments: [{ filename: `${invoiceFileName(lang)}-${number}.pdf`, content: bytesToBase64(pdfBytes) }],
  });
}

async function sendEmail(env, { to, subject, html, text, attachments, replyTo }) {
  if (!env.RESEND_API_KEY || !to) return;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.RESEND_API_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from: env.RESEND_FROM || "Holypixx <alertes@holypixx.com>",
        to,
        subject,
        html,
        text,
        ...(attachments ? { attachments } : {}),
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
    });
    // `fetch` ne lève une exception qu'en cas de panne réseau — un refus de
    // Resend (mauvaise clé, domaine d'expédition non vérifié, adresse
    // invalide…) revient comme une réponse HTTP normale, juste pas 2xx.
    // Sans cette vérification, un refus passait totalement inaperçu.
    if (!response.ok) {
      const body = await response.text().catch(() => "");
      console.error(`Resend a refusé l'e-mail (HTTP ${response.status}) : ${body.slice(0, 300)}`);
    } else {
      console.log(`E-mail envoyé via Resend à ${to} : « ${subject} »`);
    }
  } catch (err) {
    // Un incident chez Resend ne doit jamais remonter à l'appelant : celui-ci
    // continue son cours normal (capture consignée, ou lien de
    // réinitialisation simplement pas reçu — l'utilisateur peut réessayer).
    console.error("Échec de l'envoi d'e-mail :", err && err.message ? err.message : err);
  }
}

export async function sendCaptureAlert(env, params) {
  await sendEmail(env, { to: params.to, ...buildCaptureAlertEmail(params) });
}

export async function sendPasswordResetEmail(env, params) {
  await sendEmail(env, { to: params.to, ...buildPasswordResetEmail(params) });
}

export async function sendFamilyLoginLink(env, params) {
  await sendEmail(env, { to: params.to, ...buildFamilyLoginLinkEmail(params) });
}

export async function sendEmailChangeConfirmation(env, params) {
  await sendEmail(env, { to: params.to, ...buildEmailChangeConfirmationEmail(params) });
}

// Au client : un supplément (ou une option) reste à régler quelques jours
// après la validation de sa sélection (unpaidreminders.js). Toutes les
// façons de régler que propose le studio, et le numéro de compte s'il est
// renseigné — beaucoup de clients paient directement par virement.
export function buildUnpaidReminderEmail({ studioName, galleryTitle, clientName, extraCount, options, amountCents, canPayOnline, transfer, iban, accountHolder, cashAddress, awaitingMethod, galleryUrl, lang }) {
  if (lang === "nl") return unpaidReminderNl({ studioName, galleryTitle, clientName, extraCount, options, amountCents, canPayOnline, transfer, iban, accountHolder, cashAddress, awaitingMethod, galleryUrl });
  const en = lang === "en";
  const studio = studioName || (en ? "Your photographer" : "Votre photographe");
  const amount = en ? formatEurosEn(amountCents) : formatEuros(amountCents);
  const subject = en
    ? `Reminder: ${amount} left to pay for “${galleryTitle}”`
    : `Petit rappel : ${amount} à régler pour « ${galleryTitle} »`;
  const hello = clientName ? (en ? `Hello ${clientName},` : `Bonjour ${clientName},`) : (en ? "Hello," : "Bonjour,");
  const intro = en
    ? `Thank you for confirming your selection! One thing is still open: ${dueParts(extraCount, options, true)}, for a total of ${amount}.`
    : `Merci pour votre sélection ! Il reste un petit point en suspens : ${dueParts(extraCount, options, false)}, soit ${amount}.`;
  const already = awaitingMethod === "transfer"
    ? (en ? "You told us you would pay by bank transfer: if it's already on its way, please ignore this email." : "Vous nous avez indiqué régler par virement : s'il est déjà parti, ne tenez pas compte de cet e-mail.")
    : awaitingMethod === "cash"
      ? (en ? "You told us you would pay in cash: if it's already done, please ignore this email." : "Vous nous avez indiqué régler en espèces : si c'est déjà fait, ne tenez pas compte de cet e-mail.")
      : (en ? "If you've already paid, please ignore this email." : "Si c'est déjà réglé, ne tenez pas compte de cet e-mail.");
  const ways = [];
  if (canPayOnline) ways.push(en ? "Online, by card, from your gallery (“Pay” button)." : "En ligne, par carte, depuis votre galerie (bouton « Régler »).");
  if (transfer) {
    ways.push(iban
      ? (en
        ? `By bank transfer to ${iban}${accountHolder ? ` (${accountHolder})` : ""}, reference “${galleryTitle}”.`
        : `Par virement sur le compte ${iban}${accountHolder ? ` (${accountHolder})` : ""}, communication « ${galleryTitle} ».`)
      : (en ? "By bank transfer: reply to this email and we'll send you our account number." : "Par virement : répondez à cet e-mail, nous vous envoyons notre numéro de compte."));
  }
  if (cashAddress) ways.push(en ? `In cash, at: ${cashAddress}.` : `En espèces, à l'adresse : ${cashAddress}.`);
  const waysTitle = ways.length > 1 ? (en ? "You can pay:" : "Vous pouvez régler :") : (en ? "How to pay:" : "Pour régler :");
  const contact = en ? "A question? Simply reply to this email." : "Une question ? Répondez simplement à cet e-mail.";
  const bodyHtml =
    eyebrow(studio) +
    heading(escapeHtml(subject)) +
    paragraph(escapeHtml(hello)) +
    paragraph(escapeHtml(intro)) +
    (ways.length ? paragraph(`<strong>${escapeHtml(waysTitle)}</strong><br>` + ways.map((w) => "• " + escapeHtml(w)).join("<br>")) : "") +
    paragraph(escapeHtml(already), { small: true }) +
    paragraph(escapeHtml(contact), { small: true }) +
    (galleryUrl ? emailButton(galleryUrl, en ? "Open my gallery" : "Ouvrir ma galerie") : "");
  const text = [subject, "", hello, "", intro, "", ...(ways.length ? [waysTitle, ...ways.map((w) => "- " + w), ""] : []), already, contact, galleryUrl || ""].join("\n");
  return { subject, html: emailShell({ preheader: intro, bodyHtml, lang: en ? "en" : undefined }), text };
}

export async function sendUnpaidReminder(env, params) {
  await sendEmail(env, { to: params.to, ...buildUnpaidReminderEmail(params), ...(params.photographerEmail ? { replyTo: params.photographerEmail } : {}) });
}

export async function sendClientReminder(env, params) {
  await sendEmail(env, { to: params.to, ...buildClientReminderEmail(params) });
}

export async function sendPhotographerReminder(env, params) {
  await sendEmail(env, { to: params.to, ...buildPhotographerReminderEmail(params) });
}

export async function sendSelectionValidated(env, params) {
  await sendEmail(env, { to: params.to, ...buildSelectionValidatedEmail(params) });
}

export async function sendPrintOrderConfirmation(env, params) {
  await sendEmail(env, {
    to: params.to,
    ...buildPrintOrderConfirmationEmail(params),
    ...(params.pdfBytes ? { attachments: [{ filename: `${invoiceFileName(params.lang)}-${params.invoiceNumber}.pdf`, content: bytesToBase64(params.pdfBytes) }] } : {}),
  });
}

export async function sendSchoolReminder(env, params) {
  await sendEmail(env, { to: params.to, replyTo: params.replyTo, ...buildSchoolReminderEmail(params) });
}

export async function sendSchoolOrderConfirmation(env, params) {
  await sendEmail(env, { to: params.to, ...buildSchoolOrderConfirmationEmail(params) });
}

export async function sendPrintOrderPhotographer(env, params) {
  await sendEmail(env, { to: params.to, ...buildPrintOrderPhotographerEmail(params) });
}

export async function sendPrintOrderShipped(env, params) {
  await sendEmail(env, { to: params.to, ...buildPrintOrderShippedEmail(params) });
}

export async function sendDeliveryReady(env, params) {
  await sendEmail(env, { to: params.to, ...buildDeliveryReadyEmail(params) });
}

export async function sendPrintPromo(env, params) {
  await sendEmail(env, { to: params.to, ...buildPrintPromoEmail(params) });
}

export async function sendCartReminder(env, params) {
  await sendEmail(env, { to: params.to, ...buildCartReminderEmail(params) });
}

export async function sendFavoritesPrint(env, params) {
  await sendEmail(env, { to: params.to, ...buildFavoritesPrintEmail(params) });
}

/* ---------- Suggestions des photographes (feedback.js) ---------- */

const FEEDBACK_KIND_LABELS = { idea: "Nouvelle fonction", improvement: "Amélioration", problem: "Un souci", other: "Autre" };

export function buildFeedbackOwnerEmail({ studioName, photographerEmail, kind, title, body, adminUrl }) {
  const kindLabel = FEEDBACK_KIND_LABELS[kind] || "Suggestion";
  const subject = `Suggestion — ${kindLabel} : ${title}`;
  const bodyHtml =
    eyebrow("Suggestion d'un photographe") +
    heading(escapeHtml(title)) +
    paragraph(`<strong>${escapeHtml(kindLabel)}</strong> · ${escapeHtml(studioName || "")} (${escapeHtml(photographerEmail || "")})`) +
    (body ? `<div style="margin:0 0 14px;padding:14px 16px;background:${CREAM};border-radius:10px;font-family:${SANS};font-size:15px;line-height:1.6;color:${CHARCOAL};white-space:pre-wrap;">${escapeHtml(body)}</div>` : "") +
    paragraph("Répondez depuis l'onglet Admin : votre réponse lui arrive par e-mail et dans son onglet Suggestions. Répondre à cet e-mail lui écrit directement.", { small: true }) +
    (adminUrl ? emailButton(adminUrl, "Voir les suggestions") : "");
  const text = [`${kindLabel} — ${studioName} (${photographerEmail})`, "", title, body ? `\n${body}` : "", adminUrl ? `\nVoir les suggestions : ${adminUrl}` : ""].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml }), text };
}

// Réponse de la propriétaire à une suggestion, et suggestion réalisée : dans
// la langue de l'espace du photographe (fr, en, nl).
const FEEDBACK_STATUS_I18N = {
  fr: { new: "Reçue", considering: "À l'étude", planned: "Prévue", done: "Faite", declined: "Pas pour l'instant" },
  en: { new: "Received", considering: "Under review", planned: "Planned", done: "Done", declined: "Not for now" },
  nl: { new: "Ontvangen", considering: "Wordt bekeken", planned: "Gepland", done: "Klaar", declined: "Nu niet" },
};
function feedbackLang(lang) {
  return lang === "en" || lang === "nl" ? lang : "fr";
}
function feedbackFirstName(name) {
  return name ? escapeHtml(String(name).split(/\s+/)[0]) : "";
}
const quoteBox = (text) => `<div style="margin:0 0 14px;padding:14px 16px;background:${CREAM};border-radius:10px;font-family:${SANS};font-size:15px;line-height:1.6;color:${CHARCOAL};white-space:pre-wrap;">${escapeHtml(text)}</div>`;

export function buildFeedbackReplyEmail({ name, title, status, reply, adminUrl, lang }) {
  const l = feedbackLang(lang);
  const statusLabel = FEEDBACK_STATUS_I18N[l][status] || "";
  const first = feedbackFirstName(name);
  const t = {
    fr: { subject: `Holypixx : réponse à votre suggestion « ${title} »`, hi: first ? `Merci ${first} pour votre suggestion` : "Merci pour votre suggestion",
          line: (s) => `Votre demande « ${escapeHtml(title)} »${s ? ` est maintenant : <strong>${escapeHtml(s)}</strong>` : ""}.`,
          lineText: (s) => `Votre suggestion « ${title} »${s ? ` : ${s}` : ""}.`, button: "Voir mes suggestions" },
    en: { subject: `Holypixx: reply to your suggestion “${title}”`, hi: first ? `Thank you ${first} for your suggestion` : "Thank you for your suggestion",
          line: (s) => `Your request “${escapeHtml(title)}”${s ? ` is now: <strong>${escapeHtml(s)}</strong>` : ""}.`,
          lineText: (s) => `Your suggestion “${title}”${s ? `: ${s}` : ""}.`, button: "See my suggestions" },
    nl: { subject: `Holypixx: antwoord op je suggestie ‘${title}’`, hi: first ? `Bedankt ${first} voor je suggestie` : "Bedankt voor je suggestie",
          line: (s) => `Je vraag ‘${escapeHtml(title)}’${s ? ` is nu: <strong>${escapeHtml(s)}</strong>` : ""}.`,
          lineText: (s) => `Je suggestie ‘${title}’${s ? `: ${s}` : ""}.`, button: "Mijn suggesties bekijken" },
  }[l];
  const bodyHtml =
    eyebrow("Holypixx") +
    heading(t.hi) +
    paragraph(t.line(statusLabel)) +
    quoteBox(reply) +
    (adminUrl ? emailButton(adminUrl, t.button) : "");
  const text = [t.lineText(statusLabel), "", reply, adminUrl ? `\n${t.button} : ${adminUrl}` : ""].join("\n");
  return { subject: t.subject, html: emailShell({ preheader: t.subject, bodyHtml, lang: l }), text };
}

// Suggestion passée à « Faite » (sans nouvelle réponse au même moment).
export function buildFeedbackDoneEmail({ name, title, adminUrl, lang }) {
  const l = feedbackLang(lang);
  const first = feedbackFirstName(name);
  const t = {
    fr: { subject: `Holypixx : votre suggestion « ${title} » est réalisée 🎉`, eyebrow: "Suggestion réalisée",
          hi: first ? `Bonne nouvelle, ${first} !` : "Bonne nouvelle !",
          body: `Votre suggestion « ${escapeHtml(title)} » est maintenant <strong>réalisée</strong> et disponible dans votre espace Holypixx. Merci de nous aider à améliorer l'outil.`,
          more: "Une autre idée ? Proposez-la dans l'onglet Nouveautés &amp; suggestions : chaque demande est lue.", button: "Voir mes suggestions" },
    en: { subject: `Holypixx: your suggestion “${title}” is done 🎉`, eyebrow: "Suggestion done",
          hi: first ? `Good news, ${first}!` : "Good news!",
          body: `Your suggestion “${escapeHtml(title)}” is now <strong>done</strong> and available in your Holypixx dashboard. Thank you for helping us improve the tool.`,
          more: "Another idea? Suggest it in the News &amp; suggestions tab: every request is read.", button: "See my suggestions" },
    nl: { subject: `Holypixx: je suggestie ‘${title}’ is gerealiseerd 🎉`, eyebrow: "Suggestie gerealiseerd",
          hi: first ? `Goed nieuws, ${first}!` : "Goed nieuws!",
          body: `Je suggestie ‘${escapeHtml(title)}’ is nu <strong>gerealiseerd</strong> en beschikbaar in je Holypixx-omgeving. Bedankt om ons te helpen de tool te verbeteren.`,
          more: "Nog een idee? Stel het voor in het tabblad Nieuw &amp; suggesties: elke vraag wordt gelezen.", button: "Mijn suggesties bekijken" },
  }[l];
  const bodyHtml =
    eyebrow(t.eyebrow) +
    heading(t.hi) +
    paragraph(t.body) +
    paragraph(t.more) +
    (adminUrl ? emailButton(adminUrl, t.button) : "");
  const strip = (h) => h.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&");
  const text = [strip(t.hi), "", strip(t.body), "", strip(t.more), adminUrl ? `\n${t.button} : ${adminUrl}` : ""].join("\n");
  return { subject: t.subject, html: emailShell({ preheader: t.subject, bodyHtml, lang: l }), text };
}

export async function sendFeedbackToOwner(env, params) {
  await sendEmail(env, { to: params.to, replyTo: params.replyTo, ...buildFeedbackOwnerEmail(params) });
}

export async function sendFeedbackReply(env, params) {
  await sendEmail(env, { to: params.to, replyTo: params.replyTo, ...buildFeedbackReplyEmail(params) });
}

export async function sendFeedbackDone(env, params) {
  await sendEmail(env, { to: params.to, replyTo: params.replyTo, ...buildFeedbackDoneEmail(params) });
}

export async function sendPortfolioContact(env, params) {
  await sendEmail(env, { to: params.to, replyTo: params.replyTo, ...buildPortfolioContactEmail(params) });
}

function withAttachment(params) {
  return params.attachment ? { attachments: [params.attachment] } : {};
}

export async function sendBookingConfirmation(env, params) {
  await sendEmail(env, { to: params.to, replyTo: params.replyTo, ...buildBookingConfirmationEmail(params), ...withAttachment(params) });
}

export async function sendBookingPhotographerNotice(env, params) {
  await sendEmail(env, { to: params.to, replyTo: params.replyTo, ...buildBookingPhotographerEmail(params), ...withAttachment(params) });
}

export async function sendPrivateSlotInvite(env, params) {
  await sendEmail(env, { to: params.to, replyTo: params.replyTo, ...buildPrivateSlotInviteEmail(params) });
}

export async function sendBookingReminder(env, params) {
  await sendEmail(env, { to: params.to, replyTo: params.replyTo, ...buildBookingReminderEmail(params) });
}

export async function sendBookingPrep(env, params) {
  await sendEmail(env, { to: params.to, replyTo: params.replyTo, ...buildBookingPrepEmail(params) });
}

export async function sendGalleryExtended(env, params) {
  await sendEmail(env, { to: params.to, replyTo: params.replyTo, ...buildGalleryExtendedEmail(params) });
}

export async function sendGalleryInvite(env, params) {
  await sendEmail(env, { to: params.to, replyTo: params.replyTo, ...buildGalleryInviteEmail(params) });
}

export async function sendBookingCancelled(env, params) {
  await sendEmail(env, { to: params.to, replyTo: params.replyTo, ...buildBookingCancelledEmail(params), ...withAttachment(params) });
}

export async function sendBookingConflict(env, params) {
  await sendEmail(env, { to: params.to, ...buildBookingConflictEmail(params) });
}

export async function sendContractToClient(env, params) {
  await sendEmail(env, { to: params.to, replyTo: params.replyTo, ...buildContractToClientEmail(params) });
}

export async function sendContractSigned(env, params) {
  await sendEmail(env, { to: params.to, replyTo: params.replyTo, ...buildContractSignedEmail(params), ...withAttachment(params) });
}

export async function sendContractSignedNotice(env, params) {
  await sendEmail(env, { to: params.to, replyTo: params.replyTo, ...buildContractSignedNoticeEmail(params), ...withAttachment(params) });
}

export async function sendContractDepositPaid(env, params) {
  await sendEmail(env, { to: params.to, replyTo: params.replyTo, ...buildContractDepositPaidEmail(params, false) });
  if (params.photographerTo) await sendEmail(env, { to: params.photographerTo, ...buildContractDepositPaidEmail(params, true) });
}

export async function sendContractDeclined(env, params) {
  await sendEmail(env, { to: params.to, ...buildContractDeclinedEmail(params) });
}

export async function sendClientDateReminder(env, params) {
  await sendEmail(env, { to: params.to, ...buildClientDateReminderEmail(params) });
}

export async function sendStudioSeasonReminder(env, params) {
  await sendEmail(env, { to: params.to, ...buildStudioSeasonReminderEmail(params) });
}

export async function sendClientInvoice(env, params) {
  await sendEmail(env, { to: params.to, replyTo: params.replyTo, ...buildClientInvoiceEmail(params), ...withAttachment(params) });
}

export async function sendClientInvoiceReminder(env, params) {
  await sendEmail(env, { to: params.to, replyTo: params.replyTo, ...buildClientInvoiceReminderEmail(params), ...withAttachment(params) });
}

export async function sendClientInvoicePaidNotice(env, params) {
  if (!params.to) return;
  await sendEmail(env, { to: params.to, ...buildClientInvoicePaidEmail(params) });
}

export async function sendContractDepositReminder(env, params) {
  await sendEmail(env, { to: params.to, replyTo: params.replyTo, ...buildContractDepositReminderEmail(params) });
}

export async function sendGiftCardToBuyer(env, params) {
  await sendEmail(env, { to: params.to, replyTo: params.replyTo, ...buildGiftCardBuyerEmail(params), ...withAttachment(params) });
}

export async function sendGiftCardToRecipient(env, params) {
  await sendEmail(env, { to: params.to, replyTo: params.replyTo, ...buildGiftCardRecipientEmail(params), ...withAttachment(params) });
}

// Au photographe : son client a téléchargé ses photos HD (une fois par
// galerie, au premier téléchargement). Langue de son espace.
export function buildHdDownloadedEmail({ galleryTitle, clientName, how, fileCount, adminUrl, lang }) {
  lang = lang === "en" || lang === "nl" ? lang : "fr";
  const who = clientName || pick(lang, "Votre client", "Your client", "Je klant");
  const subject = pick(lang, `Photos HD téléchargées : ${galleryTitle}`, `HD photos downloaded: ${galleryTitle}`, `HD-foto's gedownload: ${galleryTitle}`);
  const what = how === "zip"
    ? pick(lang, `toutes ses photos HD, en ZIP (${fileCount} fichier${fileCount > 1 ? "s" : ""})`, `all their HD photos as a ZIP (${fileCount} file${fileCount > 1 ? "s" : ""})`, `alle HD-foto's als ZIP (${fileCount} bestand${fileCount > 1 ? "en" : ""})`)
    : pick(lang, "une première photo HD, à l'unité", "a first HD photo, one by one", "een eerste HD-foto, één voor één");
  const line = (e) => pick(lang, `${e(who)} vient de télécharger ${e(what)} depuis la galerie « ${e(galleryTitle)} ».`,
    `${e(who)} has just downloaded ${e(what)} from the gallery “${e(galleryTitle)}”.`,
    `${e(who)} heeft net ${e(what)} gedownload uit de galerij ‘${e(galleryTitle)}’.`);
  const bodyHtml =
    eyebrow(pick(lang, "Livraison HD", "HD delivery", "HD-levering")) +
    heading(pick(lang, "Photos HD bien téléchargées", "HD photos downloaded", "HD-foto's gedownload")) +
    paragraph(line(escapeHtml)) +
    paragraph(pick(lang, "Vous ne recevrez pas d'autre e-mail pour cette galerie : le détail des téléchargements reste visible dans sa Livraison.",
      "You won't get another email for this gallery: the download details stay visible in its Delivery section.",
      "Je krijgt geen andere e-mail voor deze galerij: de details van de downloads blijven zichtbaar bij Levering."), { small: true }) +
    (adminUrl ? emailButton(adminUrl, pick(lang, "Voir la galerie", "See the gallery", "Bekijk de galerij")) : "");
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang }), text: line((s) => s) + (adminUrl ? `\n\n${adminUrl}` : "") };
}

// Choix du client dans le catalogue envoyé avec les infos de séance, au
// photographe (langue de son espace).
export function buildCatalogPicksEmail({ clientName, offerTitle, when, picks, note, updated, adminUrl, lang }) {
  lang = lang === "en" || lang === "nl" ? lang : "fr";
  const who = clientName || pick(lang, "Votre client", "Your client", "Je klant");
  const subject = updated
    ? pick(lang, `Choix modifiés : ${who}, ${offerTitle}`, `Choices updated: ${who}, ${offerTitle}`, `Keuze gewijzigd: ${who}, ${offerTitle}`)
    : pick(lang, `Choix du catalogue : ${who}, ${offerTitle}`, `Catalogue choices: ${who}, ${offerTitle}`, `Keuze uit de catalogus: ${who}, ${offerTitle}`);
  const line = (e) => pick(lang, `${e(who)} a ${updated ? "modifié" : "envoyé"} ses choix pour la séance « ${e(offerTitle)} » (${e(when)}).`,
    `${e(who)} has ${updated ? "updated" : "sent"} their choices for the “${e(offerTitle)}” session (${e(when)}).`,
    `${e(who)} heeft de keuze voor de shoot ‘${e(offerTitle)}’ (${e(when)}) ${updated ? "gewijzigd" : "doorgestuurd"}.`);
  const list = (picks || []).map((p) => `${p.title}${p.catalog ? ` (${p.catalog})` : ""}`);
  const quote = (x) => pick(lang, `« ${x} »`, `“${x}”`, `“${x}”`);
  const listHtml = list.length
    ? `<ul style="margin:0 0 14px;padding:14px 16px 14px 34px;background:${CREAM};border-radius:10px;font-family:${SANS};font-size:15px;line-height:1.7;color:${CHARCOAL};">` +
      list.map((item) => `<li style="margin:0 0 4px;">${escapeHtml(item)}</li>`).join("") + "</ul>"
    : "";
  const bodyHtml =
    eyebrow(pick(lang, "Catalogue", "Catalogue", "Catalogus")) +
    heading(pick(lang, "Les choix de votre client", "Your client's choices", "De keuze van je klant")) +
    paragraph(line(escapeHtml)) + listHtml +
    (note ? `<div style="margin:0 0 14px;font-family:${SANS};font-size:15px;line-height:1.6;color:${CHARCOAL};white-space:pre-wrap;">${quote(escapeHtml(note))}</div>` : "") +
    (adminUrl ? emailButton(adminUrl, pick(lang, "Voir la séance", "See the session", "Bekijk de shoot")) : "");
  const text = [line((x) => x), "", ...list.map((x) => `- ${x}`), note ? `\n${quote(note)}` : "", adminUrl ? `\n${adminUrl}` : ""].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang }), text };
}

export async function sendCatalogPicks(env, params) {
  if (!params.to) return;
  await sendEmail(env, { to: params.to, replyTo: params.replyTo, ...buildCatalogPicksEmail(params) });
}

export async function sendHdDownloaded(env, params) {
  if (!params.to) return;
  await sendEmail(env, { to: params.to, ...buildHdDownloadedEmail(params) });
}

export async function sendGiftCardOpened(env, params) {
  await sendEmail(env, { to: params.to, ...buildGiftCardOpenedEmail(params) });
}

export async function sendGiftCardSoldNotice(env, params) {
  await sendEmail(env, { to: params.to, replyTo: params.replyTo, ...buildGiftCardSoldEmail(params) });
}

export async function sendStoragePurgeNotice(env, params) {
  await sendEmail(env, { to: params.to, ...buildStoragePurgeNoticeEmail(params) });
}

export async function sendOfflinePaymentRequest(env, params) {
  await sendEmail(env, { to: params.to, ...buildOfflinePaymentRequestEmail(params), ...(params.clientEmail ? { replyTo: params.clientEmail } : {}) });
}

export async function sendOfflinePaymentInstructions(env, params) {
  await sendEmail(env, { to: params.to, ...buildOfflinePaymentInstructionsEmail(params), ...(params.photographerEmail ? { replyTo: params.photographerEmail } : {}) });
}

/* ---------- Cagnottes de séance (pools.js) ---------- */

// Ligne d'avancement : « 180,00 € récoltés sur 290,00 € · 4 participations ».
function poolProgress(p, lang) {
  const count = p.count || 0;
  const people = pick(lang, `${count} participation${count > 1 ? "s" : ""}`, `${count} contribution${count === 1 ? "" : "s"}`, `${count} bijdrage${count === 1 ? "" : "n"}`);
  return p.goal
    ? pick(lang, `${p.raised} récoltés sur ${p.goal} · ${people}`, `${p.raised} raised of ${p.goal} · ${people}`, `${p.raised} ingezameld van ${p.goal} · ${people}`)
    : pick(lang, `${p.raised} récoltés · ${people}`, `${p.raised} raised · ${people}`, `${p.raised} ingezameld · ${people}`);
}

function poolTitle(p, lang) {
  return p.offerTitle
    ? pick(lang, `${p.offerTitle} pour ${p.forName}`, `${p.offerTitle} for ${p.forName}`, `${p.offerTitle} voor ${p.forName}`)
    : pick(lang, `Une séance photo pour ${p.forName}`, `A photo session for ${p.forName}`, `Een fotoshoot voor ${p.forName}`);
}

// À l'organisateur : la cagnotte est ouverte, le lien à partager et son lien privé.
export function buildPoolOpenedEmail(p) {
  const lang = clientLang(p);
  const title = poolTitle(p, lang);
  const subject = pick(lang, `Votre cagnotte est ouverte : ${title}`, `Your gift pool is open: ${title}`, `Je pot is geopend: ${title}`);
  const bodyHtml =
    eyebrow(p.studioName || "Holypixx") +
    heading(pick(lang, "Votre cagnotte est ouverte", "Your gift pool is open", "Je pot is geopend")) +
    paragraph(pick(lang,
      `Partagez ce lien avec la famille et les amis : chacun participe du montant qu'il veut, en ligne, jusqu'au ${escapeHtml(p.deadline)}.`,
      `Share this link with family and friends: everyone gives what they like, online, until ${escapeHtml(p.deadline)}.`,
      `Deel deze link met familie en vrienden: iedereen geeft wat hij wil, online, tot ${escapeHtml(p.deadline)}.`)) +
    paragraph(`<strong>${escapeHtml(title)}</strong>${p.goal ? "<br>" + escapeHtml(pick(lang, "Objectif : ", "Goal: ", "Doel: ") + p.goal) : ""}<br><a href="${escapeHtml(p.pageUrl)}" style="color:${ROSE_DEEP};">${escapeHtml(p.pageUrl)}</a>`) +
    emailButton(p.pageUrl, pick(lang, "Voir la cagnotte", "See the gift pool", "Bekijk de pot")) +
    paragraph(pick(lang,
      `Votre lien privé, pour suivre les participations et clôturer la cagnotte quand vous voulez : <a href="${escapeHtml(p.manageUrl)}" style="color:${ROSE_DEEP};">gérer ma cagnotte</a>. Ne le partagez pas.`,
      `Your private link, to follow contributions and close the pool whenever you like: <a href="${escapeHtml(p.manageUrl)}" style="color:${ROSE_DEEP};">manage my gift pool</a>. Don't share it.`,
      `Je privélink, om de bijdragen te volgen en de pot te sluiten wanneer je wilt: <a href="${escapeHtml(p.manageUrl)}" style="color:${ROSE_DEEP};">mijn pot beheren</a>. Deel hem niet.`), { small: true }) +
    paragraph(pick(lang,
      "À la clôture, le montant récolté devient un bon cadeau, valable pour la séance chez le studio.",
      "When it closes, the amount raised becomes a gift card for the session with the studio.",
      "Bij het sluiten wordt het ingezamelde bedrag een cadeaubon voor de shoot bij de studio."), { small: true });
  const text = [
    pick(lang, "Votre cagnotte est ouverte.", "Your gift pool is open.", "Je pot is geopend."),
    title,
    "",
    `${pick(lang, "À partager :", "To share:", "Om te delen:")} ${p.pageUrl}`,
    `${pick(lang, "Votre lien privé :", "Your private link:", "Je privélink:")} ${p.manageUrl}`,
  ].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang }), text };
}

// Au participant : merci, et son reçu.
export function buildPoolReceiptEmail(p) {
  const lang = clientLang(p);
  const title = poolTitle(p, lang);
  const subject = pick(lang, `Merci pour votre participation — ${title}`, `Thank you for your contribution — ${title}`, `Bedankt voor je bijdrage — ${title}`);
  const bodyHtml =
    eyebrow(p.studioName || "Holypixx") +
    heading(pick(lang, `Merci, ${escapeHtml(p.name)} !`, `Thank you, ${escapeHtml(p.name)}!`, `Bedankt, ${escapeHtml(p.name)}!`)) +
    paragraph(pick(lang,
      `Votre participation de <strong>${escapeHtml(p.amount)}</strong> à la cagnotte « ${escapeHtml(title)} » est bien reçue.`,
      `Your contribution of <strong>${escapeHtml(p.amount)}</strong> to the gift pool “${escapeHtml(title)}” has been received.`,
      `Je bijdrage van <strong>${escapeHtml(p.amount)}</strong> aan de pot “${escapeHtml(title)}” is goed ontvangen.`)) +
    paragraph(escapeHtml(poolProgress(p, lang))) +
    emailButton(p.pageUrl, pick(lang, "Voir la cagnotte", "See the gift pool", "Bekijk de pot")) +
    paragraph(pick(lang,
      `Paiement reçu par ${escapeHtml(p.studioName)}. Le montant récolté deviendra un bon cadeau pour la séance.`,
      `Payment received by ${escapeHtml(p.studioName)}. The amount raised will become a gift card for the session.`,
      `Betaling ontvangen door ${escapeHtml(p.studioName)}. Het ingezamelde bedrag wordt een cadeaubon voor de shoot.`), { small: true });
  const text = [
    pick(lang, `Merci ! Votre participation de ${p.amount} est bien reçue.`, `Thank you! Your contribution of ${p.amount} has been received.`, `Bedankt! Je bijdrage van ${p.amount} is goed ontvangen.`),
    title,
    poolProgress(p, lang),
    "",
    p.pageUrl,
  ].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang }), text };
}

// À l'organisateur : une nouvelle participation (et l'objectif atteint).
export function buildPoolContributionEmail(p) {
  const lang = clientLang(p);
  const title = poolTitle(p, lang);
  const subject = p.goalReached
    ? pick(lang, `Objectif atteint ! ${title}`, `Goal reached! ${title}`, `Doel bereikt! ${title}`)
    : pick(lang, `${p.name} a participé à la cagnotte`, `${p.name} contributed to the gift pool`, `${p.name} droeg bij aan de pot`);
  const bodyHtml =
    eyebrow(p.studioName || "Holypixx") +
    heading(p.goalReached
      ? pick(lang, "L'objectif est atteint !", "The goal has been reached!", "Het doel is bereikt!")
      : pick(lang, `${escapeHtml(p.name)} a participé`, `${escapeHtml(p.name)} contributed`, `${escapeHtml(p.name)} droeg bij`)) +
    paragraph(`<strong>${escapeHtml(title)}</strong><br>${escapeHtml(poolProgress(p, lang))}`) +
    (p.message ? giftMessageHtml(p.message, lang) : "") +
    (p.goalReached ? paragraph(pick(lang,
      "Vous pouvez clôturer la cagnotte dès maintenant : le montant devient aussitôt un bon cadeau. Sinon, elle reste ouverte jusqu'à sa date de fin.",
      "You can close the gift pool now: the amount becomes a gift card straight away. Otherwise it stays open until its end date.",
      "Je kunt de pot nu sluiten: het bedrag wordt meteen een cadeaubon. Anders blijft hij open tot de einddatum.")) : "") +
    emailButton(p.manageUrl, pick(lang, "Gérer ma cagnotte", "Manage my gift pool", "Mijn pot beheren"));
  const text = [subject, title, poolProgress(p, lang), "", p.manageUrl].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang }), text };
}

// Au photographe : cagnotte ouverte par un client, ou clôturée.
export function buildPoolStudioEmail(p) {
  const lang = clientLang(p);
  const title = poolTitle(p, lang);
  const subject = p.closed
    ? pick(lang, `Cagnotte clôturée : ${p.raised} pour ${p.forName}`, `Gift pool closed: ${p.raised} for ${p.forName}`, `Pot gesloten: ${p.raised} voor ${p.forName}`)
    : pick(lang, `Nouvelle cagnotte : ${title}`, `New gift pool: ${title}`, `Nieuwe pot: ${title}`);
  const bodyHtml =
    eyebrow(pick(lang, "Cagnotte", "Gift pool", "Pot")) +
    heading(p.closed
      ? pick(lang, "Une cagnotte est clôturée", "A gift pool has closed", "Een pot is gesloten")
      : pick(lang, "Un client a ouvert une cagnotte", "A client opened a gift pool", "Een klant opende een pot")) +
    paragraph(`<strong>${escapeHtml(title)}</strong><br>${escapeHtml(poolProgress(p, lang))}` +
      (p.organizerName || p.organizerEmail ? `<br>${escapeHtml(pick(lang, "Ouverte par ", "Opened by ", "Geopend door "))}${escapeHtml(p.organizerName || "")}${p.organizerEmail ? ` &lt;${escapeHtml(p.organizerEmail)}&gt;` : ""}` : "")) +
    paragraph(p.closed
      ? pick(lang,
        `Le montant est devenu le bon cadeau <strong>${escapeHtml(p.code || "")}</strong>. Il se réserve avec son code ; à la séance, il est déduit de la facture.`,
        `The amount has become gift card <strong>${escapeHtml(p.code || "")}</strong>. It is booked with its code; at the session, it is deducted from the invoice.`,
        `Het bedrag is cadeaubon <strong>${escapeHtml(p.code || "")}</strong> geworden. Hij wordt geboekt met de code; bij de shoot wordt hij van de factuur afgetrokken.`)
      : pick(lang,
        "Les participations arrivent sur votre compte Stripe. Vous pouvez la suivre ou la clôturer dans Bons cadeaux.",
        "Contributions arrive in your Stripe account. You can follow it or close it under Gift cards.",
        "De bijdragen komen op je Stripe-rekening. Je kunt de pot volgen of sluiten bij Cadeaubonnen.")) +
    (p.adminUrl ? emailButton(p.adminUrl, pick(lang, "Voir mes cagnottes", "See my gift pools", "Bekijk mijn potten")) : "");
  const text = [subject, title, poolProgress(p, lang), p.adminUrl || ""].join("\n");
  return { subject, html: emailShell({ preheader: subject, bodyHtml, lang }), text };
}

export async function sendPoolOpened(env, params) {
  await sendEmail(env, { to: params.to, replyTo: params.replyTo, ...buildPoolOpenedEmail(params) });
}
export async function sendPoolReceipt(env, params) {
  await sendEmail(env, { to: params.to, replyTo: params.replyTo, ...buildPoolReceiptEmail(params) });
}
export async function sendPoolContribution(env, params) {
  await sendEmail(env, { to: params.to, replyTo: params.replyTo, ...buildPoolContributionEmail(params) });
}
export async function sendPoolStudio(env, params) {
  await sendEmail(env, { to: params.to, replyTo: params.replyTo, ...buildPoolStudioEmail(params) });
}

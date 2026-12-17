// Récap des nouveautés : un e-mail à chaque photographe inscrit, quelle
// que soit sa formule, avec les nouveautés publiées depuis le dernier envoi
// (onglet Admin › Nouveautés de la plateforme, voir changelog.js), et un
// encart bien visible : « Une idée ? Proposez-la dans l'onglet Suggestions ».
//
// Rythme réglé par la propriétaire (onglet Admin) : tous les 3 jours, toutes
// les semaines, ou jamais. Passe quotidienne (déclencheur de 8 h UTC) : rien
// ne part tant que le délai n'est pas écoulé, ni sans nouveauté (sauf si la
// propriétaire choisit d'envoyer aussi le simple rappel des suggestions).
// Chaque photographe peut s'en désinscrire : lien en pied d'e-mail (un clic,
// et l'en-tête List-Unsubscribe), ou réglage dans Paramètres.
//
//   runDigest(env)                    passe planifiée
//   handleDigestOwner(request, env, owner, parts)   /api/owner/digest…
//   handleDigestPublic(request, env, path)          /api/public/digest/…

import { json, fail } from "./http.js";
import { signToken, verifyToken } from "./auth.js";
import { deliver, deliverBatch, apiOrigin } from "./mailing.js";

const DAY = 86400;
const EVERY_CHOICES = [0, 3, 7];
const DEFAULT_EVERY = 7;
const MAX_ENTRIES = 15; // montrées dans l'e-mail (les autres : « et N autres »)
const MAX_FETCH = 60;
const MAX_BACK_DAYS = 366;
const MAX_PER_RUN = 1000; // bien au-delà du nombre de comptes
const FIRST_WINDOW_DAYS = 7;

function now() {
  return Math.floor(Date.now() / 1000);
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

function langOf(value) {
  return value === "en" || value === "nl" ? value : "fr";
}

/* ---------- Réglages (platform_settings) ---------- */

async function getSetting(env, key) {
  const row = await env.DB.prepare("SELECT value FROM platform_settings WHERE key = ?").bind(key).first();
  return row ? row.value : null;
}

async function setSetting(env, key, value) {
  await env.DB.prepare(
    "INSERT INTO platform_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
  ).bind(key, String(value), now()).run();
}

export async function digestSettings(env) {
  const raw = await getSetting(env, "digest_every_days");
  const every = raw === null ? DEFAULT_EVERY : Number(raw);
  return {
    everyDays: EVERY_CHOICES.includes(every) ? every : DEFAULT_EVERY,
    always: (await getSetting(env, "digest_always")) === "1",
    lastRun: Number(await getSetting(env, "digest_last_run")) || null,
  };
}

// Période du récap choisie par la propriétaire (aperçu, test, envoi
// immédiat) : "last" (depuis le dernier récap), un nombre de jours, ou une
// date « AAAA-MM-JJ ». Renvoie l'instant de départ, ou null si invalide.
export function periodStart(value, lastRun, ts = now()) {
  const v = String(value ?? "last").trim();
  if (v === "" || v === "last") return lastRun || ts - FIRST_WINDOW_DAYS * DAY;
  if (/^\d{1,3}$/.test(v)) {
    const days = Number(v);
    return days >= 1 && days <= MAX_BACK_DAYS ? ts - days * DAY : null;
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return null;
  const at = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 1000 - 3600; // minuit, heure belge (hiver)
  if (!Number.isFinite(at) || at > ts || at < ts - MAX_BACK_DAYS * DAY) return null;
  return at;
}

/* ---------- Contenu ---------- */

const KIND = {
  feature: { fr: "Nouveauté", en: "New", nl: "Nieuw" },
  improvement: { fr: "Amélioration", en: "Improvement", nl: "Verbetering" },
  shortcut: { fr: "Raccourci", en: "Shortcut", nl: "Snelkoppeling" },
  fix: { fr: "Correction", en: "Fix", nl: "Correctie" },
};

async function entriesSince(env, since) {
  const { results } = await env.DB.prepare(
    `SELECT c.*, p.studio_name AS author_studio, p.first_name AS author_first, p.last_name AS author_last, f.photographer_id AS author_id
       FROM changelog c
       LEFT JOIN feedback f ON f.id = c.feedback_id AND c.feedback_id != ''
       LEFT JOIN photographers p ON p.id = f.photographer_id
      WHERE c.published_at > ? AND c.published_at <= ?
      ORDER BY c.published_at DESC LIMIT ?`
  ).bind(since, now(), MAX_FETCH).all();
  return results || [];
}

function authorName(row) {
  if (!row.feedback_id || row.credit !== 1 || !row.author_id) return "";
  return row.author_studio || [row.author_first, row.author_last].filter(Boolean).join(" ");
}

function adminBase(env) {
  return String(env.ADMIN_URL || "https://admin.holypixx.com").replace(/\/+$/, "");
}

export async function digestUnsubscribeUrl(env, photographerId) {
  const token = await signToken(env.TOKEN_SECRET, { p: photographerId, k: "digest", exp: now() + 400 * DAY });
  return `${apiOrigin(env)}/api/public/digest/unsubscribe?t=${encodeURIComponent(token)}`;
}

const TEXT = {
  fr: {
    subject: (n) => n ? `Holypixx : ${n} nouveauté${n > 1 ? "s" : ""} pour vous` : "Holypixx : une idée pour votre studio ?",
    eyebrow: "Les nouveautés Holypixx",
    title: (n) => n ? "Ce qui a changé récemment" : "Votre outil grandit avec vous",
    hello: (name) => name ? `Bonjour ${name},` : "Bonjour,",
    intro: (n) => n ? `Voici ${n > 1 ? `les ${n} nouveautés` : "la nouveauté"} arrivée${n > 1 ? "s" : ""} dans votre espace Holypixx.` : "Pas de grande nouveauté cette fois, mais une invitation :",
    tryIt: "Essayer",
    more: (k) => `Et ${k} autre${k > 1 ? "s" : ""} nouveauté${k > 1 ? "s" : ""} dans votre espace`,
    suggestedBy: (who) => `Suggestion de ${who}`,
    yours: "Votre suggestion, réalisée : merci !",
    ideaTitle: "Une idée ? On la réalise.",
    ideaBody: "Il vous manque une fonction, une option, un raccourci qui vous ferait gagner du temps dans votre organisation ? Dites-le dans l'onglet « Nouveautés & suggestions » de votre espace. Chaque demande est lue, et la plupart sont en ligne en quelques jours.",
    ideaButton: "Proposer une idée",
    open: "Ouvrir mon espace",
    footer: "Vous recevez ce récap parce que vous avez un compte Holypixx.",
    unsubscribe: "Ne plus recevoir le récap des nouveautés",
  },
  en: {
    subject: (n) => n ? `Holypixx: ${n} new thing${n > 1 ? "s" : ""} for you` : "Holypixx: an idea for your studio?",
    eyebrow: "What's new at Holypixx",
    title: (n) => n ? "What has changed recently" : "Your tool grows with you",
    hello: (name) => name ? `Hello ${name},` : "Hello,",
    intro: (n) => n ? `Here ${n > 1 ? `are the ${n} new things` : "is the new thing"} in your Holypixx dashboard.` : "No big news this time, but an invitation:",
    tryIt: "Try it",
    more: (k) => `And ${k} more in your dashboard`,
    suggestedBy: (who) => `Suggested by ${who}`,
    yours: "Your suggestion, done: thank you!",
    ideaTitle: "Got an idea? We'll build it.",
    ideaBody: "Missing a feature, an option, a shortcut that would save you time in your workflow? Say it in the “News & suggestions” tab of your dashboard. Every request is read, and most go live within a few days.",
    ideaButton: "Suggest an idea",
    open: "Open my dashboard",
    footer: "You're receiving this update because you have a Holypixx account.",
    unsubscribe: "Stop receiving these updates",
  },
  nl: {
    subject: (n) => n ? `Holypixx: ${n} ${n > 1 ? "nieuwigheden" : "nieuwigheid"} voor jou` : "Holypixx: een idee voor je studio?",
    eyebrow: "Nieuw bij Holypixx",
    title: (n) => n ? "Wat er recent veranderde" : "Je tool groeit met je mee",
    hello: (name) => name ? `Hallo ${name},` : "Hallo,",
    intro: (n) => n ? `Dit ${n > 1 ? `zijn de ${n} nieuwigheden` : "is de nieuwigheid"} in je Holypixx-omgeving.` : "Deze keer geen grote nieuwigheid, wel een uitnodiging:",
    tryIt: "Proberen",
    more: (k) => `En nog ${k} ${k > 1 ? "nieuwigheden" : "nieuwigheid"} in je omgeving`,
    suggestedBy: (who) => `Suggestie van ${who}`,
    yours: "Jouw suggestie, gerealiseerd: bedankt!",
    ideaTitle: "Een idee? Wij maken het.",
    ideaBody: "Mis je een functie, een optie, een snelkoppeling die je tijd zou besparen in je workflow? Zeg het in het tabblad ‘Nieuw & suggesties’ van je omgeving. Elke vraag wordt gelezen, en de meeste staan binnen enkele dagen online.",
    ideaButton: "Een idee voorstellen",
    open: "Mijn omgeving openen",
    footer: "Je krijgt deze update omdat je een Holypixx-account hebt.",
    unsubscribe: "Deze updates niet meer ontvangen",
  },
};

const C = { accent: "#3b3bf6", accentSoft: "#ededff", ink: "#0b0b10", text: "#2f2f3a", muted: "#62626f", line: "#e6e6ee", page: "#f6f6f9" };
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";

// Fonction pure : le sujet, le HTML et le texte du récap d'un photographe.
export function buildDigestEmail({ lang, name, entries, viewerId, adminUrl, unsubscribeUrl }) {
  const l = langOf(lang);
  const t = TEXT[l];
  const n = entries.length;
  // Titre et texte dans la même langue : celle du photographe si la
  // nouveauté y est écrite, sinon l'anglais (en/nl), sinon le français.
  const langFor = (row) => (row[`title_${l}`] ? l : l !== "fr" && row.title_en ? "en" : "fr");
  const pickText = (row, field) => row[`${field}_${langFor(row)}`] || "";
  const extra = Math.max(0, n - MAX_ENTRIES);
  const items = entries.slice(0, MAX_ENTRIES).map((row) => {
    const author = authorName(row);
    const mine = viewerId && row.author_id === viewerId && row.feedback_id;
    const kind = (KIND[row.kind] || KIND.feature)[l];
    const link = row.link ? `${adminUrl}/${String(row.link).replace(/^\/+/, "")}` : "";
    return {
      kind, title: pickText(row, "title"), body: pickText(row, "body"), link,
      credit: mine ? t.yours : author ? t.suggestedBy(author) : "",
    };
  });
  const subject = t.subject(n);
  const feedbackUrl = `${adminUrl}/#/suggestions`;
  const itemHtml = items.map((it) => `
              <tr><td style="padding:18px 0;border-top:1px solid ${C.line};">
                <p style="margin:0 0 6px;"><span style="display:inline-block;padding:3px 10px;border-radius:999px;background:${C.accentSoft};color:${C.accent};font-family:${SANS};font-size:11px;font-weight:700;letter-spacing:.03em;text-transform:uppercase;">${esc(it.kind)}</span></p>
                <p style="margin:0 0 6px;font-family:${SANS};font-size:16px;font-weight:700;line-height:1.35;color:${C.ink};">${esc(it.title)}</p>
                ${it.body ? `<p style="margin:0;font-family:${SANS};font-size:14px;line-height:1.6;color:${C.text};">${esc(it.body)}</p>` : ""}
                ${it.credit ? `<p style="margin:8px 0 0;font-family:${SANS};font-size:12px;font-weight:600;color:#15803d;">${esc(it.credit)}</p>` : ""}
                ${it.link ? `<p style="margin:10px 0 0;"><a href="${esc(it.link)}" style="font-family:${SANS};font-size:14px;font-weight:600;color:${C.accent};text-decoration:none;">${esc(t.tryIt)} &rarr;</a></p>` : ""}
              </td></tr>`).join("");
  const html = `<!doctype html>
<html lang="${l}">
  <head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><meta name="color-scheme" content="light" /><title>${esc(subject)}</title></head>
  <body style="margin:0;padding:0;background:${C.page};">
    <span style="display:none;max-height:0;overflow:hidden;font-size:1px;color:${C.page};">${esc(n ? items.map((it) => it.title).join(" · ") : t.ideaTitle)}</span>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page};">
      <tr><td align="center" style="padding:36px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
          <tr><td style="padding-bottom:20px;">
            <table role="presentation" cellpadding="0" cellspacing="0"><tr>
              <td style="width:34px;height:34px;background:${C.accent};border-radius:9px;text-align:center;font-family:${SANS};font-size:18px;font-weight:800;color:#ffffff;line-height:34px;">H</td>
              <td style="padding-left:10px;font-family:${SANS};font-size:18px;font-weight:700;color:${C.ink};">Holypixx</td>
            </tr></table>
          </td></tr>
          <tr><td style="background:#ffffff;border-radius:18px;padding:32px 30px 14px;">
            <p style="margin:0 0 6px;font-family:${SANS};font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:${C.accent};">${esc(t.eyebrow)}</p>
            <h1 style="margin:0 0 16px;font-family:${SANS};font-size:24px;font-weight:700;line-height:1.25;color:${C.ink};">${esc(t.title(n))}</h1>
            <p style="margin:0 0 8px;font-family:${SANS};font-size:15px;line-height:1.6;color:${C.text};">${esc(t.hello(name))}</p>
            <p style="margin:0 0 10px;font-family:${SANS};font-size:15px;line-height:1.6;color:${C.text};">${esc(t.intro(n))}</p>
            ${n ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${itemHtml}</table>` : ""}
            ${extra ? `<p style="margin:0;padding:16px 0 18px;border-top:1px solid ${C.line};"><a href="${esc(feedbackUrl)}" style="font-family:${SANS};font-size:14px;font-weight:600;color:${C.accent};text-decoration:none;">${esc(t.more(extra))} &rarr;</a></p>` : ""}
          </td></tr>
          <tr><td style="height:18px;"></td></tr>
          <tr><td style="background:${C.accent};border-radius:18px;padding:30px 30px 32px;">
            <p style="margin:0 0 6px;font-size:30px;line-height:1;">💡</p>
            <p style="margin:0 0 10px;font-family:${SANS};font-size:24px;font-weight:800;line-height:1.2;color:#ffffff;">${esc(t.ideaTitle)}</p>
            <p style="margin:0 0 22px;font-family:${SANS};font-size:16px;line-height:1.6;color:#ffffff;">${esc(t.ideaBody)}</p>
            <table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:999px;background:#ffffff;">
              <a href="${esc(feedbackUrl)}" style="display:inline-block;padding:15px 32px;font-family:${SANS};font-size:16px;font-weight:700;color:${C.accent};text-decoration:none;border-radius:999px;">${esc(t.ideaButton)} &rarr;</a>
            </td></tr></table>
          </td></tr>
          <tr><td style="padding:22px 8px 0;text-align:center;font-family:${SANS};font-size:12px;line-height:1.7;color:${C.muted};">
            <a href="${esc(adminUrl)}" style="color:${C.muted};">${esc(t.open)}</a><br />
            ${esc(t.footer)}<br />
            <a href="${esc(unsubscribeUrl)}" style="color:${C.muted};">${esc(t.unsubscribe)}</a>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
  const colon = l === "fr" ? " : " : ": ";
  const lines = [t.title(n), "", t.hello(name), t.intro(n), ""];
  for (const it of items) {
    lines.push(`[${it.kind}] ${it.title}`);
    if (it.body) lines.push(it.body);
    if (it.credit) lines.push(it.credit);
    if (it.link) lines.push(`${t.tryIt}${colon}${it.link}`);
    lines.push("");
  }
  if (extra) lines.push(`${t.more(extra)}${colon}${feedbackUrl}`, "");
  lines.push(`💡 ${t.ideaTitle}`, t.ideaBody, `${t.ideaButton}${colon}${feedbackUrl}`, "", "—", t.footer, `${t.unsubscribe}${colon}${unsubscribeUrl}`);
  const text = lines.join("\n");
  return { subject, html, text };
}

function firstName(p) {
  return String(p.first_name || "").trim() || String(p.studio_name || "").trim();
}

async function mailFor(env, photographer, entries) {
  const unsubscribeUrl = await digestUnsubscribeUrl(env, photographer.id);
  const mail = buildDigestEmail({
    lang: photographer.ui_language,
    name: firstName(photographer),
    entries,
    viewerId: photographer.id,
    adminUrl: adminBase(env),
    unsubscribeUrl,
  });
  return { ...mail, unsubscribeUrl };
}

/* ---------- Envoi ---------- */

// Passe planifiée (quotidienne) ; force : « Envoyer maintenant » de la
// propriétaire (sans attendre le délai), avec la période choisie (`since`,
// voir periodStart). Renvoie { sent, failed, reason }.
export async function runDigest(env, { force = false, since: chosenSince = null } = {}) {
  const settings = await digestSettings(env);
  if (!settings.everyDays && !force) return { sent: 0, reason: "off" };
  const ts = now();
  if (!force && settings.lastRun && ts < settings.lastRun + settings.everyDays * DAY - 3 * 3600) return { sent: 0, reason: "wait" };
  const since = chosenSince ?? periodStart("last", settings.lastRun, ts);
  const entries = await entriesSince(env, since);
  if (!entries.length && !settings.always) return { sent: 0, reason: "nothing" };

  const { results } = await env.DB.prepare(
    `SELECT * FROM photographers WHERE email != '' AND digest_opt_out = 0
        AND (digest_sent_at IS NULL OR digest_sent_at < ?) ORDER BY created_at ASC LIMIT ?`
  ).bind(ts - 12 * 3600, MAX_PER_RUN).all();
  const from = env.RESEND_FROM || "Holypixx <alertes@holypixx.com>";
  const chosen = [];
  for (const p of results || []) chosen.push({ p, own: entries });
  // Réservation de l'envoi, en un appel : deux passes simultanées n'envoient qu'une fois.
  const claimSql = "UPDATE photographers SET digest_sent_at = ? WHERE id = ? AND (digest_sent_at IS NULL OR digest_sent_at < ?)";
  const claims = chosen.length ? await env.DB.batch(chosen.map(({ p }) => env.DB.prepare(claimSql).bind(ts, p.id, ts - 12 * 3600))) : [];
  const queue = [];
  for (let i = 0; i < chosen.length; i++) {
    if (!claims[i]?.meta?.changes) continue;
    const { p, own } = chosen[i];
    const mail = await mailFor(env, p, own);
    queue.push({ id: p.id, previous: p.digest_sent_at ?? null, mail: { from, to: p.email, subject: mail.subject, html: mail.html, text: mail.text, unsubscribe: mail.unsubscribeUrl } });
  }
  let sent = 0;
  let failed = 0;
  for (let i = 0; i < queue.length; i += 100) {
    const chunk = queue.slice(i, i + 100);
    const oks = await deliverBatch(env, chunk.map((q) => q.mail));
    const back = [];
    for (let k = 0; k < chunk.length; k++) {
      if (oks[k]) { sent++; continue; }
      failed++;
      // Refusé : on rend la place, la passe de demain réessaiera.
      back.push(env.DB.prepare("UPDATE photographers SET digest_sent_at = ? WHERE id = ? AND digest_sent_at = ?").bind(chunk[k].previous, chunk[k].id, ts));
    }
    if (back.length) await env.DB.batch(back);
  }
  if (failed && !sent) return { sent: 0, failed, reason: "error" };
  await setSetting(env, "digest_last_run", ts);
  return { sent, failed, entries: entries.length };
}

/* ---------- Propriétaire : /api/owner/digest[/…] ---------- */

async function ownerState(env, period = "last") {
  const settings = await digestSettings(env);
  const ts = now();
  const since = periodStart(period, settings.lastRun, ts) ?? periodStart("last", settings.lastRun, ts);
  const pending = await entriesSince(env, since);
  const counts = await env.DB.prepare(
    "SELECT SUM(CASE WHEN digest_opt_out = 0 AND email != '' THEN 1 ELSE 0 END) AS on_list, SUM(CASE WHEN digest_opt_out = 1 THEN 1 ELSE 0 END) AS opted_out FROM photographers"
  ).first();
  const nextAt = settings.everyDays ? (settings.lastRun ? settings.lastRun + settings.everyDays * DAY : ts) : null;
  return {
    everyDays: settings.everyDays,
    always: settings.always,
    lastRunAt: settings.lastRun,
    nextAt,
    period: String(period || "last"),
    sinceAt: since,
    pending: pending.map((e) => ({ id: e.id, title: e.title_fr, publishedAt: e.published_at })),
    recipients: counts?.on_list || 0,
    optedOut: counts?.opted_out || 0,
  };
}

export async function handleDigestOwner(request, env, owner, parts) {
  const method = request.method;
  const body = method === "POST" ? await request.json().catch(() => ({})) : {};
  // Période : ?since= (lecture) ou { since } (aperçu, test, envoi).
  const period = method === "GET" ? new URL(request.url).searchParams.get("since") || "last" : String(body.since ?? "last");
  const settings = await digestSettings(env);
  const since = periodStart(period, settings.lastRun);
  if (since === null) return fail(400, "Période invalide");
  if (parts.length === 0 && method === "GET") return json(await ownerState(env, period));
  if (parts.length === 0 && method === "POST") {
    if (body.everyDays !== undefined) {
      const every = Number(body.everyDays);
      if (!EVERY_CHOICES.includes(every)) return fail(400, "Rythme inconnu");
      await setSetting(env, "digest_every_days", every);
    }
    if (body.always !== undefined) await setSetting(env, "digest_always", body.always === true ? "1" : "0");
    return json(await ownerState(env, period));
  }
  // Aperçu (dans la langue choisie) et e-mail de test à la propriétaire.
  if (parts[0] === "preview" && parts.length === 1 && method === "POST") {
    const entries = await entriesSince(env, since);
    const mail = await mailFor(env, { ...owner, ui_language: langOf(body.lang) }, entries);
    return json({ subject: mail.subject, html: mail.html, count: entries.length });
  }
  if (parts[0] === "test" && parts.length === 1 && method === "POST") {
    const entries = await entriesSince(env, since);
    const mail = await mailFor(env, { ...owner, ui_language: langOf(body.lang || owner.ui_language) }, entries);
    const ok = await deliver(env, { from: env.RESEND_FROM || "Holypixx <alertes@holypixx.com>", to: owner.email, subject: `[Test] ${mail.subject}`, html: mail.html, text: mail.text });
    return json({ ok, to: owner.email });
  }
  if (parts[0] === "send" && parts.length === 1 && method === "POST") {
    const result = await runDigest(env, { force: true, since });
    return json({ ...result, ...(await ownerState(env, period)) });
  }
  return fail(404, "Route inconnue");
}

/* ---------- Désinscription : /api/public/digest/unsubscribe?t=… ---------- */

const UNSUB_PAGE = {
  fr: { ask: "Ne plus recevoir le récap ?", askText: "Vous ne recevrez plus l'e-mail des nouveautés Holypixx. Vous pourrez le réactiver à tout moment dans Paramètres.", button: "Me désinscrire",
    done: "C'est noté", doneText: "Vous ne recevrez plus le récap des nouveautés Holypixx. Vous pouvez le réactiver à tout moment dans Paramètres." },
  en: { ask: "Stop receiving the updates?", askText: "You will no longer receive the Holypixx updates email. You can turn it back on at any time in Settings.", button: "Unsubscribe",
    done: "Done", doneText: "You will no longer receive the Holypixx updates. You can turn them back on at any time in Settings." },
  nl: { ask: "Het overzicht niet meer ontvangen?", askText: "Je ontvangt de e-mail met Holypixx-nieuwigheden niet meer. Je kunt hem op elk moment weer aanzetten in Instellingen.", button: "Uitschrijven",
    done: "Genoteerd", doneText: "Je ontvangt de Holypixx-updates niet meer. Je kunt ze op elk moment weer aanzetten in Instellingen." },
};

function unsubPage(lang, title, inner) {
  return new Response(`<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title></head>
<body style="margin:0;background:${C.page};font-family:${SANS};color:${C.text};"><main style="max-width:30rem;margin:12vh auto;padding:32px 28px;background:#fff;border-radius:18px;">
<p style="margin:0 0 8px;font-weight:700;color:${C.accent};">Holypixx</p><h1 style="margin:0 0 12px;font-size:24px;color:${C.ink};">${esc(title)}</h1>${inner}</main></body></html>`,
  { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

// GET : une page à confirmer (les antivirus qui ouvrent les liens ne
// désinscrivent personne par erreur). POST : le bouton de cette page, ou la
// désinscription en un clic des messageries (en-tête List-Unsubscribe-Post).
export async function handleDigestPublic(request, env, path) {
  if (path !== "/api/public/digest/unsubscribe" || !["GET", "POST"].includes(request.method)) return fail(404, "Route inconnue");
  const token = new URL(request.url).searchParams.get("t") || "";
  const payload = await verifyToken(env.TOKEN_SECRET, token);
  if (!payload || payload.k !== "digest" || !payload.p) return fail(400, "Lien invalide ou expiré");
  const p = await env.DB.prepare("SELECT ui_language FROM photographers WHERE id = ?").bind(payload.p).first();
  if (!p) return fail(400, "Lien invalide ou expiré");
  const l = langOf(p.ui_language);
  const t = UNSUB_PAGE[l];
  if (request.method === "POST") {
    await env.DB.prepare("UPDATE photographers SET digest_opt_out = 1 WHERE id = ?").bind(payload.p).run();
    return unsubPage(l, t.done, `<p style="margin:0;line-height:1.6;">${esc(t.doneText)}</p>`);
  }
  return unsubPage(l, t.ask, `<p style="margin:0 0 20px;line-height:1.6;">${esc(t.askText)}</p><form method="post"><button type="submit" style="padding:12px 24px;border:0;border-radius:999px;background:${C.accent};color:#fff;font:600 15px ${SANS};cursor:pointer;">${esc(t.button)}</button></form>`);
}

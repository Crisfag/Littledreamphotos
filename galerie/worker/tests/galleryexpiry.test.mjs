// Prolonger une galerie : nouvelle date d'expiration (ou aucune) après
// coup, rappels J-7 / J-2 relancés pour la nouvelle date, galerie expirée
// rouverte (dans la limite de la formule), client prévenu par e-mail.
// Contre un `wrangler dev --local` (D1 et R2 émulés localement).
//
//   npm run dev:local
//   node tests/galleryexpiry.test.mjs

import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildGalleryExtendedEmail } from "../src/notify.js";

const BASE = process.env.BASE || "http://127.0.0.1:8788";
const RUN = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const WORKER_ROOT = fileURLToPath(new URL("..", import.meta.url));
const DAY = 86400;
const nowSec = () => Math.floor(Date.now() / 1000);

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined ? "  — " + detail : ""}`);
}
// Lecture et écriture directes dans la base locale (comme api.test.mjs) ;
// le serveur local ferme ses connexions ensuite : on attend qu'il réponde.
async function sql(command) {
  const out = execFileSync("npx", ["wrangler", "d1", "execute", "galerie-protegee", "--local", "--json", "--command", command], { cwd: WORKER_ROOT, stdio: "pipe" }).toString();
  for (let i = 0; i < 20; i++) {
    try {
      if ((await fetch(`${BASE}/health`, { headers: { connection: "close" } })).ok) break;
    } catch { /* pas encore prêt */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  return JSON.parse(out.slice(out.indexOf("[")))[0].results;
}

const EMAIL = `expiration-${RUN}@test.invalid`;
const signup = await fetch(`${BASE}/api/auth/signup`, {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ email: EMAIL, password: "mot-de-passe-de-test-1234", studioName: "Studio expiration" }),
});
const { token } = await signup.json();
const admin = (method, path, body) => fetch(BASE + path, {
  method, headers: { connection: "close", authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
  body: body ? JSON.stringify(body) : undefined,
});
const create = async (slug, expiresAt, extra = {}) => (await admin("POST", "/api/admin/galleries", {
  slug, title: "Séance " + slug, password: "mot-de-passe-solide", clientEmail: "cliente@example.com", clientName: "Léa Martin", expiresAt, ...extra,
})).status;
const extend = (slug, body) => admin("POST", `/api/admin/galleries/${slug}/expiry`, body);
const expiresOf = async (slug) => (await (await admin("GET", `/api/admin/galleries/${slug}`)).json()).gallery.expires_at;
const clientLogin = (slug) => fetch(`${BASE}/api/gallery/${slug}/login`, {
  method: "POST", headers: { connection: "close", "content-type": "application/json" }, body: JSON.stringify({ password: "mot-de-passe-solide" }),
});

/* ---------- Prolonger ---------- */

const soon = `exp-${RUN}-bientot`;
check("galerie créée avec une expiration dans 3 jours", (await create(soon, nowSec() + 3 * DAY)) === 201);
const gid = (await sql(`SELECT id FROM galleries WHERE slug = '${soon}'`))[0].id;
await sql(`INSERT INTO reminders_sent (gallery_id, kind, sent_at) VALUES ('${gid}', 'client_j7', ${nowSec()}), ('${gid}', 'storage_purge_notice:1', ${nowSec()})`);

const later = nowSec() + 30 * DAY;
let res = await extend(soon, { expiresAt: later, notify: true, note: "Prenez votre temps !" });
let body = await res.json();
check("prolongée de 30 jours : nouvelle date enregistrée", res.ok && body.expiresAt === later && (await expiresOf(soon)) === later, JSON.stringify(body));
check("le client est prévenu (adresse renseignée)", body.notified === true && body.reopened === false);
const kinds = (await sql(`SELECT kind FROM reminders_sent WHERE gallery_id = '${gid}'`)).map((r) => r.kind);
check("rappel J-7 déjà parti : effacé, il repartira pour la nouvelle date", !kinds.includes("client_j7") && kinds.includes("storage_purge_notice:1"), kinds.join(","));

res = await extend(soon, { expiresAt: null });
body = await res.json();
check("sans date d'expiration : la galerie reste ouverte sans limite", res.ok && body.expiresAt === null && (await expiresOf(soon)) === null && body.notified === false);

/* ---------- Dates refusées ---------- */

res = await extend(soon, { expiresAt: nowSec() - DAY });
check("date passée refusée", res.status === 400 && /à venir/.test((await res.json()).error));
res = await extend(soon, { expiresAt: nowSec() + 6 * 366 * DAY });
check("plus de 5 ans refusé", res.status === 400);
res = await extend(soon, { expiresAt: "demain" });
check("date illisible refusée", res.status === 400);
res = await extend(`inconnue-${RUN}`, { expiresAt: later });
check("galerie d'un autre ou inconnue : introuvable", res.status === 404);

/* ---------- Galerie expirée, rouverte ---------- */

const gone = `exp-${RUN}-expiree`;
await create(gone, nowSec() - 60);
check("galerie expirée : le client ne peut plus l'ouvrir", !(await clientLogin(gone)).ok);
res = await extend(gone, { expiresAt: nowSec() + 14 * DAY });
body = await res.json();
check("rouverte pour 14 jours", res.ok && body.reopened === true);
check("le client l'ouvre à nouveau", (await clientLogin(gone)).ok);

// Formule Découverte : 3 galeries actives au plus. Une galerie expirée ne
// compte pas ; la rouvrir la fait compter à nouveau.
await sql(`UPDATE photographers SET plan = 'decouverte', plan_status = 'active' WHERE email = '${EMAIL}'`);
const full = `exp-${RUN}-pleine`;
await sql(`UPDATE galleries SET expires_at = ${nowSec() - 60} WHERE slug = '${gone}'`);
await create(`exp-${RUN}-a`, nowSec() + 10 * DAY);
await create(`exp-${RUN}-b`, nowSec() + 10 * DAY);
const active = (await sql(`SELECT COUNT(*) AS n FROM galleries g JOIN photographers p ON p.id = g.photographer_id WHERE p.email = '${EMAIL}' AND (g.expires_at IS NULL OR g.expires_at > ${nowSec()})`))[0].n;
res = await extend(gone, { expiresAt: nowSec() + 14 * DAY });
check("formule pleine : rouvrir une galerie expirée est refusé, avec la raison", active >= 3 && res.status === 402 && /galeries actives/.test((await res.json()).error), `actives ${active}`);
res = await extend(`exp-${RUN}-a`, { expiresAt: nowSec() + 40 * DAY });
check("formule pleine : prolonger une galerie encore active reste possible", res.ok);
void full;

/* ---------- E-mail au client, dans sa langue ---------- */

const p = { studioName: "Studio Lumen", galleryTitle: "Martin family", clientName: "Emma Martin", galleryUrl: "https://x.test/g", expiresAt: Date.UTC(2027, 0, 15, 22) / 1000, note: "" };
const fr = buildGalleryExtendedEmail({ ...p, lang: "fr" });
const en = buildGalleryExtendedEmail({ ...p, lang: "en" });
const nl = buildGalleryExtendedEmail({ ...p, lang: "nl" });
check("e-mail en français : nouvelle date", /prolongée/.test(fr.subject) && fr.text.includes("15 janvier 2027"), fr.text.split("\n")[0]);
check("e-mail en anglais", /extended/.test(en.subject) && en.text.includes("15 January 2027") && !/votre|galerie/i.test(en.text), en.subject);
check("e-mail en néerlandais (je)", /verlengd/.test(nl.subject) && nl.text.includes("15 januari 2027") && /\bje\b/.test(nl.text), nl.subject);
check("sans date : « sans date limite »", /sans date limite/.test(buildGalleryExtendedEmail({ ...p, expiresAt: null, lang: "fr" }).text));
check("le mot du photographe est échappé", buildGalleryExtendedEmail({ ...p, note: "<b>merci</b>", lang: "fr" }).html.includes("&lt;b&gt;merci"));

const failed = checks.filter((c) => !c.ok).length;
console.log(`\n${checks.length} vérifications, ${failed ? failed + " en échec" : "toutes passent"}.`);
process.exit(failed ? 1 : 0);

// Catalogues du studio : robes de grossesse, accessoires nouveau-né,
// décors, fonds… Le photographe les prépare une fois (photo, nom, petite
// note), en propose d'office avec une formule, et les joint aux infos de
// séance envoyées au client. Le client les parcourt sur une page à lui
// (catalogue.html?t=…), coche ce qui lui plaît, ajoute un mot (taille,
// préférence) et envoie : ses choix arrivent dans le suivi de la séance, et
// le photographe reçoit un e-mail.
//
//   /api/admin/booking/catalogs                 GET liste, POST créer
//   /api/admin/booking/catalogs/:id             POST modifier, DELETE supprimer
//   /api/admin/booking/catalogs/:id/items       POST ajouter un article
//   /api/admin/booking/catalogs/:id/items/:item POST modifier, DELETE retirer
//   /api/admin/booking/catalogs/:id/order       POST { ids } : nouvel ordre
//   /api/admin/booking/catalog-images           PUT (WebP) → { imageId }
//   /api/admin/booking/catalog-images/:image    GET (aperçu)
//   /api/booking-catalog/:token                 GET (page du client), POST { picks, note }
//   /api/booking-catalog/:token/images/:image   GET

import { json, fail } from "./http.js";
import { randomBytes, b64url } from "./auth.js";
import { cleanLine, cleanText, displayName } from "./portfolio.js";
import { sendCatalogPicks } from "./notify.js";
import { formatSlot } from "./booking.js";

export const MAX_CATALOGS = 40;
export const MAX_CATALOG_ITEMS = 150;
const MAX_IMAGE_BYTES = 1536 * 1024;
const MAX_PICKS = 60;
export const CATALOG_ID_RE = /^bkc_[A-Za-z0-9_-]{6,24}$/;
const ITEM_ID_RE = /^bci_[A-Za-z0-9_-]{6,24}$/;
const IMAGE_ID_RE = /^cti_[A-Za-z0-9_-]{8,24}$/;
export const CATALOG_TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;

function now() {
  return Math.floor(Date.now() / 1000);
}

function newId(prefix) {
  return `${prefix}_${b64url(randomBytes(9))}`;
}

export function catalogToken() {
  return b64url(randomBytes(18));
}

function imageKey(photographerId, imageId) {
  return `catalog/${photographerId}/${imageId}.webp`;
}

function isWebp(bytes) {
  return bytes.length > 12 &&
    String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP";
}

// « bkc_a,bkc_b » ou ["bkc_a", …] → ids valides, sans doublon.
export function catalogIdList(value) {
  const raw = Array.isArray(value) ? value : String(value || "").split(",");
  return [...new Set(raw.map((v) => String(v || "").trim()).filter((v) => CATALOG_ID_RE.test(v)))].slice(0, 10);
}

// Les ids donnés qui existent bien chez ce photographe.
export async function ownedCatalogIds(env, photographerId, ids) {
  const list = catalogIdList(ids);
  if (!list.length) return [];
  const { results } = await env.DB.prepare(
    `SELECT id FROM booking_catalogs WHERE photographer_id = ? AND id IN (${list.map(() => "?").join(",")})`
  ).bind(photographerId, ...list).all();
  const found = new Set((results || []).map((r) => r.id));
  return list.filter((id) => found.has(id));
}

export function catalogUrl(env, token) {
  const site = (env.PUBLIC_SITE_ORIGIN || "https://www.holypixx.com").replace(/\/+$/, "");
  return `${site}/catalogue.html?t=${encodeURIComponent(token)}`;
}

export function readPicks(raw) {
  try {
    const list = JSON.parse(raw || "[]");
    return Array.isArray(list) ? list.filter((p) => p && p.title).map((p) => ({ id: String(p.id || ""), title: String(p.title), catalog: String(p.catalog || "") })) : [];
  } catch {
    return [];
  }
}

/* ---------- Lecture ---------- */

async function catalogsOf(env, photographerId) {
  const [{ results: catalogs }, { results: items }] = await Promise.all([
    env.DB.prepare("SELECT * FROM booking_catalogs WHERE photographer_id = ? ORDER BY title COLLATE NOCASE ASC").bind(photographerId).all(),
    env.DB.prepare("SELECT * FROM booking_catalog_items WHERE photographer_id = ? ORDER BY position ASC, created_at ASC").bind(photographerId).all(),
  ]);
  return (catalogs || []).map((c) => ({
    id: c.id,
    title: c.title,
    intro: c.intro,
    updatedAt: c.updated_at,
    items: (items || []).filter((i) => i.catalog_id === c.id).map((i) => ({ id: i.id, title: i.title, note: i.note, imageId: i.image_id })),
  }));
}

export async function catalogsForAdmin(env, photographerId) {
  return catalogsOf(env, photographerId);
}

/* ---------- Espace photographe ---------- */

function readCatalog(body) {
  const title = cleanLine(body.title, 80);
  if (!title) return { error: "Donnez un nom au catalogue (ex. Robes de grossesse)" };
  return { catalog: { title, intro: cleanText(body.intro, 1500) } };
}

function readItem(body) {
  const title = cleanLine(body.title, 100);
  if (!title) return { error: "Donnez un nom à l'article" };
  const imageId = String(body.imageId || "");
  if (imageId && !IMAGE_ID_RE.test(imageId)) return { error: "Image introuvable" };
  return { item: { title, note: cleanText(body.note, 400), imageId } };
}

async function imageExists(env, photographerId, imageId) {
  return !imageId || Boolean(await env.TILES.head(imageKey(photographerId, imageId)));
}

async function releaseImage(env, photographerId, imageId) {
  if (!imageId || !IMAGE_ID_RE.test(imageId)) return;
  const used = await env.DB.prepare("SELECT id FROM booking_catalog_items WHERE photographer_id = ? AND image_id = ? LIMIT 1").bind(photographerId, imageId).first();
  if (!used) await env.TILES.delete(imageKey(photographerId, imageId));
}

// PUT catalog-images : l'image WebP préparée par l'outil (1600 px au plus).
// Les images envoyées mais jamais rattachées à un article sont effacées au
// bout d'un jour, à l'envoi suivant.
async function addImage(request, env, photographer) {
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > MAX_IMAGE_BYTES) return fail(413, "Image trop lourde");
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.length) return fail(400, "Image vide");
  if (bytes.length > MAX_IMAGE_BYTES) return fail(413, "Image trop lourde");
  if (!isWebp(bytes)) return fail(400, "Format d'image inattendu");
  const prefix = `catalog/${photographer.id}/`;
  const listed = await env.TILES.list({ prefix, include: ["customMetadata"] });
  const stale = (listed.objects || []).filter((o) => Number(o.customMetadata?.uploaded || 0) < now() - 86400);
  for (const object of stale.slice(0, 50)) {
    const id = object.key.slice(prefix.length).replace(/\.webp$/, "");
    await releaseImage(env, photographer.id, id);
  }
  const id = newId("cti");
  await env.TILES.put(imageKey(photographer.id, id), bytes, {
    httpMetadata: { contentType: "image/webp" },
    customMetadata: { uploaded: String(now()) },
  });
  return json({ imageId: id, bytes: bytes.length }, { status: 201 });
}

async function serveImage(env, photographerId, imageId, cacheControl) {
  if (!IMAGE_ID_RE.test(imageId)) return fail(404, "Image introuvable");
  const object = await env.TILES.get(imageKey(photographerId, imageId));
  if (!object) return fail(404, "Image introuvable");
  return new Response(object.body, { headers: { "content-type": "image/webp", "cache-control": cacheControl } });
}

async function ownedCatalog(env, photographerId, id) {
  if (!CATALOG_ID_RE.test(id)) return null;
  return env.DB.prepare("SELECT * FROM booking_catalogs WHERE id = ? AND photographer_id = ?").bind(id, photographerId).first();
}

// parts : ce qui suit /api/admin/booking (catalogs…, catalog-images…).
// Renvoie null si la route n'est pas un catalogue.
export async function handleCatalogAdmin(request, env, photographer, parts, body, done) {
  const method = request.method;
  const ts = now();
  if (parts[0] === "catalog-images") {
    if (parts.length === 1 && method === "PUT") return addImage(request, env, photographer);
    if (parts.length === 2 && method === "GET") return serveImage(env, photographer.id, decodeURIComponent(parts[1]), "private, max-age=300");
    return fail(404, "Route inconnue");
  }
  if (parts[0] !== "catalogs") return null;
  if (parts.length === 1 && method === "GET") return json({ catalogs: await catalogsOf(env, photographer.id) });

  if (parts.length === 1 && method === "POST") {
    const { catalog, error } = readCatalog(body);
    if (error) return fail(400, error);
    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM booking_catalogs WHERE photographer_id = ?").bind(photographer.id).first();
    if ((count?.n || 0) >= MAX_CATALOGS) return fail(409, `${MAX_CATALOGS} catalogues au plus`);
    const id = newId("bkc");
    await env.DB.prepare("INSERT INTO booking_catalogs (id, photographer_id, title, intro, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(id, photographer.id, catalog.title, catalog.intro, ts, ts).run();
    return done({ catalogId: id }, 201);
  }

  const catalogRow = await ownedCatalog(env, photographer.id, decodeURIComponent(parts[1] || ""));
  if (!catalogRow) return fail(404, "Catalogue introuvable");

  if (parts.length === 2 && method === "POST") {
    const { catalog, error } = readCatalog(body);
    if (error) return fail(400, error);
    await env.DB.prepare("UPDATE booking_catalogs SET title = ?, intro = ?, updated_at = ? WHERE id = ?").bind(catalog.title, catalog.intro, ts, catalogRow.id).run();
    return done({});
  }
  if (parts.length === 2 && method === "DELETE") {
    const { results: items } = await env.DB.prepare("SELECT image_id FROM booking_catalog_items WHERE catalog_id = ?").bind(catalogRow.id).all();
    await env.DB.batch([
      env.DB.prepare("DELETE FROM booking_catalog_items WHERE catalog_id = ?").bind(catalogRow.id),
      env.DB.prepare("DELETE FROM booking_catalogs WHERE id = ?").bind(catalogRow.id),
    ]);
    for (const item of items || []) await releaseImage(env, photographer.id, item.image_id);
    // Plus proposé avec les formules.
    const { results: offers } = await env.DB.prepare("SELECT id, catalog_ids FROM booking_offers WHERE photographer_id = ? AND catalog_ids LIKE ?")
      .bind(photographer.id, `%${catalogRow.id}%`).all();
    for (const o of offers || []) {
      const left = catalogIdList(o.catalog_ids).filter((id) => id !== catalogRow.id).join(",");
      await env.DB.prepare("UPDATE booking_offers SET catalog_ids = ? WHERE id = ?").bind(left, o.id).run();
    }
    return done({});
  }
  if (parts[2] === "order" && parts.length === 3 && method === "POST") {
    const ids = (Array.isArray(body.ids) ? body.ids : []).map(String).filter((id) => ITEM_ID_RE.test(id)).slice(0, MAX_CATALOG_ITEMS);
    await env.DB.batch(ids.map((id, i) => env.DB.prepare("UPDATE booking_catalog_items SET position = ? WHERE id = ? AND catalog_id = ?").bind(i, id, catalogRow.id)));
    return done({});
  }
  if (parts[2] === "items" && parts.length === 3 && method === "POST") {
    const { item, error } = readItem(body);
    if (error) return fail(400, error);
    if (!(await imageExists(env, photographer.id, item.imageId))) return fail(400, "Image introuvable : renvoyez-la");
    const count = await env.DB.prepare("SELECT COUNT(*) AS n, COALESCE(MAX(position), -1) AS last FROM booking_catalog_items WHERE catalog_id = ?").bind(catalogRow.id).first();
    if ((count?.n || 0) >= MAX_CATALOG_ITEMS) return fail(409, `${MAX_CATALOG_ITEMS} articles au plus par catalogue`);
    const id = newId("bci");
    await env.DB.prepare(
      "INSERT INTO booking_catalog_items (id, catalog_id, photographer_id, title, note, image_id, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
    ).bind(id, catalogRow.id, photographer.id, item.title, item.note, item.imageId, (count?.last ?? -1) + 1, ts).run();
    await env.DB.prepare("UPDATE booking_catalogs SET updated_at = ? WHERE id = ?").bind(ts, catalogRow.id).run();
    return done({ itemId: id }, 201);
  }
  if (parts[2] === "items" && parts[3] && parts.length === 4) {
    const itemId = decodeURIComponent(parts[3]);
    const row = ITEM_ID_RE.test(itemId)
      ? await env.DB.prepare("SELECT * FROM booking_catalog_items WHERE id = ? AND catalog_id = ?").bind(itemId, catalogRow.id).first()
      : null;
    if (!row) return fail(404, "Article introuvable");
    if (method === "DELETE") {
      await env.DB.prepare("DELETE FROM booking_catalog_items WHERE id = ?").bind(row.id).run();
      await releaseImage(env, photographer.id, row.image_id);
      return done({});
    }
    if (method === "POST") {
      const { item, error } = readItem(body);
      if (error) return fail(400, error);
      if (!(await imageExists(env, photographer.id, item.imageId))) return fail(400, "Image introuvable : renvoyez-la");
      await env.DB.prepare("UPDATE booking_catalog_items SET title = ?, note = ?, image_id = ? WHERE id = ?").bind(item.title, item.note, item.imageId, row.id).run();
      if (row.image_id !== item.imageId) await releaseImage(env, photographer.id, row.image_id);
      return done({});
    }
  }
  return fail(404, "Route inconnue");
}

/* ---------- Page du client ---------- */

async function bookingByToken(env, token) {
  if (!CATALOG_TOKEN_RE.test(token)) return null;
  return env.DB.prepare("SELECT * FROM bookings WHERE catalog_token = ? AND status = 'confirmed'").bind(token).first();
}

export async function handleCatalogPublic(request, env, path) {
  const parts = path.split("/").filter(Boolean); // api, booking-catalog, token, …
  const token = decodeURIComponent(parts[2] || "");
  const booking = await bookingByToken(env, token);
  const gone = fail(404, "Ce lien n'est plus valable : demandez-en un nouveau au studio.");
  if (!booking) return gone;
  const ids = catalogIdList(booking.catalog_ids);

  if (parts[3] === "images" && parts[4] && parts.length === 5 && request.method === "GET") {
    // Seulement les images des catalogues envoyés à ce client.
    const imageId = decodeURIComponent(parts[4]);
    if (!ids.length || !IMAGE_ID_RE.test(imageId)) return fail(404, "Image introuvable");
    const used = await env.DB.prepare(
      `SELECT id FROM booking_catalog_items WHERE image_id = ? AND photographer_id = ? AND catalog_id IN (${ids.map(() => "?").join(",")}) LIMIT 1`
    ).bind(imageId, booking.photographer_id, ...ids).first();
    if (!used) return fail(404, "Image introuvable");
    return serveImage(env, booking.photographer_id, imageId, "private, max-age=3600");
  }

  const all = (await catalogsOf(env, booking.photographer_id)).filter((c) => ids.includes(c.id));
  const catalogs = ids.map((id) => all.find((c) => c.id === id)).filter(Boolean);
  if (!catalogs.length) return gone;

  if (parts.length === 3 && request.method === "GET") {
    const [photographer, portfolio] = await Promise.all([
      env.DB.prepare("SELECT * FROM photographers WHERE id = ?").bind(booking.photographer_id).first(),
      env.DB.prepare("SELECT * FROM portfolios WHERE photographer_id = ?").bind(booking.photographer_id).first(),
    ]);
    return json({
      studioName: displayName(portfolio || photographer || {}),
      clientName: booking.client_name,
      offerTitle: booking.offer_title,
      startsAt: booking.starts_at,
      lang: booking.lang || "",
      catalogs: catalogs.map((c) => ({ id: c.id, title: c.title, intro: c.intro, items: c.items.map((i) => ({ id: i.id, title: i.title, note: i.note, imageId: i.imageId })) })),
      picks: readPicks(booking.catalog_picks).map((p) => p.id),
      note: booking.catalog_note || "",
      pickedAt: booking.catalog_picked_at || null,
      // Plus de choix une fois la séance passée.
      open: booking.starts_at > now(),
    });
  }

  if (parts.length === 3 && request.method === "POST") {
    if (booking.starts_at <= now()) return fail(409, "La séance est passée : vos choix ne peuvent plus être modifiés.");
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return fail(400, "Requête invalide");
    const wanted = new Set((Array.isArray(body.picks) ? body.picks : []).map(String));
    const picks = [];
    for (const c of catalogs) {
      for (const item of c.items) if (wanted.has(item.id)) picks.push({ id: item.id, title: item.title, catalog: c.title });
    }
    if (picks.length > MAX_PICKS) return fail(400, `${MAX_PICKS} choix au plus`);
    const note = cleanText(body.note, 1000);
    if (!picks.length && !note) return fail(400, "Cochez au moins un article, ou écrivez un mot au studio.");
    const first = !booking.catalog_picked_at;
    await env.DB.prepare("UPDATE bookings SET catalog_picks = ?, catalog_note = ?, catalog_picked_at = ? WHERE id = ?")
      .bind(JSON.stringify(picks), note, now(), booking.id).run();
    // Le photographe est prévenu (dans la langue de son espace) ; une
    // retouche dans les dix minutes ne renvoie pas d'e-mail.
    if (!first && now() - booking.catalog_picked_at < 600) return json({ ok: true, picks: picks.map((p) => p.id), pickedAt: now() });
    try {
      const photographer = await env.DB.prepare("SELECT email, ui_language FROM photographers WHERE id = ?").bind(booking.photographer_id).first();
      const admin = String(env.ADMIN_URL || "").replace(/\/+$/, "");
      await sendCatalogPicks(env, {
        to: photographer?.email || "",
        replyTo: booking.client_email,
        lang: photographer?.ui_language || "fr",
        clientName: booking.client_name,
        offerTitle: booking.offer_title,
        when: formatSlot(booking.starts_at, photographer?.ui_language || "fr"),
        picks,
        note,
        updated: !first,
        adminUrl: admin ? `${admin}/#/reservations` : "",
      });
    } catch (err) {
      console.error("Catalogue : e-mail au photographe impossible :", err);
    }
    return json({ ok: true, picks: picks.map((p) => p.id), pickedAt: now() });
  }
  return fail(404, "Route inconnue");
}

// Fichiers R2 des catalogues, effacés avec le compte (privacy.js).
export async function deleteCatalogFiles(env, photographerId) {
  const prefix = `catalog/${photographerId}/`;
  let cursor;
  do {
    const listed = await env.TILES.list({ prefix, cursor });
    const keys = (listed.objects || []).map((o) => o.key);
    if (keys.length) await env.TILES.delete(keys);
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
}

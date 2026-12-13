// Réservations : à l'avance ou en dernière minute, validation, messages, avis.
import { json, fail, body, uid, nowIso, today, addDays, isDay, dayRange, str, int, quote } from "./util.js";
import { requireUser } from "./auth.js";
import { isAvailable, promosOf } from "./items.js";

// Les locations terminées passent en « completed », les demandes jamais traitées en « expired ».
async function housekeeping(env) {
  const t = today();
  await env.DB.batch([
    env.DB.prepare("UPDATE bookings SET status='completed', updated_at=? WHERE status='accepted' AND end_day < ?").bind(nowIso(), t),
    env.DB.prepare("UPDATE bookings SET status='expired', updated_at=? WHERE status='pending' AND start_day < ?").bind(nowIso(), t),
  ]);
}

export async function create(request, env) {
  const user = await requireUser(request, env);
  const b = await body(request);
  const item = await env.DB.prepare("SELECT * FROM items WHERE id = ?").bind(str(b.item_id, 40)).first();
  if (!item || item.status !== "active") fail(404, "not_found");
  if (item.owner_id === user.id) fail(400, "own_item");
  const t = today();
  const start = b.start_day, end = b.end_day || b.start_day;
  if (!isDay(start) || !isDay(end) || end < start || start < t || start > addDays(t, 365)) fail(400, "bad_dates");
  const days = dayRange(start, end).length;
  if (days > 60) fail(400, "too_long");
  const lastMinute = start <= addDays(t, 1);
  if (start === t && !item.last_minute) fail(400, "no_last_minute");
  if (days < item.min_days && !lastMinute) fail(400, "min_days");
  if (!(await isAvailable(env, item.id, start, end))) fail(409, "unavailable");
  const dup = await env.DB.prepare("SELECT 1 FROM bookings WHERE item_id=? AND renter_id=? AND status='pending' AND start_day<=? AND end_day>=?")
    .bind(item.id, user.id, end, start).first();
  if (dup) fail(409, "already_requested");

  const q = quote(item, start, end, await promosOf(env, item.id));
  const id = uid(10), now = nowIso();
  const status = item.instant_book ? "accepted" : "pending";
  const stmts = [env.DB.prepare(
    `INSERT INTO bookings (id, item_id, renter_id, owner_id, start_day, end_day, days, total, discount, deposit, last_minute, status, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).bind(id, item.id, user.id, item.owner_id, start, end, days, q.total, q.discount, q.deposit, lastMinute ? 1 : 0, status, now, now)];
  const msg = str(b.message, 1500);
  if (msg) stmts.push(env.DB.prepare("INSERT INTO messages (id, booking_id, sender_id, body, created_at) VALUES (?,?,?,?,?)").bind(uid(10), id, user.id, msg, now));
  await env.DB.batch(stmts);
  return json({ id, status }, 201);
}

const LIST = `SELECT b.*, i.title AS item_title, i.photos AS item_photos, i.city AS item_city,
  o.name AS owner_name, r.name AS renter_name,
  (SELECT COUNT(*) FROM messages m WHERE m.booking_id = b.id AND m.sender_id != ?1 AND m.read_at IS NULL) AS unread
  FROM bookings b JOIN items i ON i.id = b.item_id JOIN users o ON o.id = b.owner_id JOIN users r ON r.id = b.renter_id`;

function shape(b) {
  let photo = null;
  try { photo = JSON.parse(b.item_photos)[0] || null; } catch {}
  const { item_photos, ...rest } = b;
  return { ...rest, item_photo: photo, owner_name: b.owner_name.split(" ")[0], renter_name: b.renter_name.split(" ")[0] };
}

export async function list(request, env) {
  const user = await requireUser(request, env);
  await housekeeping(env);
  const role = new URL(request.url).searchParams.get("role") === "owner" ? "owner_id" : "renter_id";
  const rows = (await env.DB.prepare(`${LIST} WHERE b.${role} = ?1 ORDER BY
      CASE b.status WHEN 'pending' THEN 0 WHEN 'accepted' THEN 1 ELSE 2 END, b.start_day DESC LIMIT 200`).bind(user.id).all()).results;
  return json({ bookings: rows.map(shape) });
}

async function participant(request, env, id) {
  const user = await requireUser(request, env);
  const b = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(id).first();
  if (!b || (b.owner_id !== user.id && b.renter_id !== user.id)) fail(404, "not_found");
  return { user, b, role: b.owner_id === user.id ? "owner" : "renter" };
}

export async function get(request, env, id) {
  await housekeeping(env);
  const { user, role } = await participant(request, env, id);
  const b = await env.DB.prepare(`${LIST} WHERE b.id = ?2`).bind(user.id, id).first();
  const otherId = role === "owner" ? b.renter_id : b.owner_id;
  const confirmed = ["accepted", "completed"].includes(b.status);
  const [other, messages, myReview, theirReview] = await Promise.all([
    env.DB.prepare("SELECT id, name, city, phone, email FROM users WHERE id = ?").bind(otherId).first(),
    env.DB.prepare("SELECT id, sender_id, body, created_at FROM messages WHERE booking_id = ? ORDER BY created_at").bind(id).all(),
    env.DB.prepare("SELECT rating, comment FROM reviews WHERE booking_id = ? AND author_id = ?").bind(id, user.id).first(),
    env.DB.prepare("SELECT rating, comment FROM reviews WHERE booking_id = ? AND author_id = ?").bind(id, otherId).first(),
  ]);
  await env.DB.prepare("UPDATE messages SET read_at = ? WHERE booking_id = ? AND sender_id != ? AND read_at IS NULL").bind(nowIso(), id, user.id).run();
  return json({
    booking: shape(b), role, today: today(),
    other: { id: other.id, name: other.name, city: other.city, phone: confirmed ? other.phone : null, email: confirmed ? other.email : null },
    messages: messages.results, my_review: myReview, their_review: theirReview,
  });
}

export async function action(request, env, id) {
  const { b, role } = await participant(request, env, id);
  const a = (await body(request)).action;
  const now = nowIso();
  const set = (s) => env.DB.prepare("UPDATE bookings SET status = ?, updated_at = ? WHERE id = ?").bind(s, now, id).run();
  if (a === "accept" || a === "decline") {
    if (role !== "owner" || b.status !== "pending") fail(400, "not_allowed");
    if (a === "decline") { await set("declined"); return json({ status: "declined" }); }
    if (!(await isAvailable(env, b.item_id, b.start_day, b.end_day))) fail(409, "unavailable");
    await set("accepted");
    // Les autres demandes sur les mêmes jours ne peuvent plus aboutir.
    await env.DB.prepare("UPDATE bookings SET status='declined', updated_at=? WHERE item_id=? AND status='pending' AND id != ? AND start_day <= ? AND end_day >= ?")
      .bind(now, b.item_id, id, b.end_day, b.start_day).run();
    return json({ status: "accepted" });
  }
  if (a === "cancel") {
    if (!["pending", "accepted"].includes(b.status)) fail(400, "not_allowed");
    if (b.status === "pending" && role !== "renter") fail(400, "not_allowed");
    await set("cancelled");
    return json({ status: "cancelled" });
  }
  if (a === "complete") {
    if (b.status !== "accepted" || b.start_day > today()) fail(400, "not_allowed");
    await set("completed");
    return json({ status: "completed" });
  }
  fail(400, "bad_action");
}

export async function message(request, env, id) {
  const { user, b } = await participant(request, env, id);
  const text = str((await body(request)).body, 1500);
  if (!text) fail(400, "empty");
  const recent = await env.DB.prepare("SELECT COUNT(*) n FROM messages WHERE sender_id = ? AND created_at > ?")
    .bind(user.id, new Date(Date.now() - 60000).toISOString()).first();
  if (recent.n >= 10) fail(429, "slow_down");
  await env.DB.prepare("INSERT INTO messages (id, booking_id, sender_id, body, created_at) VALUES (?,?,?,?,?)").bind(uid(10), b.id, user.id, text, nowIso()).run();
  return json({ ok: true }, 201);
}

export async function review(request, env, id) {
  const { user, b, role } = await participant(request, env, id);
  if (b.status !== "completed") fail(400, "not_completed");
  const v = await body(request);
  const rating = int(v.rating, 1, 5, 0);
  if (!rating) fail(400, "bad_rating");
  const target = role === "owner" ? b.renter_id : b.owner_id;
  const res = await env.DB.prepare(
    "INSERT OR IGNORE INTO reviews (id, booking_id, item_id, author_id, target_id, rating, comment, created_at) VALUES (?,?,?,?,?,?,?,?)"
  ).bind(uid(10), id, b.item_id, user.id, target, rating, str(v.comment, 1000), nowIso()).run();
  if (!res.meta.changes) fail(409, "already_reviewed");
  return json({ ok: true }, 201);
}

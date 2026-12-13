// Comptes et sessions : mot de passe dérivé par PBKDF2, session en cookie HttpOnly.
import { json, fail, body, uid, nowIso, str } from "./util.js";

const COOKIE = "lk_session";
const SESSION_DAYS = 60;

async function hash(password, saltHex) {
  const salt = Uint8Array.from(saltHex.match(/../g).map((h) => parseInt(h, 16)));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" }, key, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

function cookie(token, maxAge) {
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

export async function currentUser(request, env) {
  const m = (request.headers.get("cookie") || "").match(new RegExp(`${COOKIE}=([a-z0-9]+)`));
  if (!m) return null;
  return env.DB.prepare(
    `SELECT u.id, u.email, u.name, u.city, u.postal_code, u.phone, u.bio, u.lang, u.created_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token = ? AND s.expires_at > ?`
  ).bind(m[1], nowIso()).first();
}

export async function requireUser(request, env) {
  const u = await currentUser(request, env);
  if (!u) fail(401, "login_required");
  return u;
}

async function openSession(env, userId) {
  const token = uid(24);
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  await env.DB.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)").bind(token, userId, expires).run();
  return cookie(token, SESSION_DAYS * 86400);
}

const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

export async function signup(request, env) {
  const b = await body(request);
  const email = str(b.email, 160).toLowerCase();
  const password = typeof b.password === "string" ? b.password : "";
  const name = str(b.name, 60);
  if (!emailOk(email)) fail(400, "bad_email");
  if (password.length < 8) fail(400, "weak_password");
  if (!name) fail(400, "name_required");
  if (await env.DB.prepare("SELECT 1 FROM users WHERE email = ?").bind(email).first()) fail(409, "email_taken");
  const salt = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, "0")).join("");
  const id = uid();
  await env.DB.prepare(
    "INSERT INTO users (id, email, pass_hash, pass_salt, name, city, postal_code, lang, created_at) VALUES (?,?,?,?,?,?,?,?,?)"
  ).bind(id, email, await hash(password, salt), salt, name, str(b.city, 60), str(b.postal_code, 4),
    ["fr", "nl", "en"].includes(b.lang) ? b.lang : "fr", nowIso()).run();
  return json({ ok: true }, 201, { "set-cookie": await openSession(env, id) });
}

export async function login(request, env) {
  const b = await body(request);
  const email = str(b.email, 160).toLowerCase();
  const u = await env.DB.prepare("SELECT id, pass_hash, pass_salt FROM users WHERE email = ?").bind(email).first();
  if (!u || !safeEqual(await hash(String(b.password || ""), u.pass_salt), u.pass_hash)) fail(401, "bad_credentials");
  await env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND expires_at < ?").bind(u.id, nowIso()).run();
  return json({ ok: true }, 200, { "set-cookie": await openSession(env, u.id) });
}

export async function logout(request, env) {
  const m = (request.headers.get("cookie") || "").match(new RegExp(`${COOKIE}=([a-z0-9]+)`));
  if (m) await env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(m[1]).run();
  return json({ ok: true }, 200, { "set-cookie": cookie("", 0) });
}

export async function me(request, env) {
  const u = await currentUser(request, env);
  if (!u) return json({ user: null });
  const [pending, unread] = await Promise.all([
    env.DB.prepare("SELECT COUNT(*) n FROM bookings WHERE owner_id = ? AND status = 'pending'").bind(u.id).first(),
    env.DB.prepare(
      `SELECT COUNT(*) n FROM messages m JOIN bookings b ON b.id = m.booking_id
        WHERE (b.owner_id = ?1 OR b.renter_id = ?1) AND m.sender_id != ?1 AND m.read_at IS NULL`
    ).bind(u.id).first(),
  ]);
  return json({ user: u, pending: pending.n, unread: unread.n });
}

export async function updateMe(request, env) {
  const u = await requireUser(request, env);
  const b = await body(request);
  const name = str(b.name, 60) || u.name;
  await env.DB.prepare("UPDATE users SET name=?, city=?, postal_code=?, phone=?, bio=?, lang=? WHERE id=?")
    .bind(name, str(b.city, 60), str(b.postal_code, 4), str(b.phone, 30), str(b.bio, 600),
      ["fr", "nl", "en"].includes(b.lang) ? b.lang : u.lang, u.id).run();
  return json({ ok: true });
}

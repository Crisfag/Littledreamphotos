// Lokalo — Worker unique : API sous /api, photos sous /photos, site statique (public/) pour le reste.
import { json, HttpError } from "./util.js";
import * as auth from "./auth.js";
import * as items from "./items.js";
import * as bookings from "./bookings.js";

const routes = [
  ["POST", /^\/api\/auth\/signup$/, auth.signup],
  ["POST", /^\/api\/auth\/login$/, auth.login],
  ["POST", /^\/api\/auth\/logout$/, auth.logout],
  ["GET", /^\/api\/me$/, auth.me],
  ["PUT", /^\/api\/me$/, auth.updateMe],

  ["GET", /^\/api\/items$/, items.search],
  ["GET", /^\/api\/deals$/, items.deals],
  ["GET", /^\/api\/home$/, items.latest],
  ["GET", /^\/api\/my\/items$/, items.mine],
  ["POST", /^\/api\/items$/, items.create],
  ["GET", /^\/api\/items\/([a-z0-9]+)$/, items.detail],
  ["PUT", /^\/api\/items\/([a-z0-9]+)$/, items.update],
  ["DELETE", /^\/api\/items\/([a-z0-9]+)$/, items.remove],
  ["GET", /^\/api\/items\/([a-z0-9]+)\/quote$/, items.getQuote],
  ["PUT", /^\/api\/items\/([a-z0-9]+)\/blocks$/, items.setBlocks],
  ["POST", /^\/api\/items\/([a-z0-9]+)\/promos$/, items.addPromo],
  ["DELETE", /^\/api\/items\/([a-z0-9]+)\/promos\/([a-z0-9]+)$/, items.deletePromo],
  ["POST", /^\/api\/items\/([a-z0-9]+)\/photos$/, items.uploadPhoto],
  ["PUT", /^\/api\/items\/([a-z0-9]+)\/photos$/, items.updatePhotos],
  ["GET", /^\/api\/users\/([a-z0-9]+)$/, items.publicUser],

  ["POST", /^\/api\/bookings$/, bookings.create],
  ["GET", /^\/api\/bookings$/, bookings.list],
  ["GET", /^\/api\/bookings\/([a-z0-9]+)$/, bookings.get],
  ["POST", /^\/api\/bookings\/([a-z0-9]+)\/action$/, bookings.action],
  ["POST", /^\/api\/bookings\/([a-z0-9]+)\/messages$/, bookings.message],
  ["POST", /^\/api\/bookings\/([a-z0-9]+)\/review$/, bookings.review],
];

const SECURITY = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "DENY",
};

function withHeaders(res, extra) {
  const r = new Response(res.body, res);
  for (const [k, v] of Object.entries(extra)) r.headers.set(k, v);
  return r;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path.startsWith("/photos/")) return items.servePhoto(env, decodeURIComponent(path.slice(8)));
    if (!path.startsWith("/api/")) return withHeaders(await env.ASSETS.fetch(request), SECURITY);

    // Les écritures doivent venir du site lui-même.
    const origin = request.headers.get("origin");
    if (request.method !== "GET" && origin && origin !== url.origin) return json({ error: "bad_origin" }, 403);

    for (const [method, re, handler] of routes) {
      const m = path.match(re);
      if (m && method === request.method) {
        try {
          return withHeaders(await handler(request, env, ...m.slice(1)), SECURITY);
        } catch (e) {
          if (e instanceof HttpError) return json({ error: e.code }, e.status);
          console.error(e);
          return json({ error: "server_error" }, 500);
        }
      }
    }
    return json({ error: "not_found" }, 404);
  },
};

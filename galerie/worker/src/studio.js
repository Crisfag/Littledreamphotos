// Sous-domaine par studio : julie.holypixx.com sert la page de galerie
// (web/galerie.html et ses fichiers, relus depuis le site principal) et
// l'API, sur une même origine — le client voit l'adresse du studio, jamais
// celle de la plateforme, et aucun réglage CORS supplémentaire n'est
// nécessaire puisque la page appelle l'API de sa propre origine.
//
// Une galerie n'est servie sous un sous-domaine que si elle appartient bien
// au studio de ce sous-domaine : un lien « julie.holypixx.com/?g=x » vers
// une galerie d'un autre compte répond « introuvable », comme s'il n'y avait
// rien. Le site principal (www, apex) et les noms réservés ne sont jamais
// interceptés : la requête passe telle quelle à l'hébergement habituel.

import { hasFeature } from "./subscription.js";
import { json, fail } from "./http.js";
import { handleGiftPublic } from "./giftcards.js";
import { portfolioSeo, injectPortfolioSeo, publishedCategories } from "./portfolio.js";
import { handlePoolPublic } from "./pools.js";

export const RESERVED_SUBDOMAINS = new Set([
  "www", "api", "admin", "app", "mail", "smtp", "imap", "pop", "ftp", "ns1", "ns2",
  "galerie", "galeries", "gallery", "galleries", "holypixx", "static", "cdn", "assets",
  "help", "support", "aide", "blog", "shop", "boutique", "stripe", "owner", "dev",
  "test", "staging", "status", "login", "compte", "account", "contact", "studio",
]);

export const SUBDOMAIN_RE = /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])?$/;

// Normalise et valide un sous-domaine saisi par le photographe. Vide = retirer.
export function normalizeSubdomain(value) {
  const subdomain = String(value || "").trim().toLowerCase();
  if (!subdomain) return { subdomain: "" };
  if (subdomain.length < 3) return { error: "Au moins 3 caractères" };
  if (!SUBDOMAIN_RE.test(subdomain)) {
    return { error: "Lettres minuscules, chiffres et tirets seulement (30 caractères maximum, sans tiret au début ni à la fin)" };
  }
  if (RESERVED_SUBDOMAINS.has(subdomain)) return { error: "Ce nom est réservé" };
  return { subdomain };
}

// Renvoie le sous-domaine candidat si l'hôte est de la forme
// « <nom>.<STUDIO_DOMAIN> » (un seul niveau), sinon null. Les noms réservés
// (www, api…) renvoient aussi null : ils ne sont jamais interceptés.
export function studioSubdomainOf(hostname, env) {
  const domain = (env.STUDIO_DOMAIN || "").toLowerCase();
  if (!domain || !hostname) return null;
  const host = hostname.toLowerCase();
  if (!host.endsWith("." + domain)) return null;
  const label = host.slice(0, -(domain.length + 1));
  if (!label || label.includes(".")) return null;
  if (RESERVED_SUBDOMAINS.has(label)) return null;
  return label;
}

export async function studioBySubdomain(env, subdomain) {
  const studio = await env.DB.prepare("SELECT id, studio_name, subdomain, email, plan, plan_status FROM photographers WHERE subdomain = ?")
    .bind(subdomain)
    .first();
  // L'adresse à son nom fait partie de la formule Pro : sans elle (abonnement
  // résilié…), le sous-domaine ne mène plus nulle part, comme un inconnu.
  if (!studio || !hasFeature(env, studio, "subdomain")) return null;
  return { id: studio.id, studio_name: studio.studio_name, subdomain: studio.subdomain };
}

const PAGE_FILES = {
  "/": { file: "galerie.html", type: "text/html; charset=utf-8" },
  "/galerie.html": { file: "galerie.html", type: "text/html; charset=utf-8" },
  "/gallery.css": { file: "gallery.css", type: "text/css; charset=utf-8" },
  "/gallery.js": { file: "gallery.js", type: "text/javascript; charset=utf-8" },
  "/i18n-nl.js": { file: "i18n-nl.js", type: "text/javascript; charset=utf-8" },
  "/portfolio.css": { file: "portfolio.css", type: "text/css; charset=utf-8" },
  "/portfolio.js": { file: "portfolio.js", type: "text/javascript; charset=utf-8" },
  "/booking-flow.js": { file: "booking-flow.js", type: "text/javascript; charset=utf-8" },
  "/reserver.js": { file: "reserver.js", type: "text/javascript; charset=utf-8" },
  "/bon-cadeau": { file: "bon-cadeau.html", type: "text/html; charset=utf-8" },
  "/bon-cadeau.html": { file: "bon-cadeau.html", type: "text/html; charset=utf-8" },
  "/bon-cadeau.css": { file: "bon-cadeau.css", type: "text/css; charset=utf-8" },
  "/bon-cadeau.js": { file: "bon-cadeau.js", type: "text/javascript; charset=utf-8" },
  "/cagnotte": { file: "cagnotte.html", type: "text/html; charset=utf-8" },
  "/cagnotte.html": { file: "cagnotte.html", type: "text/html; charset=utf-8" },
  "/cagnotte.css": { file: "cagnotte.css", type: "text/css; charset=utf-8" },
  "/cagnotte.js": { file: "cagnotte.js", type: "text/javascript; charset=utf-8" },
  "/client-i18n.js": { file: "client-i18n.js", type: "text/javascript; charset=utf-8" },
};
const PORTFOLIO_PAGE = { file: "portfolio.html", type: "text/html; charset=utf-8" };
const BOOKING_PAGE = { file: "reserver.html", type: "text/html; charset=utf-8" };

// Identifiant du studio si sa page de réservation seule est ouverte.
async function bookingPageHandle(env, photographerId) {
  const row = await env.DB.prepare("SELECT handle FROM portfolios WHERE photographer_id = ? AND booking_page = 1")
    .bind(photographerId)
    .first()
    .catch(() => null);
  return row?.handle || "";
}

// Identifiant du portfolio publié de ce studio, ou "" s'il n'en a pas.
async function publishedHandle(env, photographerId) {
  const row = await env.DB.prepare("SELECT handle FROM portfolios WHERE photographer_id = ? AND published = 1")
    .bind(photographerId)
    .first();
  return row?.handle || "";
}

function studioNotFound() {
  return new Response(
    `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Studio introuvable</title>
<meta name="robots" content="noindex"><style>body{font-family:Georgia,serif;background:#f7f2ec;color:#2b2521;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center;padding:2rem}p{color:#7c716a}</style></head>
<body><div><h1>Ce studio n'existe pas</h1><p>Vérifiez l'adresse reçue de votre photographe.</p></div></body></html>`,
    { status: 404, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } }
  );
}

// Sert la page de galerie sous l'adresse du studio : les fichiers viennent
// du site principal (PUBLIC_SITE_ORIGIN), et l'adresse de l'API inscrite
// dans la page est remplacée par l'hôte courant, sans schéma (« //julie.… ») :
// la page appelle alors son API sur sa propre origine, en https dès que la
// page l'est — aucun appel cross-origin, aucun contenu mixte.
async function servePage(request, env, url, { entry = PAGE_FILES[url.pathname], handle = "", category = "" } = {}) {
  if (!entry || request.method !== "GET") return fail(404, "Page inconnue");
  const origin = (env.PUBLIC_SITE_ORIGIN || "").replace(/\/+$/, "");
  if (!origin) return fail(503, "PUBLIC_SITE_ORIGIN n'est pas configuré");

  let upstream;
  try {
    upstream = await fetch(`${origin}/${entry.file}`, { cf: { cacheTtl: 300, cacheEverything: true } });
  } catch {
    return fail(502, "Site principal injoignable");
  }
  if (!upstream.ok) return fail(502, "Site principal injoignable");

  let body = await upstream.text();
  const isHtml = entry.file.endsWith(".html");
  if (isHtml) {
    body = body.replace(/api:\s*"[^"]*"/, `api: "//${url.host}"`);
  }
  // Le portfolio servi à la racine du studio sait d'avance lequel afficher,
  // et porte déjà ses balises de référencement (titre, description, aperçu
  // de lien, données structurées).
  if (handle) {
    body = body.replace(/handle:\s*"[^"]*"/, `handle: ${JSON.stringify(handle)}`);
    const seo = entry === PORTFOLIO_PAGE ? await portfolioSeo(env, handle, `https://${url.host}`, category).catch(() => null) : null;
    if (seo) body = injectPortfolioSeo(body, seo);
  }
  const headers = {
    "content-type": entry.type,
    "cache-control": isHtml ? "no-store" : "public, max-age=300",
  };
  // Une galerie client ou un bon cadeau n'est jamais indexé, même si son lien circule.
  if (entry.file === "galerie.html" || entry.file === "bon-cadeau.html" || entry.file === "cagnotte.html") headers["x-robots-tag"] = "noindex, nofollow, noarchive, noimageindex";
  return new Response(body, { headers });
}

// Point d'entrée appelé par index.js pour tout hôte « <sub>.<STUDIO_DOMAIN> ».
// Renvoie une réponse, ou null pour laisser la requête suivre le routage
// normal de l'API (déjà vérifiée comme appartenant à ce studio).
export async function handleStudioHost(request, env, url, subdomain, path) {
  const studio = await studioBySubdomain(env, subdomain);
  if (!studio) return studioNotFound();

  if (!path.startsWith("/api/")) {
    // Moteurs de recherche : seul le portfolio (la racine) est à indexer.
    if (url.pathname === "/robots.txt" || url.pathname === "/sitemap.xml") {
      return studioCrawlFile(env, studio, url);
    }
    // Page de réservation seule du studio (julie.holypixx.com/reserver).
    if (url.pathname === "/reserver" || url.pathname === "/reserver.html") {
      // Page fermée : la page s'affiche sans identifiant (« pas disponible »).
      const handle = await bookingPageHandle(env, studio.id);
      return servePage(request, env, url, { entry: BOOKING_PAGE, handle });
    }
    // Racine du studio sans lien de galerie : son portfolio, s'il est publié.
    if (url.pathname === "/" && !url.searchParams.get("g")) {
      const handle = await publishedHandle(env, studio.id);
      if (handle) return servePage(request, env, url, { entry: PORTFOLIO_PAGE, handle });
    }
    // Page d'une catégorie du mini-site (julie.holypixx.com/maternite).
    const slug = /^\/([a-z0-9][a-z0-9-]{0,39})$/.exec(url.pathname);
    if (slug && !PAGE_FILES[url.pathname]) {
      const handle = await publishedHandle(env, studio.id);
      if (handle && (await publishedCategories(env, handle)).includes(slug[1])) {
        return servePage(request, env, url, { entry: PORTFOLIO_PAGE, handle, category: slug[1] });
      }
    }
    return servePage(request, env, url);
  }

  // Une galerie (ou un portfolio) d'un autre studio n'existe pas sous cette adresse.
  const parts = path.split("/").filter(Boolean); // api, gallery, slug, …
  if ((parts[1] === "portfolio" || parts[1] === "booking" || parts[1] === "giftcard") && parts[2]) {
    const own = await env.DB.prepare("SELECT photographer_id FROM portfolios WHERE handle = ?").bind(decodeURIComponent(parts[2])).first();
    if (!own || own.photographer_id !== studio.id) return fail(404, "Portfolio introuvable");
  }
  // Un bon cadeau d'un autre studio n'existe pas sous cette adresse.
  if (parts[1] === "gift" && parts[2]) return handleGiftPublic(request, env, path, { studioId: studio.id });
  // Une cagnotte d'un autre studio non plus.
  if (parts[1] === "pool" && parts[2]) return handlePoolPublic(request, env, path, { studioId: studio.id });
  if (parts[1] === "gallery" && parts[2]) {
    const gallery = await env.DB.prepare("SELECT photographer_id FROM galleries WHERE slug = ?")
      .bind(parts[2])
      .first();
    if (!gallery || gallery.photographer_id !== studio.id) return fail(404, "Galerie introuvable");
  }
  return null;
}

// robots.txt et sitemap.xml d'une adresse de studio. Le plan du site ne
// liste que la racine, et seulement quand un portfolio y est publié.
async function studioCrawlFile(env, studio, url) {
  const row = await env.DB.prepare("SELECT handle, updated_at FROM portfolios WHERE photographer_id = ? AND published = 1")
    .bind(studio.id)
    .first();
  const origin = `https://${url.host}`;
  const text = (body, type) =>
    new Response(body, { headers: { "content-type": type, "cache-control": "public, max-age=3600" } });
  if (url.pathname === "/robots.txt") {
    return text(`User-agent: *\nAllow: /\n${row ? `\nSitemap: ${origin}/sitemap.xml\n` : ""}`, "text/plain; charset=utf-8");
  }
  if (!row) return fail(404, "Aucun plan du site");
  const lastmod = row.updated_at ? `\n    <lastmod>${new Date(row.updated_at * 1000).toISOString().slice(0, 10)}</lastmod>` : "";
  // La racine, puis chaque page de catégorie du mini-site.
  const pages = ["", ...(await publishedCategories(env, row.handle).catch(() => []))];
  const urls = pages.map((slug) => `  <url>\n    <loc>${origin}/${slug}</loc>${lastmod}\n  </url>`).join("\n");
  return text(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
    "application/xml; charset=utf-8"
  );
}

export function studioLinkFor(env, photographer, slug) {
  const domain = env.STUDIO_DOMAIN || "";
  if (!domain || !photographer?.subdomain) return "";
  return `https://${photographer.subdomain}.${domain}/?g=${encodeURIComponent(slug)}`;
}

export { json };

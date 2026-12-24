// Mise en page du mini-site (colonne portfolios.site, un document JSON) :
// couleurs et polices, couverture, présentation, catégories de séances avec
// leurs forfaits, options et photos, avis de clients, ordre des sections et
// pied de page. Le document est toujours relu ici avant d'être enregistré :
// longueurs bornées, photos qui existent, adresses de pages uniques.
//
// Limites par formule : la formule Découverte a toutes les sections, mais
// deux catégories au plus et la mention « Site créé avec Holypixx » en pied
// de page ; à partir d'Essentiel, les catégories sont illimitées (dans la
// limite raisonnable de MAX_CATEGORIES) et la mention peut être retirée.

import { planFor } from "./subscription.js";
import { b64url, randomBytes } from "./auth.js";

export const MAX_CATEGORIES = 16;
export const FREE_CATEGORIES = 2;
const MAX_PACKAGES = 6;
const MAX_ITEMS = 20;
const MAX_OPTIONS = 20;
const MAX_TESTIMONIALS = 12;
const MAX_HERO_PHOTOS = 6;
const MAX_CATEGORY_PHOTOS = 40;
const MAX_WORK_PHOTOS = 150;

// Mêmes polices que les galeries (web/gallery.js, FONTS).
export const SITE_FONTS = [
  "cormorant", "playfair", "bodoni", "fraunces", "dmserif", "marcellus", "italiana", "josefin", "manrope",
  "montserrat", "syne", "greatvibes", "parisienne", "jost", "nunito", "worksans", "karla", "lato", "inter",
  "lora", "ebgaramond",
];
export const SECTION_KEYS = ["categories", "about", "works", "testimonials", "booking", "gift", "contact"];
const CTA_TARGETS = ["categories", "about", "works", "booking", "gift", "contact"];
const BUTTON_STYLES = ["pill", "soft", "square"];
const HERO_LAYOUTS = ["left", "center"];
const CTA_ACTIONS = ["booking", "contact", "none"];
const LANGS = ["fr", "en", "nl"];
// Adresses déjà prises sous le domaine d'un studio (studio.js) ou réservées.
const RESERVED_SLUGS = new Set([
  "api", "reserver", "galerie", "bon-cadeau", "portfolio", "robots", "sitemap", "index", "contrat", "facture",
  "presse", "stand", "ecole", "catalogue", "admin", "www", "static", "assets", "cagnotte",
]);

const HEX = /^#[0-9a-f]{6}$/i;

export const DEFAULT_THEME = {
  background: "#fbf8f4",
  surface: "#f1e9df",
  ink: "#1f1915",
  text: "#3d342e",
  accent: "#a46a57",
  titleFont: "cormorant",
  bodyFont: "jost",
  buttons: "pill",
};

function line(value, max) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

function text(value, max) {
  return String(value ?? "").replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);
}

function pick(value, list, fallback) {
  return list.includes(value) ? value : fallback;
}

function color(value, fallback) {
  const v = String(value || "").trim();
  return HEX.test(v) ? v.toLowerCase() : fallback;
}

function list(value) {
  return Array.isArray(value) ? value : [];
}

function newId(prefix) {
  return `${prefix}_${b64url(randomBytes(6))}`;
}

function cleanId(value, prefix) {
  const v = String(value || "");
  return /^[a-z]+_[A-Za-z0-9_-]{4,16}$/.test(v) ? v : newId(prefix);
}

// « Maternité & grossesse » → « maternite-grossesse ».
export function slugify(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
}

// Prix affiché : « 250 », « 250 € », « 1 200,50 » → « 250 € » ; un texte
// libre (« Sur devis », « dès 180 € ») est gardé tel quel. `amount` (en
// centimes) sert aux données structurées quand le prix est un nombre.
export function readPrice(value) {
  const raw = line(value, 30);
  const digits = raw.replace(/€/g, "").replace(/\s|\u00a0|\u202f/g, "").replace(",", ".");
  if (/^\d{1,6}(\.\d{1,2})?$/.test(digits)) return { label: raw, amount: Math.round(Number(digits) * 100) };
  return { label: raw, amount: null };
}

// Formule et limites du mini-site d'un photographe.
export function siteLimits(env, photographer) {
  const free = planFor(env, photographer).key === "free";
  return { maxCategories: free ? FREE_CATEGORIES : MAX_CATEGORIES, creditForced: free, free };
}

function cta(value, fallbackTarget) {
  const v = value && typeof value === "object" ? value : {};
  return { label: line(v.label, 40), target: pick(v.target, CTA_TARGETS, fallbackTarget) };
}

function photoList(value, known, max) {
  const out = [];
  for (const id of list(value)) {
    const v = String(id || "");
    if (known.has(v) && !out.includes(v)) out.push(v);
    if (out.length >= max) break;
  }
  return out;
}

function photoOne(value, known) {
  const v = String(value || "");
  return known.has(v) ? v : "";
}

// Document vide, rempli des champs déjà connus du portfolio (accroche,
// présentation) : un mini-site existant garde son contenu.
export function defaultSite(row = {}) {
  return {
    lang: "fr",
    theme: { ...DEFAULT_THEME },
    hero: { photoIds: [], eyebrow: line(row.city, 80), title: "", text: line(row.headline, 300), layout: "left", cta1: { label: "", target: "contact" }, cta2: { label: "", target: "works" } },
    about: { enabled: true, eyebrow: "", title: "", text: text(row.bio, 4000), photoId: "" },
    categoriesSection: { enabled: true, eyebrow: "", title: "", text: "" },
    categories: [],
    works: { enabled: true, title: "", photoIds: [] },
    testimonials: { enabled: true, title: "", items: [] },
    contact: { title: "", text: "" },
    order: [...SECTION_KEYS],
    footer: { text: "", credit: true },
  };
}

function cleanPackage(raw) {
  const p = raw && typeof raw === "object" ? raw : {};
  const items = [];
  for (const item of list(p.items)) {
    const t = line(item?.text, 140);
    if (t) items.push({ text: t, included: item?.included !== false });
    if (items.length >= MAX_ITEMS) break;
  }
  return {
    id: cleanId(p.id, "pk"),
    name: line(p.name, 60),
    price: readPrice(p.price).label,
    priceNote: line(p.priceNote, 40),
    badge: line(p.badge, 30),
    highlight: Boolean(p.highlight),
    text: text(p.text, 300),
    items,
    action: pick(p.action, CTA_ACTIONS, "booking"),
    actionLabel: line(p.actionLabel, 40),
  };
}

function cleanCategory(raw, known) {
  const c = raw && typeof raw === "object" ? raw : {};
  const title = line(c.title, 60);
  const packages = list(c.packages).slice(0, MAX_PACKAGES).map(cleanPackage).filter((p) => p.name || p.price || p.items.length);
  const options = [];
  for (const o of list(c.options)) {
    const label = line(o?.label, 100);
    if (label) options.push({ label, price: readPrice(o?.price).label });
    if (options.length >= MAX_OPTIONS) break;
  }
  return {
    id: cleanId(c.id, "cat"),
    slug: slugify(c.slug) || slugify(title),
    title,
    cardText: text(c.cardText, 220),
    coverId: photoOne(c.coverId, known),
    eyebrow: line(c.eyebrow, 80),
    intro: text(c.intro, 3000),
    photoIds: photoList(c.photoIds, known, MAX_CATEGORY_PHOTOS),
    packagesTitle: line(c.packagesTitle, 80),
    packages,
    options,
    note: text(c.note, 400),
    hidden: Boolean(c.hidden),
  };
}

// Relit le document envoyé par l'éditeur. `photoIds` : photos du portfolio.
// Renvoie { site } ou { error }.
export function normalizeSite(input, { photoIds = [], limits = { maxCategories: MAX_CATEGORIES, creditForced: false } } = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { error: "Mise en page invalide" };
  const known = new Set(photoIds);
  const base = defaultSite();
  const theme = input.theme && typeof input.theme === "object" ? input.theme : {};
  const hero = input.hero && typeof input.hero === "object" ? input.hero : {};
  const about = input.about && typeof input.about === "object" ? input.about : {};
  const section = input.categoriesSection && typeof input.categoriesSection === "object" ? input.categoriesSection : {};
  const works = input.works && typeof input.works === "object" ? input.works : {};
  const testimonials = input.testimonials && typeof input.testimonials === "object" ? input.testimonials : {};
  const contact = input.contact && typeof input.contact === "object" ? input.contact : {};
  const footer = input.footer && typeof input.footer === "object" ? input.footer : {};

  const rawCategories = list(input.categories);
  if (rawCategories.length > limits.maxCategories) {
    return {
      error: limits.maxCategories === FREE_CATEGORIES
        ? `La formule Découverte permet ${FREE_CATEGORIES} catégories. Passez à la formule Essentiel pour en ajouter d'autres (onglet Abonnement).`
        : `${limits.maxCategories} catégories au plus`,
    };
  }
  const categories = rawCategories.map((c) => cleanCategory(c, known)).filter((c) => c.title);
  const slugs = new Set();
  for (const c of categories) {
    if (!c.slug) return { error: `Adresse de page manquante pour « ${c.title} »` };
    if (RESERVED_SLUGS.has(c.slug)) return { error: `L'adresse « ${c.slug} » est réservée : choisissez-en une autre pour « ${c.title} »` };
    if (slugs.has(c.slug)) return { error: `Deux catégories ont la même adresse « ${c.slug} »` };
    slugs.add(c.slug);
  }

  const items = [];
  for (const t of list(testimonials.items)) {
    const quote = text(t?.quote, 600);
    if (quote) items.push({ quote, name: line(t?.name, 60), detail: line(t?.detail, 80) });
    if (items.length >= MAX_TESTIMONIALS) break;
  }

  const order = [];
  for (const key of list(input.order)) if (SECTION_KEYS.includes(key) && !order.includes(key)) order.push(key);
  for (const key of SECTION_KEYS) if (!order.includes(key)) order.push(key);

  const titleFont = pick(theme.titleFont, SITE_FONTS, base.theme.titleFont);
  return {
    site: {
      lang: pick(input.lang, LANGS, "fr"),
      theme: {
        background: color(theme.background, base.theme.background),
        surface: color(theme.surface, base.theme.surface),
        ink: color(theme.ink, base.theme.ink),
        text: color(theme.text, base.theme.text),
        accent: color(theme.accent, base.theme.accent),
        titleFont,
        bodyFont: pick(theme.bodyFont, SITE_FONTS, base.theme.bodyFont),
        buttons: pick(theme.buttons, BUTTON_STYLES, "pill"),
      },
      hero: {
        photoIds: photoList(hero.photoIds, known, MAX_HERO_PHOTOS),
        eyebrow: line(hero.eyebrow, 80),
        title: line(hero.title, 120),
        text: text(hero.text, 300),
        layout: pick(hero.layout, HERO_LAYOUTS, "left"),
        cta1: cta(hero.cta1, "contact"),
        cta2: cta(hero.cta2, "works"),
      },
      about: {
        enabled: about.enabled !== false,
        eyebrow: line(about.eyebrow, 80),
        title: line(about.title, 120),
        text: text(about.text, 4000),
        photoId: photoOne(about.photoId, known),
      },
      categoriesSection: {
        enabled: section.enabled !== false,
        eyebrow: line(section.eyebrow, 80),
        title: line(section.title, 120),
        text: text(section.text, 400),
      },
      categories,
      works: { enabled: works.enabled !== false, title: line(works.title, 80), photoIds: photoList(works.photoIds, known, MAX_WORK_PHOTOS) },
      testimonials: { enabled: testimonials.enabled !== false, title: line(testimonials.title, 80), items },
      contact: { title: line(contact.title, 80), text: text(contact.text, 400) },
      order,
      footer: { text: text(footer.text, 200), credit: limits.creditForced ? true : footer.credit !== false },
    },
  };
}

// Document enregistré, relu pour l'affichage : photos supprimées depuis
// retirées, catégories au-delà de la formule masquées, mention imposée.
export function storedSite(row, photoIds, limits) {
  let raw = null;
  try {
    raw = row?.site ? JSON.parse(row.site) : null;
  } catch {
    raw = null;
  }
  if (!raw) return defaultSite(row || {});
  if (Array.isArray(raw.categories) && raw.categories.length > limits.maxCategories) {
    raw = { ...raw, categories: raw.categories.slice(0, limits.maxCategories) };
  }
  const { site } = normalizeSite(raw, { photoIds, limits });
  return site || defaultSite(row || {});
}

// Version publique : sans les catégories masquées.
export function publicSite(site) {
  return { ...site, categories: site.categories.filter((c) => !c.hidden) };
}

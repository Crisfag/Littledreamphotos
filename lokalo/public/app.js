// Lokalo — application d'une seule page (routes en #/…), sans dépendance.
(() => {
"use strict";

// ---------- Données fixes ----------
const CATS = { diy: "🔨", garden: "🌿", cleaning: "🫧", moving: "📦", party: "🎉", sport: "🚲", photo: "📷", camping: "🏕️", kids: "🧸", other: "🧰" };
const PROVINCES = ["BRU", "WBR", "VBR", "ANT", "LIM", "LIE", "NAM", "HAI", "LUX", "WVL", "OVL"];
const CITIES = [
  ["Bruxelles", "1000"], ["Schaerbeek", "1030"], ["Etterbeek", "1040"], ["Ixelles", "1050"], ["Saint-Gilles", "1060"], ["Anderlecht", "1070"],
  ["Molenbeek-Saint-Jean", "1080"], ["Jette", "1090"], ["Evere", "1140"], ["Woluwe-Saint-Pierre", "1150"], ["Auderghem", "1160"],
  ["Watermael-Boitsfort", "1170"], ["Uccle", "1180"], ["Forest", "1190"], ["Woluwe-Saint-Lambert", "1200"], ["Wavre", "1300"],
  ["Rixensart", "1330"], ["Ottignies-Louvain-la-Neuve", "1340"], ["Nivelles", "1400"], ["Waterloo", "1410"], ["Braine-l'Alleud", "1420"],
  ["Tubize", "1480"], ["Halle", "1500"], ["Dilbeek", "1700"], ["Asse", "1730"], ["Vilvoorde", "1800"], ["Zaventem", "1930"],
  ["Antwerpen", "2000"], ["Turnhout", "2300"], ["Mol", "2400"], ["Geel", "2440"], ["Lier", "2500"], ["Mechelen", "2800"],
  ["Leuven", "3000"], ["Aarschot", "3200"], ["Tienen", "3300"], ["Hasselt", "3500"], ["Beringen", "3580"], ["Genk", "3600"],
  ["Tongeren", "3700"], ["Sint-Truiden", "3800"], ["Liège", "4000"], ["Herstal", "4040"], ["Seraing", "4100"], ["Waremme", "4300"],
  ["Huy", "4500"], ["Eupen", "4700"], ["Verviers", "4800"], ["Spa", "4900"], ["Namur", "5000"], ["Gembloux", "5030"], ["Andenne", "5300"],
  ["Dinant", "5500"], ["Charleroi", "6000"], ["Châtelet", "6200"], ["Thuin", "6530"], ["Bastogne", "6600"], ["Arlon", "6700"],
  ["Virton", "6760"], ["Libramont-Chevigny", "6800"], ["Marche-en-Famenne", "6900"], ["Mons", "7000"], ["La Louvière", "7100"],
  ["Binche", "7130"], ["Tournai", "7500"], ["Mouscron", "7700"], ["Ath", "7800"], ["Brugge", "8000"], ["Knokke-Heist", "8300"],
  ["Oostende", "8400"], ["Kortrijk", "8500"], ["Waregem", "8790"], ["Roeselare", "8800"], ["Ieper", "8900"], ["Gent", "9000"],
  ["Sint-Niklaas", "9100"], ["Lokeren", "9160"], ["Dendermonde", "9200"], ["Aalst", "9300"], ["Ninove", "9400"], ["Oudenaarde", "9700"], ["Eeklo", "9900"],
];

// ---------- Outils ----------
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const app = $("#app");
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const S = { me: null, pending: 0, unread: 0, lang: localStorage.getItem("lk_lang") || ({ nl: "nl", en: "en" }[navigator.language.slice(0, 2)] || "fr") };

function t(key, vars = {}) {
  const s = (I18N[S.lang] && I18N[S.lang][key]) ?? I18N.fr[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
}
const locale = () => ({ fr: "fr-BE", nl: "nl-BE", en: "en-GB" }[S.lang]);
const money = (c) => new Intl.NumberFormat(locale(), { style: "currency", currency: "EUR", minimumFractionDigits: c % 100 ? 2 : 0 }).format(c / 100);
const dayFmt = (d, o = { weekday: "short", day: "numeric", month: "short" }) => new Intl.DateTimeFormat(locale(), { ...o, timeZone: "UTC" }).format(new Date(d + "T00:00:00Z"));
const monthFmt = (d) => new Intl.DateTimeFormat(locale(), { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(d + "T00:00:00Z"));
const addDays = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const todayBE = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Brussels" }).format(new Date());
const photoUrl = (k) => `/photos/${k}`;
const colon = () => (S.lang === "fr" ? " : " : ": ");
const promoRange = (p) => p.start_day === p.end_day ? `-${p.percent}% · ${dayFmt(p.start_day)}` : t("item.promo_range", { p: p.percent, a: dayFmt(p.start_day), b: dayFmt(p.end_day) });
const stars = (r) => r ? `<span class="stars" aria-label="${r}/5">★ ${String(r).replace(".", S.lang === "en" ? "." : ",")}</span>` : "";

async function api(path, opts = {}) {
  const init = { method: opts.method || "GET", headers: {}, credentials: "same-origin" };
  if (opts.json !== undefined) { init.headers["content-type"] = "application/json"; init.body = JSON.stringify(opts.json); }
  if (opts.blob) { init.headers["content-type"] = opts.blob.type; init.body = opts.blob; }
  const res = await fetch(path, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(data.error || "generic"); e.status = res.status;
    if (res.status === 401 && opts.auth !== false) { location.hash = "#/connexion?next=" + encodeURIComponent(location.hash.slice(1)); }
    throw e;
  }
  return data;
}
const errText = (e) => { const k = "err." + (e && e.message); return I18N.fr[k] ? t(k) : t("err.generic"); };

function toast(msg, kind = "ok") {
  const el = document.createElement("div");
  el.className = `toast toast-${kind}`; el.setAttribute("role", "status"); el.textContent = msg;
  document.body.append(el);
  requestAnimationFrame(() => el.classList.add("in"));
  setTimeout(() => { el.classList.remove("in"); setTimeout(() => el.remove(), 300); }, 3200);
}

function formData(form) {
  const o = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    o[el.name] = el.type === "checkbox" ? el.checked : el.value;
  }
  return o;
}

function cityField(name = "city", value = "", postalName = "postal_code", postal = "", required = true) {
  return `<div class="row2">
    <label class="field"><span>${t("auth.city")}</span><input name="${name}" list="lk-cities" value="${esc(value)}" ${required ? "required" : ""} autocomplete="address-level2"></label>
    <label class="field"><span>${t("auth.postal")}</span><input name="${postalName}" value="${esc(postal)}" inputmode="numeric" pattern="[1-9][0-9]{3}" maxlength="4" ${required ? "required" : ""} autocomplete="postal-code"></label>
  </div>`;
}
function wireCity(form, name = "city", postalName = "postal_code") {
  const c = form.elements[name], p = form.elements[postalName];
  c.addEventListener("change", () => { const m = CITIES.find(([n]) => n.toLowerCase() === c.value.trim().toLowerCase()); if (m && !p.value) p.value = m[1]; });
}

// ---------- Mise en page ----------
function header() {
  const r = location.hash;
  const badge = S.pending + S.unread;
  $("#hdr").innerHTML = `
    <a class="logo" href="#/" aria-label="Lokalo">
      <svg viewBox="0 0 32 32" aria-hidden="true"><rect x="2" y="9" width="28" height="19" rx="5" fill="var(--green)"/><path d="M11 9V7a5 5 0 0 1 10 0v2" stroke="var(--green)" stroke-width="3" fill="none"/><circle cx="16" cy="18.5" r="3.5" fill="var(--sun)"/></svg>
      <span>lokalo</span></a>
    <nav class="nav" aria-label="Menu">
      <a href="#/explorer" class="${r.startsWith("#/explorer") ? "on" : ""}">${t("nav.explore")}</a>
      <a href="#/bons-plans" class="${r.startsWith("#/bons-plans") ? "on" : ""}">${t("nav.deals")} <span class="dot-sun" aria-hidden="true"></span></a>
      ${S.me ? `<a href="#/espace" class="${r.startsWith("#/espace") ? "on" : ""}">${t("nav.space")}${badge ? ` <b class="badge">${badge}</b>` : ""}</a>` : `<a href="#/connexion">${t("nav.login")}</a>`}
      <a class="btn btn-sun btn-sm" href="${S.me ? "#/espace/objet/nouveau" : "#/inscription?next=/espace/objet/nouveau"}">${t("nav.lend")}</a>
      <select class="lang" aria-label="Langue / Taal / Language">${["fr", "nl", "en"].map((l) => `<option value="${l}" ${l === S.lang ? "selected" : ""}>${l.toUpperCase()}</option>`).join("")}</select>
    </nav>`;
  $(".lang").onchange = (e) => { S.lang = e.target.value; localStorage.setItem("lk_lang", S.lang); document.documentElement.lang = S.lang; route(); };
  $("#ftr").innerHTML = `<div class="wrap foot">
    <div><b class="logo-s">lokalo</b><p>${t("footer.tag")}</p></div>
    <p class="muted small">${t("footer.safety")}</p></div>`;
}

async function refreshMe() {
  try { const d = await api("/api/me", { auth: false }); S.me = d.user; S.pending = d.pending || 0; S.unread = d.unread || 0; }
  catch { S.me = null; }
}

// ---------- Cartes ----------
function itemCard(it, opts = {}) {
  const promo = it.promo_today || it.promo_tomorrow;
  const when = it.promo_today ? t("card.today") : t("card.tomorrow");
  const price = it.price_day === 0 ? `<b>${t("card.free")}</b>` : promo
    ? `<s>${money(it.price_day)}</s> <b class="promo-price">${money(Math.round(it.price_day * (100 - promo) / 100))}</b> <span>${t("card.day")}</span>`
    : `<b>${money(it.price_day)}</b> <span>${t("card.day")}</span>`;
  return `<a class="card" href="#/objet/${it.id}">
    <div class="card-img ${it.photo ? "" : "ph-" + it.category}">
      ${it.photo ? `<img src="${photoUrl(it.photo)}" alt="" loading="lazy">` : `<span class="ph-emoji" aria-hidden="true">${CATS[it.category] || "🧰"}</span>`}
      ${promo ? `<span class="tag tag-promo">-${promo}% ${when}</span>` : it.price_day === 0 ? `<span class="tag tag-free">${t("card.free")}</span>` : opts.freeTomorrow && it.free_tomorrow ? `<span class="tag">${t("card.free_tomorrow")}</span>` : ""}
    </div>
    <div class="card-body">
      <h3>${esc(it.title)}</h3>
      <p class="muted small">${esc(it.city)} · ${t("cat." + it.category)}</p>
      <div class="card-foot"><span class="price">${price}</span>${stars(it.rating)}</div>
      ${it.quote ? `<p class="small quote-line">${t("search.for_dates", { total: money(it.quote.total) })}</p>` : ""}
    </div></a>`;
}
const grid = (items, opts) => `<div class="grid">${items.map((i) => itemCard(i, opts)).join("")}</div>`;
const empty = (msg, cta = "") => `<div class="empty"><p>${msg}</p>${cta}</div>`;
const loading = () => `<div class="loading" aria-busy="true">${t("common.loading")}</div>`;

// ---------- Calendrier ----------
// days : Map jour -> { state, percent } ; options : mode "pick" (location) ou "block" (propriétaire)
function calendar(el, days, opts) {
  const first = [...days.keys()][0];
  let month = first.slice(0, 7);
  const months = opts.months || 2;
  function render() {
    let html = `<div class="cal-nav"><button type="button" class="icon-btn" data-m="-1" aria-label="${t("cal.prev")}">‹</button><button type="button" class="icon-btn" data-m="1" aria-label="${t("cal.next")}">›</button></div><div class="cal-months">`;
    for (let k = 0; k < months; k++) {
      const [y, m] = month.split("-").map(Number);
      const d0 = new Date(Date.UTC(y, m - 1 + k, 1));
      const ym = d0.toISOString().slice(0, 7);
      const offset = (d0.getUTCDay() + 6) % 7;
      const count = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + 1, 0)).getUTCDate();
      html += `<div class="cal"><div class="cal-title">${monthFmt(ym + "-01")}</div><div class="cal-grid">`;
      const wd = [...Array(7)].map((_, i) => new Intl.DateTimeFormat(locale(), { weekday: "narrow", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 1 + i))));
      html += wd.map((w) => `<span class="cal-wd">${w}</span>`).join("");
      html += "<span></span>".repeat(offset);
      for (let i = 1; i <= count; i++) {
        const day = `${ym}-${String(i).padStart(2, "0")}`;
        const info = days.get(day);
        const cls = ["cal-d"];
        if (!info) cls.push("past");
        else {
          cls.push(info.state);
          if (info.percent && info.state === "free") cls.push("promo");
          if (opts.sel && opts.sel(day)) cls.push("sel");
        }
        const clickable = info && (opts.mode === "block" ? info.state !== "booked" : info.state === "free");
        html += `<button type="button" class="${cls.join(" ")}" data-day="${day}" ${clickable ? "" : "disabled"} aria-label="${dayFmt(day)}${info ? " — " + t("cal." + info.state) : ""}${info && info.percent ? " -" + info.percent + "%" : ""}">${i}${info && info.percent && info.state === "free" ? `<small>-${info.percent}%</small>` : ""}</button>`;
      }
      html += "</div></div>";
    }
    html += `</div><div class="cal-legend"><span><i class="lg free"></i>${t("cal.free")}</span><span><i class="lg promo"></i>${t("cal.promo")}</span><span><i class="lg booked"></i>${t("cal.booked")}</span><span><i class="lg blocked"></i>${t("cal.blocked")}</span>${opts.mode === "pick" ? `<span><i class="lg sel"></i>${t("cal.selected")}</span>` : ""}</div>`;
    el.innerHTML = html;
    $$("[data-m]", el).forEach((b) => b.onclick = () => {
      const [y, m] = month.split("-").map(Number);
      const n = new Date(Date.UTC(y, m - 1 + Number(b.dataset.m), 1)).toISOString().slice(0, 7);
      if (n >= first.slice(0, 7) && n <= [...days.keys()].pop().slice(0, 7)) { month = n; render(); }
    });
    $$(".cal-d[data-day]:not([disabled])", el).forEach((b) => b.onclick = () => opts.onPick(b.dataset.day, render));
  }
  render();
  return render;
}

// ---------- Pages ----------
async function pageHome() {
  const today = todayBE();
  app.innerHTML = `
  <section class="hero"><div class="wrap hero-in">
    <div class="hero-copy">
      <p class="kicker">${t("home.kicker")}</p>
      <h1>${t("home.title")}</h1>
      <p class="lead">${t("home.lead")}</p>
    </div>
    <form class="searchbar" id="hs" role="search">
      <label><span>${t("home.what")}</span><input name="q" placeholder="${t("home.what.ph")}"></label>
      <label><span>${t("home.where")}</span><input name="city" list="lk-cities" placeholder="${t("home.where.ph")}" value="${esc(S.me?.city || "")}"></label>
      <label><span>${t("home.when")}</span><input name="start" type="date" min="${today}"></label>
      <button class="btn btn-green">${t("home.search")}</button>
    </form>
    <div class="hero-stats" id="hstats"></div>
  </div></section>
  <section class="wrap sec">
    <h2>${t("home.cats")}</h2>
    <div class="cats">${Object.keys(CATS).map((c) => `<a class="cat" href="#/explorer?category=${c}"><span aria-hidden="true">${CATS[c]}</span>${t("cat." + c)}</a>`).join("")}</div>
  </section>
  <section class="wrap sec" id="hdeals"></section>
  <section class="wrap sec" id="hlatest">${loading()}</section>
  <section class="wrap sec how">
    <h2>${t("home.how")}</h2>
    <ol class="steps">${[1, 2, 3].map((i) => `<li><span class="step-n">${i}</span><h3>${t(`home.how${i}.t`)}</h3><p>${t(`home.how${i}.d`)}</p></li>`).join("")}</ol>
  </section>
  <section class="wrap sec"><div class="owner-cta">
    <div><h2>${t("home.owner.t")}</h2><p>${t("home.owner.d")}</p></div>
    <a class="btn btn-sun" href="${S.me ? "#/espace/objet/nouveau" : "#/inscription?next=/espace/objet/nouveau"}">${t("home.owner.cta")}</a>
  </div></section>`;
  $("#hs").onsubmit = (e) => {
    e.preventDefault();
    const p = new URLSearchParams(Object.entries(formData(e.target)).filter(([, v]) => v));
    location.hash = "#/explorer?" + p;
  };
  const [home, deals] = await Promise.all([api("/api/home"), api("/api/deals")]);
  const st = home.stats || {};
  if (st.items) $("#hstats").innerHTML = `<span><b>${st.items}</b> ${t("home.stats.items")}</span><span><b>${st.cities}</b> ${t("home.stats.cities")}</span><span><b>${st.members}</b> ${t("home.stats.members")}</span>`;
  if (deals.items.length) $("#hdeals").innerHTML = `<div class="sec-head"><div><h2><span class="dot-sun big" aria-hidden="true"></span>${t("home.deals")}</h2><p class="muted">${t("home.deals.lead")}</p></div><a href="#/bons-plans">${t("home.deals.all")} →</a></div>${grid(deals.items.slice(0, 8))}`;
  $("#hlatest").innerHTML = home.items.length
    ? `<div class="sec-head"><h2>${t("home.latest")}</h2><a href="#/explorer">${t("home.latest.all")} →</a></div>${grid(home.items, { freeTomorrow: true })}`
    : `<h2>${t("home.latest")}</h2>${empty(t("home.empty"), `<a class="btn btn-green" href="#/inscription?next=/espace/objet/nouveau">${t("home.owner.cta")}</a>`)}`;
}

async function pageSearch(q) {
  const today = todayBE();
  const v = (k) => esc(q.get(k) || "");
  app.innerHTML = `<div class="wrap page">
    <h1>${t("search.title")}</h1>
    <div class="search-layout">
      <form class="filters" id="sf">
        <label class="field"><span>${t("home.what")}</span><input name="q" value="${v("q")}" placeholder="${t("home.what.ph")}"></label>
        <label class="field"><span>${t("search.category")}</span><select name="category"><option value="">${t("search.all")}</option>${Object.keys(CATS).map((c) => `<option value="${c}" ${q.get("category") === c ? "selected" : ""}>${t("cat." + c)}</option>`).join("")}</select></label>
        <label class="field"><span>${t("search.province")}</span><select name="province"><option value="">${t("search.all")}</option>${PROVINCES.map((p) => `<option value="${p}" ${q.get("province") === p ? "selected" : ""}>${t("prov." + p)}</option>`).join("")}</select></label>
        <label class="field"><span>${t("search.city")}</span><input name="city" list="lk-cities" value="${v("city")}"></label>
        <div class="row2">
          <label class="field"><span>${t("search.from")}</span><input type="date" name="start" min="${today}" value="${v("start")}"></label>
          <label class="field"><span>${t("search.to")}</span><input type="date" name="end" min="${today}" value="${v("end")}"></label>
        </div>
        <label class="field"><span>${t("search.max")}</span><input type="number" name="max" min="0" step="1" value="${v("max")}" inputmode="numeric"></label>
        <label class="check"><input type="checkbox" name="free" ${q.get("free") ? "checked" : ""}> ${t("search.free")}</label>
        <label class="check"><input type="checkbox" name="deals" ${q.get("deals") ? "checked" : ""}> ${t("search.deals")}</label>
        <label class="field"><span>${t("search.sort")}</span><select name="sort">${["new", "price", "price_desc"].map((s) => `<option value="${s}" ${q.get("sort") === s ? "selected" : ""}>${t("search.sort." + s)}</option>`).join("")}</select></label>
        <div class="row-btns"><button class="btn btn-green">${t("search.apply")}</button><a class="btn btn-ghost" href="#/explorer">${t("search.reset")}</a></div>
      </form>
      <div id="sr">${loading()}</div>
    </div></div>`;
  $("#sf").onsubmit = (e) => {
    e.preventDefault();
    const d = formData(e.target);
    const p = new URLSearchParams();
    for (const [k, val] of Object.entries(d)) if (val === true) p.set(k, "1"); else if (val && val !== "new") p.set(k, val);
    location.hash = "#/explorer?" + p;
  };
  const r = await api("/api/items?" + q);
  $("#sr").innerHTML = `<p class="muted count">${t("search.count", { n: r.total })}</p>` + (r.items.length ? grid(r.items, { freeTomorrow: true }) : empty(t("search.none")));
}

async function pageDeals() {
  app.innerHTML = `<div class="wrap page"><div class="deals-head"><h1><span class="dot-sun big" aria-hidden="true"></span>${t("deals.title")}</h1><p class="lead">${t("deals.lead")}</p></div><div id="dl">${loading()}</div></div>`;
  const r = await api("/api/deals");
  $("#dl").innerHTML = r.items.length ? grid(r.items) : empty(t("deals.none"), `<a class="btn btn-ghost" href="#/explorer">${t("nav.explore")}</a>`);
}

async function pageItem(id, q) {
  app.innerHTML = loading();
  const d = await api(`/api/items/${id}`);
  const it = d.item, o = d.owner;
  const days = new Map(d.calendar.map((c) => [c.day, c]));
  const sel = { a: null, b: null };
  const tm = addDays(d.today, 1);
  document.title = `${it.title} — Lokalo`;
  const photos = it.photos.length ? it.photos : [null];
  app.innerHTML = `<div class="wrap page item-page">
    <a class="back" href="javascript:history.back()">← ${t("common.back")}</a>
    ${it.status !== "active" ? `<p class="notice">${t("item.paused")}</p>` : ""}
    <div class="item-layout">
      <div class="item-main">
        <div class="gallery">
          <div class="gal-main ${photos[0] ? "" : "ph-" + it.category}">${photos[0] ? `<img id="gimg" src="${photoUrl(photos[0])}" alt="${esc(it.title)}">` : `<span class="ph-emoji big" aria-hidden="true">${CATS[it.category]}</span>`}</div>
          ${photos.length > 1 ? `<div class="gal-thumbs">${photos.map((p, i) => `<button type="button" class="${i ? "" : "on"}" data-p="${esc(p)}"><img src="${photoUrl(p)}" alt="" loading="lazy"></button>`).join("")}</div>` : ""}
        </div>
        <p class="kicker">${t("cat." + it.category)} · ${esc(it.city)} (${esc(it.postal_code)}) · ${t("prov." + it.province)}</p>
        <h1>${esc(it.title)}</h1>
        <ul class="facts">
          <li><b>${it.price_day ? money(it.price_day) + " " + t("card.day") : t("card.free")}</b></li>
          <li>${t("item.deposit")}${colon()}<b>${it.deposit ? money(it.deposit) : t("item.none_deposit")}</b></li>
          ${it.min_days > 1 ? `<li>${t("item.min_days")}${colon()}<b>${t("item.days", { n: it.min_days })}</b></li>` : ""}
        </ul>
        <ul class="perks">
          <li>${it.instant_book ? "⚡ " + t("item.instant") : "✋ " + t("item.request")}</li>
          ${it.last_minute ? `<li>⏱️ ${t("item.lastminute")}</li>` : ""}
          ${it.auto_promo ? `<li>🏷️ ${t("item.autopromo", { p: it.auto_promo })}</li>` : ""}
        </ul>
        ${d.promos.length ? `<div class="promo-list"><h3>${t("item.promos")}</h3>${d.promos.map((p) => `<span class="chip chip-promo">${promoRange(p)}</span>`).join("")}</div>` : ""}
        ${it.description ? `<h2>${t("item.description")}</h2><div class="desc">${esc(it.description).replace(/\n/g, "<br>")}</div>` : ""}
        <h2>${t("item.availability")}</h2>
        <div id="cal" class="calbox"></div>
        <h2>${t("item.reviews")}</h2>
        ${d.reviews.length ? `<ul class="reviews">${d.reviews.map((r) => `<li><div><b>${esc(r.author.split(" ")[0])}</b> ${stars(r.rating)} <span class="muted small">${dayFmt(r.created_at.slice(0, 10), { month: "long", year: "numeric" })}</span></div>${r.comment ? `<p>${esc(r.comment)}</p>` : ""}</li>`).join("")}</ul>` : `<p class="muted">${t("item.no_reviews")}</p>`}
      </div>
      <aside class="item-side">
        <div class="book-box" id="bb"></div>
        <a class="owner-card" href="#/membre/${o.id}">
          <span class="avatar" aria-hidden="true">${esc(o.name[0] || "?")}</span>
          <span><span class="muted small">${t("item.owner")}</span><br><b>${esc(o.name)}</b> ${stars(o.rating)}<br><span class="muted small">${esc(o.city)} · ${t("item.since", { d: dayFmt(o.since.slice(0, 10), { month: "long", year: "numeric" }) })}</span></span>
        </a>
      </aside>
    </div></div>`;
  $$(".gal-thumbs button").forEach((b) => b.onclick = () => { $("#gimg").src = photoUrl(b.dataset.p); $$(".gal-thumbs button").forEach((x) => x.classList.toggle("on", x === b)); });

  const inRange = (day) => sel.a && (day === sel.a || (sel.b && day >= sel.a && day <= sel.b));
  const redraw = calendar($("#cal"), days, {
    mode: "pick", sel: inRange,
    onPick(day, render) {
      if (d.mine) return;
      if (!sel.a || sel.b || day < sel.a) { sel.a = day; sel.b = null; }
      else {
        let ok = true;
        for (let x = sel.a; x <= day; x = addDays(x, 1)) if (days.get(x)?.state !== "free") ok = false;
        if (ok) sel.b = day; else { sel.a = day; sel.b = null; }
      }
      render(); box();
      if (sel.b && window.innerWidth < 980) $("#bb").scrollIntoView({ behavior: "smooth", block: "start" });
    },
  });

  async function box() {
    const bb = $("#bb");
    if (d.mine) { bb.innerHTML = `<p>${t("item.mine")}</p><a class="btn btn-green wide" href="#/espace/objet/${it.id}">${t("item.edit")}</a>`; return; }
    const priceHead = `<div class="bb-price">${it.price_day ? `<b>${money(it.price_day)}</b> ${t("card.day")}` : `<b>${t("card.free")}</b>`}</div>`;
    const lm = it.last_minute || days.get(tm)?.state === "free"
      ? `<div class="lm"><p class="small"><b>⏱️ ${t("item.lm")}</b> — ${t("item.lm.help")}</p><div class="row-btns">
          ${it.last_minute && days.get(d.today)?.state === "free" ? `<button type="button" class="btn btn-ghost btn-sm" data-lm="${d.today}">${t("item.lm.today")}${days.get(d.today).percent ? ` -${days.get(d.today).percent}%` : ""}</button>` : ""}
          ${days.get(tm)?.state === "free" ? `<button type="button" class="btn btn-ghost btn-sm" data-lm="${tm}">${t("item.lm.tomorrow")}${days.get(tm).percent ? ` -${days.get(tm).percent}%` : ""}</button>` : ""}
        </div></div>` : "";
    if (!sel.a) { bb.innerHTML = `${priceHead}<p class="muted">${t("item.pick")}</p>${lm}`; wireLm(); return; }
    const end = sel.b || sel.a;
    bb.innerHTML = `${priceHead}<p class="sel-line">${sel.b && sel.b !== sel.a ? t("item.selected", { a: dayFmt(sel.a), b: dayFmt(sel.b) }) : t("item.selected1", { a: dayFmt(sel.a) })}</p>${!sel.b ? `<p class="muted small">${t("item.pick_end")}</p>` : ""}<div id="qt">${loading()}</div>`;
    try {
      const r = await api(`/api/items/${id}/quote?start=${sel.a}&end=${end}`);
      const qd = r.quote;
      const n = qd.days.length;
      $("#qt").innerHTML = `<dl class="qt">
          ${it.price_day ? `<div><dt>${t("item.price_days", { p: money(it.price_day), n })}</dt><dd>${money(qd.full)}</dd></div>` : ""}
          ${qd.discount ? `<div class="disc"><dt>${t("item.discount")}</dt><dd>−${money(qd.discount)}</dd></div>` : ""}
          <div class="tot"><dt>${t("item.total")}</dt><dd>${qd.total ? money(qd.total) : t("card.free")}</dd></div>
        </dl>
        ${qd.deposit ? `<p class="small muted">${t("item.deposit_note", { d: money(qd.deposit) })}</p>` : ""}
        ${S.me ? `<form id="bf"><label class="field"><span>${t("item.message")}</span><textarea name="message" rows="3" maxlength="1500" placeholder="${t("item.message.ph")}"></textarea></label>
          <button class="btn btn-green wide" ${r.available ? "" : "disabled"}>${it.instant_book ? t("item.book") : t("item.ask")}</button></form>
          ${r.available ? "" : `<p class="err">${t("item.unavailable")}</p>`}`
        : `<a class="btn btn-green wide" href="#/connexion?next=${encodeURIComponent("/objet/" + id)}">${t("item.login_to_book")}</a>`}
        <p class="small muted">${t("item.pay_note")}</p>`;
      const bf = $("#bf");
      if (bf) bf.onsubmit = async (e) => {
        e.preventDefault();
        const btn = bf.querySelector("button"); btn.disabled = true;
        try {
          const res = await api("/api/bookings", { method: "POST", json: { item_id: id, start_day: sel.a, end_day: end, message: bf.message.value } });
          sessionStorage.setItem("lk_flash", res.status === "accepted" ? t("bk.done.instant") : t("bk.done.sent"));
          location.hash = "#/reservation/" + res.id;
        } catch (err) { toast(errText(err), "err"); btn.disabled = false; }
      };
    } catch (err) { $("#qt").innerHTML = `<p class="err">${errText(err)}</p>`; }
    wireLm();
  }
  function wireLm() { $$("[data-lm]").forEach((b) => b.onclick = () => { sel.a = sel.b = b.dataset.lm; redraw(); box(); if (window.innerWidth < 980) $("#bb").scrollIntoView({ behavior: "smooth", block: "start" }); }); }
  const pre = q.get("start");
  if (pre && days.get(pre)?.state === "free") { sel.a = pre; const e = q.get("end"); if (e && e >= pre) sel.b = e; redraw(); }
  box();
}

async function pageMember(id) {
  app.innerHTML = loading();
  const [d, list] = await Promise.all([api(`/api/users/${id}`), api(`/api/items?owner=${id}`)]);
  const u = d.user;
  app.innerHTML = `<div class="wrap page">
    <div class="member-head"><span class="avatar big" aria-hidden="true">${esc(u.name[0] || "?")}</span>
      <div><h1>${esc(u.name)}</h1><p class="muted">${esc(u.city)} · ${t("item.since", { d: dayFmt(u.since.slice(0, 10), { month: "long", year: "numeric" }) })} ${u.reviews ? "· " + stars(u.rating) + " " + t("common.reviews_n", { n: u.reviews }) : ""}</p>${u.bio ? `<p>${esc(u.bio)}</p>` : ""}</div></div>
    <h2>${t("user.items")}</h2>${list.items.length ? grid(list.items) : `<p class="muted">${t("user.none")}</p>`}
    <h2>${t("user.reviews")}</h2>${d.reviews.length ? `<ul class="reviews">${d.reviews.map((r) => `<li><div><b>${esc(r.author)}</b> ${stars(r.rating)} <span class="muted small">${esc(r.item || "")}</span></div>${r.comment ? `<p>${esc(r.comment)}</p>` : ""}</li>`).join("")}</ul>` : `<p class="muted">${t("item.no_reviews")}</p>`}
  </div>`;
}

function pageAuth(mode, q) {
  const next = q.get("next") || "/espace";
  if (S.me) { location.hash = "#" + next; return; }
  const signup = mode === "signup";
  app.innerHTML = `<div class="wrap auth"><form class="auth-card" id="af" novalidate>
    <h1>${t(signup ? "auth.signup.title" : "auth.login.title")}</h1>
    ${signup ? `<label class="field"><span>${t("auth.name")}</span><input name="name" required autocomplete="name"></label>` : ""}
    <label class="field"><span>${t("auth.email")}</span><input name="email" type="email" required autocomplete="email"></label>
    <label class="field"><span>${t("auth.password")}</span><input name="password" type="password" required minlength="${signup ? 8 : 1}" autocomplete="${signup ? "new-password" : "current-password"}">${signup ? `<small>${t("auth.password.help")}</small>` : ""}</label>
    ${signup ? cityField("city", "", "postal_code", "", false) : ""}
    <p class="err" id="aerr" role="alert"></p>
    <button class="btn btn-green wide">${t(signup ? "auth.signup" : "auth.login")}</button>
    <p class="small center">${t(signup ? "auth.to_login" : "auth.to_signup")}</p>
    ${signup ? `<p class="small muted center">${t("auth.terms")}</p>` : ""}
  </form></div>`;
  const f = $("#af");
  $$(".small a", f).forEach((a) => a.href += "?next=" + encodeURIComponent(next));
  if (signup) wireCity(f);
  f.onsubmit = async (e) => {
    e.preventDefault();
    const btn = f.querySelector("button.btn"); btn.disabled = true;
    try {
      await api(`/api/auth/${signup ? "signup" : "login"}`, { method: "POST", json: { ...formData(f), lang: S.lang }, auth: false });
      await refreshMe();
      location.hash = "#" + next;
    } catch (err) { $("#aerr").textContent = errText(err); btn.disabled = false; }
  };
}

// ----- Espace personnel -----
const TABS = ["overview", "items", "requests", "rentals", "profile"];
function bookingRow(b, role) {
  const other = role === "owner" ? t("bk.with_renter", { n: esc(b.renter_name) }) : t("bk.with_owner", { n: esc(b.owner_name) });
  const actions = role === "owner" && b.status === "pending"
    ? `<button class="btn btn-green btn-sm" data-act="accept" data-id="${b.id}">${t("bk.accept")}</button><button class="btn btn-ghost btn-sm" data-act="decline" data-id="${b.id}">${t("bk.decline")}</button>` : "";
  return `<li class="bk-row">
    <a class="bk-thumb ${b.item_photo ? "" : "ph-x"}" href="#/reservation/${b.id}">${b.item_photo ? `<img src="${photoUrl(b.item_photo)}" alt="" loading="lazy">` : "🧰"}</a>
    <div class="bk-info"><a href="#/reservation/${b.id}"><b>${esc(b.item_title)}</b></a>
      <span class="muted small">${other} · ${t("bk.dates", { a: dayFmt(b.start_day), b: dayFmt(b.end_day) })} · ${b.total ? money(b.total) : t("card.free")}</span>
      <span><span class="pill pill-${b.status}">${t("bk.status." + b.status)}</span>${b.last_minute && b.status === "pending" ? ` <span class="pill pill-lm">⏱️ ${t("bk.lastminute")}</span>` : ""}${b.unread ? ` <span class="pill pill-msg">✉ ${b.unread}</span>` : ""}</span>
    </div>
    <div class="bk-acts">${actions}<a class="btn btn-ghost btn-sm" href="#/reservation/${b.id}">${t("bk.open")}</a></div></li>`;
}
function wireBookingActions(root, after) {
  $$("[data-act]", root).forEach((b) => b.onclick = async () => {
    b.disabled = true;
    try { await api(`/api/bookings/${b.dataset.id}/action`, { method: "POST", json: { action: b.dataset.act } }); await refreshMe(); header(); after(); }
    catch (e) { toast(errText(e), "err"); b.disabled = false; }
  });
}

async function pageSpace(q) {
  if (!S.me) { location.hash = "#/connexion?next=/espace"; return; }
  const tab = TABS.includes(q.get("tab")) ? q.get("tab") : "overview";
  app.innerHTML = `<div class="wrap page">
    <div class="space-head"><div><h1>${t("dash.hello", { name: esc(S.me.name.split(" ")[0]) })}</h1><p class="muted">${t("dash.lead")}</p></div>
      <div class="row-btns"><a class="btn btn-sun" href="#/espace/objet/nouveau">+ ${t("dash.add")}</a><button class="btn btn-ghost" id="lo">${t("nav.logout")}</button></div></div>
    <nav class="tabs" role="tablist">${TABS.map((k) => `<a role="tab" aria-selected="${k === tab}" class="${k === tab ? "on" : ""}" href="#/espace?tab=${k}">${t("dash.tab." + k)}${k === "requests" && S.pending ? ` <b class="badge">${S.pending}</b>` : ""}</a>`).join("")}</nav>
    <div id="tab">${loading()}</div></div>`;
  $("#lo").onclick = async () => { await api("/api/auth/logout", { method: "POST", json: {} }); S.me = null; location.hash = "#/"; };
  const el = $("#tab");
  const reload = () => pageSpace(q);

  if (tab === "overview") {
    const [mine, req, rent] = await Promise.all([api("/api/my/items"), api("/api/bookings?role=owner"), api("/api/bookings?role=renter")]);
    const pending = req.bookings.filter((b) => b.status === "pending");
    const upcoming = [...req.bookings, ...rent.bookings].filter((b) => b.status === "accepted").sort((a, b) => a.start_day.localeCompare(b.start_day));
    const earned = mine.items.reduce((s, i) => s + i.earned, 0);
    const sugg = mine.items.filter((i) => i.suggest_promo);
    el.innerHTML = `
      <div class="stats">
        <div><b>${mine.items.filter((i) => i.status === "active").length}</b><span>${t("dash.stat.items")}</span></div>
        <div class="${pending.length ? "hot" : ""}"><b>${pending.length}</b><span>${t("dash.stat.pending")}</span></div>
        <div><b>${upcoming.length}</b><span>${t("dash.stat.upcoming")}</span></div>
        <div><b>${money(earned)}</b><span>${t("dash.stat.earned")}</span></div>
      </div>
      ${sugg.length ? `<section class="panel panel-sun"><h2>🏷️ ${t("dash.tomorrow")}</h2><p class="muted">${t("dash.tomorrow.lead")} <b>${dayFmt(mine.tomorrow, { weekday: "long", day: "numeric", month: "long" })}</b></p>
        <ul class="sugg">${sugg.map((i) => `<li><span><b>${esc(i.title)}</b> <span class="muted small">${money(i.price_day)} ${t("card.day")}</span></span>
          <span class="row-btns">${[10, 20, 30].map((p) => `<button class="btn btn-sm ${p === 20 ? "btn-sun" : "btn-ghost"}" data-promo="${i.id}" data-p="${p}">${t("dash.promo_for_tomorrow", { p })} · ${money(Math.round(i.price_day * (100 - p) / 100))}</button>`).join("")}</span></li>`).join("")}</ul></section>` : ""}
      <section class="panel"><h2>${t("dash.todo")}</h2>${pending.length ? `<ul class="bk-list">${pending.map((b) => bookingRow(b, "owner")).join("")}</ul>` : `<p class="muted">${t("dash.todo.none")}</p>`}</section>
      ${upcoming.length ? `<section class="panel"><h2>${t("dash.stat.upcoming")}</h2><ul class="bk-list">${upcoming.slice(0, 6).map((b) => bookingRow(b, b.owner_id === S.me.id ? "owner" : "renter")).join("")}</ul></section>` : ""}
      ${!mine.items.length ? empty(t("dash.items.none"), `<a class="btn btn-green" href="#/espace/objet/nouveau">${t("dash.items.first")}</a>`) : ""}`;
    wireBookingActions(el, reload);
    $$("[data-promo]", el).forEach((b) => b.onclick = async () => {
      b.disabled = true;
      try {
        await api(`/api/items/${b.dataset.promo}/promos`, { method: "POST", json: { start_day: mine.tomorrow, end_day: mine.tomorrow, percent: Number(b.dataset.p) } });
        toast(t("dash.promo_done", { p: b.dataset.p })); reload();
      } catch (e) { toast(errText(e), "err"); b.disabled = false; }
    });
  } else if (tab === "items") {
    const mine = await api("/api/my/items");
    el.innerHTML = mine.items.length ? `<ul class="my-items">${mine.items.map((i) => `<li>
        <a class="bk-thumb ${i.photo ? "" : "ph-x"}" href="#/espace/objet/${i.id}">${i.photo ? `<img src="${photoUrl(i.photo)}" alt="" loading="lazy">` : CATS[i.category]}</a>
        <div class="bk-info"><a href="#/espace/objet/${i.id}"><b>${esc(i.title)}</b></a>
          <span class="muted small">${i.price_day ? money(i.price_day) + " " + t("card.day") : t("card.free")} · ${esc(i.city)}</span>
          <span><span class="pill ${i.status === "active" ? "pill-accepted" : "pill-cancelled"}">${t(i.status === "active" ? "dash.item.active" : "dash.item.paused")}</span>
          ${i.pending ? ` <span class="pill pill-pending">${t("dash.item.pending", { n: i.pending })}</span>` : ""}${i.upcoming ? ` <span class="pill">${t("dash.item.upcoming", { n: i.upcoming })}</span>` : ""}
          ${i.promo_tomorrow ? ` <span class="pill pill-promo">-${i.promo_tomorrow}% ${t("card.tomorrow")}</span>` : ""}</span></div>
        <div class="bk-acts"><a class="btn btn-ghost btn-sm" href="#/objet/${i.id}">${t("edit.view")}</a><a class="btn btn-green btn-sm" href="#/espace/objet/${i.id}">${t("item.edit")}</a></div></li>`).join("")}</ul>`
      : empty(t("dash.items.none"), `<a class="btn btn-green" href="#/espace/objet/nouveau">${t("dash.items.first")}</a>`);
  } else if (tab === "requests" || tab === "rentals") {
    const role = tab === "requests" ? "owner" : "renter";
    const r = await api("/api/bookings?role=" + role);
    el.innerHTML = r.bookings.length ? `<ul class="bk-list">${r.bookings.map((b) => bookingRow(b, role)).join("")}</ul>`
      : empty(t(tab === "requests" ? "dash.requests.none" : "dash.rentals.none"), tab === "rentals" ? `<a class="btn btn-green" href="#/explorer">${t("nav.explore")}</a>` : "");
    wireBookingActions(el, reload);
  } else {
    const u = S.me;
    el.innerHTML = `<form class="panel form narrow" id="pf">
      <label class="field"><span>${t("auth.name")}</span><input name="name" value="${esc(u.name)}" required></label>
      ${cityField("city", u.city, "postal_code", u.postal_code, false)}
      <label class="field"><span>${t("dash.profile.phone")}</span><input name="phone" type="tel" value="${esc(u.phone)}" autocomplete="tel"></label>
      <label class="field"><span>${t("dash.profile.bio")}</span><textarea name="bio" rows="4" maxlength="600">${esc(u.bio)}</textarea></label>
      <label class="field"><span>${t("dash.profile.lang")}</span><select name="lang">${["fr", "nl", "en"].map((l) => `<option value="${l}" ${u.lang === l ? "selected" : ""}>${{ fr: "Français", nl: "Nederlands", en: "English" }[l]}</option>`).join("")}</select></label>
      <p class="muted small">${esc(u.email)}</p>
      <button class="btn btn-green">${t("dash.profile.save")}</button></form>`;
    const f = $("#pf"); wireCity(f);
    f.onsubmit = async (e) => {
      e.preventDefault();
      try { await api("/api/me", { method: "PUT", json: formData(f) }); await refreshMe(); toast(t("dash.profile.saved")); }
      catch (err) { toast(errText(err), "err"); }
    };
  }
}

// Réduit une photo côté navigateur avant envoi (1600 px, JPEG).
function shrink(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => b ? resolve(b) : reject(new Error("bad_image")), "image/jpeg", 0.85);
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => reject(new Error("bad_image"));
    img.src = URL.createObjectURL(file);
  });
}

async function pageEdit(id) {
  if (!S.me) { location.hash = "#/connexion?next=/espace/objet/" + id; return; }
  const isNew = id === "nouveau";
  let d = null;
  if (!isNew) { app.innerHTML = loading(); d = await api(`/api/items/${id}`); if (!d.mine) { location.hash = "#/objet/" + id; return; } }
  const it = d ? d.item : { title: "", description: "", category: "diy", city: S.me.city, postal_code: S.me.postal_code, price_day: 500, deposit: 0, min_days: 1, instant_book: false, last_minute: true, auto_promo: 0, status: "active", photos: [] };
  const flash = sessionStorage.getItem("lk_flash"); sessionStorage.removeItem("lk_flash");
  app.innerHTML = `<div class="wrap page edit-page">
    <a class="back" href="#/espace?tab=items">← ${t("dash.tab.items")}</a>
    <h1>${isNew ? t("edit.new") : t("edit.title", { t: esc(it.title) })}</h1>
    ${flash ? `<p class="notice">${esc(flash)}</p>` : ""}
    <div class="edit-layout">
      <form class="panel form" id="ef">
        <label class="field"><span>${t("edit.f.title")}</span><input name="title" value="${esc(it.title)}" required maxlength="90" placeholder="${t("edit.f.title.ph")}"></label>
        <label class="field"><span>${t("edit.f.category")}</span><select name="category">${Object.keys(CATS).map((c) => `<option value="${c}" ${it.category === c ? "selected" : ""}>${CATS[c]} ${t("cat." + c)}</option>`).join("")}</select></label>
        <label class="field"><span>${t("edit.f.description")}</span><textarea name="description" rows="5" maxlength="3000" placeholder="${t("edit.f.description.ph")}">${esc(it.description)}</textarea></label>
        <div class="row3">
          <label class="field"><span>${t("edit.f.price")}</span><input name="price_day" type="number" min="0" max="1000" step="0.5" value="${it.price_day / 100}" inputmode="decimal"><small>${t("edit.f.price.help")}</small></label>
          <label class="field"><span>${t("edit.f.deposit")}</span><input name="deposit" type="number" min="0" max="5000" step="1" value="${it.deposit / 100}" inputmode="decimal"></label>
          <label class="field"><span>${t("edit.f.min")}</span><input name="min_days" type="number" min="1" max="30" value="${it.min_days}" inputmode="numeric"></label>
        </div>
        ${cityField("city", it.city, "postal_code", it.postal_code)}
        <label class="switch"><input type="checkbox" name="instant_book" ${it.instant_book ? "checked" : ""}><span><b>${t("edit.f.instant")}</b><small>${t("edit.f.instant.help")}</small></span></label>
        <label class="switch"><input type="checkbox" name="last_minute" ${it.last_minute ? "checked" : ""}><span><b>${t("edit.f.lastminute")}</b><small>${t("edit.f.lastminute.help")}</small></span></label>
        <label class="field"><span>${t("edit.f.autopromo")}</span><select name="auto_promo">${[0, 10, 15, 20, 25, 30, 40, 50].map((p) => `<option value="${p}" ${Number(it.auto_promo) === p ? "selected" : ""}>${p ? "-" + p + "%" : t("edit.f.autopromo.none")}</option>`).join("")}</select><small>${t("edit.f.autopromo.help")}</small></label>
        <label class="switch"><input type="checkbox" name="status" ${it.status === "active" ? "checked" : ""}><span><b>${t("edit.f.status")}</b></span></label>
        <div class="row-btns"><button class="btn btn-green">${isNew ? t("edit.create") : t("edit.save")}</button>
          ${isNew ? "" : `<a class="btn btn-ghost" href="#/objet/${id}">${t("edit.view")}</a><button type="button" class="btn btn-danger" id="del">${t("edit.delete")}</button>`}</div>
      </form>
      ${isNew ? "" : `<div class="edit-side">
        <section class="panel"><h2>${t("edit.photos")}</h2><p class="muted small">${t("edit.photos.help")}</p><div id="ph"></div></section>
        <section class="panel"><h2>${t("edit.cal")}</h2><p class="muted small">${t("edit.cal.help")}</p><div id="ecal" class="calbox"></div></section>
        <section class="panel"><h2>${t("edit.promos")}</h2><p class="muted small">${t("edit.promos.help")}</p><div id="pr"></div></section>
      </div>`}
    </div></div>`;
  const f = $("#ef"); wireCity(f);
  f.onsubmit = async (e) => {
    e.preventDefault();
    const v = formData(f); v.status = v.status ? "active" : "paused";
    const btn = f.querySelector(".btn-green"); btn.disabled = true;
    try {
      if (isNew) { const r = await api("/api/items", { method: "POST", json: v }); sessionStorage.setItem("lk_flash", t("edit.after_create")); location.hash = "#/espace/objet/" + r.id; }
      else { await api(`/api/items/${id}`, { method: "PUT", json: v }); toast(t("edit.saved")); btn.disabled = false; }
    } catch (err) { toast(errText(err), "err"); btn.disabled = false; }
  };
  if (isNew) return;
  $("#del").onclick = async () => {
    if (!confirm(t("edit.delete.confirm"))) return;
    try { await api(`/api/items/${id}`, { method: "DELETE" }); location.hash = "#/espace?tab=items"; } catch (err) { toast(errText(err), "err"); }
  };

  // Photos
  let photos = it.photos;
  const drawPhotos = () => {
    $("#ph").innerHTML = `<div class="ph-grid">${photos.map((p, i) => `<figure><img src="${photoUrl(p)}" alt="">
        <figcaption>${i ? `<button type="button" class="link" data-cover="${i}">${t("edit.photos.cover")}</button>` : `<span class="pill">★</span>`}<button type="button" class="link danger" data-rm="${i}">${t("edit.photos.remove")}</button></figcaption></figure>`).join("")}
      ${photos.length < 8 ? `<label class="ph-add"><input type="file" accept="image/*" multiple hidden><span>＋<br>${t("edit.photos.add")}</span></label>` : ""}</div>`;
    const save = async (next) => { try { photos = (await api(`/api/items/${id}/photos`, { method: "PUT", json: { photos: next } })).photos; drawPhotos(); } catch (e) { toast(errText(e), "err"); } };
    $$("[data-cover]").forEach((b) => b.onclick = () => { const n = [...photos]; const [x] = n.splice(+b.dataset.cover, 1); n.unshift(x); save(n); });
    $$("[data-rm]").forEach((b) => b.onclick = () => save(photos.filter((_, i) => i !== +b.dataset.rm)));
    const input = $("#ph input[type=file]");
    if (input) input.onchange = async () => {
      const lab = input.closest(".ph-add"); lab.querySelector("span").textContent = t("edit.photos.uploading");
      for (const file of [...input.files].slice(0, 8 - photos.length)) {
        try { photos = (await api(`/api/items/${id}/photos`, { method: "POST", blob: await shrink(file) })).photos; } catch (e) { toast(errText(e), "err"); }
      }
      drawPhotos();
    };
  };
  drawPhotos();

  // Calendrier des indisponibilités
  const days = new Map(d.calendar.map((c) => [c.day, c]));
  const blockCal = () => calendar($("#ecal"), days, {
    mode: "block",
    async onPick(day, render) {
      const info = days.get(day);
      const block = info.state === "free";
      info.state = block ? "blocked" : "free"; render();
      try { await api(`/api/items/${id}/blocks`, { method: "PUT", json: block ? { add: [day] } : { remove: [day] } }); }
      catch (e) { info.state = block ? "free" : "blocked"; render(); toast(errText(e), "err"); }
    },
  });
  blockCal();

  // Promotions
  const drawPromos = (list) => {
    const today = todayBE();
    $("#pr").innerHTML = `${list.length ? `<ul class="promo-rows">${list.map((p) => `<li><span class="chip chip-promo">${promoRange(p)}</span><button type="button" class="link danger" data-del="${p.id}">${t("edit.photos.remove")}</button></li>`).join("")}</ul>` : `<p class="muted small">${t("edit.promos.none")}</p>`}
      <form id="pf2" class="promo-form">
        <label class="field"><span>${t("search.from")}</span><input type="date" name="start_day" min="${today}" value="${addDays(today, 1)}" required></label>
        <label class="field"><span>${t("search.to")}</span><input type="date" name="end_day" min="${today}" value="${addDays(today, 1)}" required></label>
        <label class="field"><span>${t("edit.promos.percent")}</span><input type="number" name="percent" min="5" max="70" value="20" required></label>
        <button class="btn btn-sun">${t("edit.promos.add")}</button></form>`;
    const reloadPromos = async () => { const r = await api(`/api/items/${id}`); r.calendar.forEach((c) => days.set(c.day, c)); drawPromos(r.promos); blockCal(); };
    $$("[data-del]").forEach((b) => b.onclick = async () => { await api(`/api/items/${id}/promos/${b.dataset.del}`, { method: "DELETE" }); reloadPromos(); });
    $("#pf2").onsubmit = async (e) => {
      e.preventDefault();
      const v = formData(e.target);
      try { await api(`/api/items/${id}/promos`, { method: "POST", json: { ...v, percent: Number(v.percent) } }); reloadPromos(); } catch (err) { toast(errText(err), "err"); }
    };
  };
  drawPromos(d.promos);
}

async function pageBooking(id) {
  if (!S.me) { location.hash = "#/connexion?next=/reservation/" + id; return; }
  app.innerHTML = loading();
  const d = await api(`/api/bookings/${id}`);
  const b = d.booking, o = d.other, role = d.role;
  const flash = sessionStorage.getItem("lk_flash"); sessionStorage.removeItem("lk_flash");
  const can = {
    accept: role === "owner" && b.status === "pending",
    cancel: b.status === "accepted" || (b.status === "pending" && role === "renter"),
    complete: b.status === "accepted" && b.start_day <= d.today,
    review: b.status === "completed" && !d.my_review,
  };
  app.innerHTML = `<div class="wrap page bk-page">
    <a class="back" href="#/espace?tab=${role === "owner" ? "requests" : "rentals"}">← ${t("nav.space")}</a>
    ${flash ? `<p class="notice notice-ok">${esc(flash)}</p>` : ""}
    <div class="bk-head">
      <a class="bk-thumb big ${b.item_photo ? "" : "ph-x"}" href="#/objet/${b.item_id}">${b.item_photo ? `<img src="${photoUrl(b.item_photo)}" alt="">` : "🧰"}</a>
      <div><p class="kicker">${t("bk.title")} · <span class="pill pill-${b.status}">${t("bk.status." + b.status)}</span>${b.last_minute ? ` <span class="pill pill-lm">⏱️ ${t("bk.lastminute")}</span>` : ""}</p>
        <h1><a href="#/objet/${b.item_id}">${esc(b.item_title)}</a></h1>
        <p class="muted">${role === "owner" ? t("bk.with_renter", { n: esc(o.name) }) : t("bk.with_owner", { n: esc(o.name) })} · ${esc(b.item_city)}</p></div>
    </div>
    <div class="bk-layout">
      <div>
        <section class="panel"><h2>${t("bk.messages")}</h2>
          <div class="thread">${d.messages.length ? d.messages.map((m) => `<div class="msg ${m.sender_id === S.me.id ? "me" : ""}"><p>${esc(m.body).replace(/\n/g, "<br>")}</p><span class="small muted">${m.sender_id === S.me.id ? t("bk.you") : esc(o.name.split(" ")[0])} · ${new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(m.created_at))}</span></div>`).join("") : `<p class="muted">${t("bk.msg.none")}</p>`}</div>
          <form id="mf" class="msg-form"><textarea name="body" rows="2" maxlength="1500" placeholder="${t("bk.msg.ph")}" required></textarea><button class="btn btn-green">${t("bk.msg.send")}</button></form>
        </section>
        ${can.review ? `<section class="panel"><h2>${t("bk.review")}</h2><form id="rf">
            <p>${t(role === "owner" ? "bk.review.on_renter" : "bk.review.on_owner", { n: esc(o.name.split(" ")[0]) })}</p>
            <div class="rating" role="radiogroup">${[5, 4, 3, 2, 1].map((n) => `<input type="radio" name="rating" id="r${n}" value="${n}" ${n === 5 ? "checked" : ""}><label for="r${n}" title="${n}/5">★</label>`).join("")}</div>
            <label class="field"><span>${t("bk.review.comment")}</span><textarea name="comment" rows="3" maxlength="1000"></textarea></label>
            <button class="btn btn-green">${t("bk.review.send")}</button></form></section>` : ""}
        ${d.my_review || d.their_review ? `<section class="panel"><ul class="reviews">
            ${d.my_review ? `<li><b>${t("bk.review.mine")}</b> ${stars(d.my_review.rating)}${d.my_review.comment ? `<p>${esc(d.my_review.comment)}</p>` : ""}</li>` : ""}
            ${d.their_review ? `<li><b>${t("bk.review.theirs")}</b> ${stars(d.their_review.rating)}${d.their_review.comment ? `<p>${esc(d.their_review.comment)}</p>` : ""}</li>` : ""}</ul></section>` : ""}
      </div>
      <aside>
        <section class="panel"><h2>${t("bk.summary")}</h2>
          <dl class="qt">
            <div><dt>${t("search.from")}</dt><dd>${dayFmt(b.start_day, { weekday: "long", day: "numeric", month: "long" })}</dd></div>
            <div><dt>${t("search.to")}</dt><dd>${dayFmt(b.end_day, { weekday: "long", day: "numeric", month: "long" })}</dd></div>
            ${b.discount ? `<div class="disc"><dt>${t("item.discount")}</dt><dd>−${money(b.discount)}</dd></div>` : ""}
            <div class="tot"><dt>${t("item.total")}</dt><dd>${b.total ? money(b.total) : t("card.free")}</dd></div>
            ${b.deposit ? `<div><dt>${t("item.deposit")}</dt><dd>${money(b.deposit)}</dd></div>` : ""}
          </dl>
          <div class="row-btns col">
            ${can.accept ? `<button class="btn btn-green" data-act="accept">${t("bk.accept")}</button><button class="btn btn-ghost" data-act="decline">${t("bk.decline")}</button>` : ""}
            ${can.complete ? `<button class="btn btn-green" data-act="complete">${t("bk.complete")}</button>` : ""}
            ${can.cancel ? `<button class="btn btn-danger" data-act="cancel">${t("bk.cancel")}</button>` : ""}
          </div></section>
        <section class="panel"><h2>${t("bk.contact")}</h2>
          ${o.phone || o.email ? `<p><b>${esc(o.name)}</b><br>${o.phone ? `<a href="tel:${esc(o.phone)}">${esc(o.phone)}</a><br>` : ""}${o.email ? `<a href="mailto:${esc(o.email)}">${esc(o.email)}</a>` : ""}</p>` : `<p class="muted small">${t("bk.contact.hidden")}</p>`}
          <p class="small muted">${t("footer.safety")}</p></section>
      </aside>
    </div></div>`;
  const thread = $(".thread"); thread.scrollTop = thread.scrollHeight;
  $$("[data-act]").forEach((btn) => btn.onclick = async () => {
    if (btn.dataset.act === "cancel" && !confirm(t("bk.cancel.confirm"))) return;
    btn.disabled = true;
    try { await api(`/api/bookings/${id}/action`, { method: "POST", json: { action: btn.dataset.act } }); await refreshMe(); header(); pageBooking(id); }
    catch (e) { toast(errText(e), "err"); btn.disabled = false; }
  });
  $("#mf").onsubmit = async (e) => {
    e.preventDefault();
    try { await api(`/api/bookings/${id}/messages`, { method: "POST", json: { body: e.target.body.value } }); pageBooking(id); }
    catch (err) { toast(errText(err), "err"); }
  };
  const rf = $("#rf");
  if (rf) rf.onsubmit = async (e) => {
    e.preventDefault();
    const v = formData(rf);
    v.rating = Number(rf.querySelector("input[name=rating]:checked").value);
    try { await api(`/api/bookings/${id}/review`, { method: "POST", json: v }); pageBooking(id); } catch (err) { toast(errText(err), "err"); }
  };
}

// ---------- Routeur ----------
async function route() {
  const [path, qs] = location.hash.replace(/^#\/?/, "").split("?");
  const q = new URLSearchParams(qs || "");
  const p = path.split("/").filter(Boolean);
  document.documentElement.lang = S.lang;
  document.title = "Lokalo — " + t("home.kicker");
  header();
  window.scrollTo(0, 0);
  try {
    if (!p.length) await pageHome();
    else if (p[0] === "explorer") await pageSearch(q);
    else if (p[0] === "bons-plans") await pageDeals();
    else if (p[0] === "objet" && p[1]) await pageItem(p[1], q);
    else if (p[0] === "membre" && p[1]) await pageMember(p[1]);
    else if (p[0] === "connexion") pageAuth("login", q);
    else if (p[0] === "inscription") pageAuth("signup", q);
    else if (p[0] === "espace" && p[1] === "objet" && p[2]) await pageEdit(p[2]);
    else if (p[0] === "espace") await pageSpace(q);
    else if (p[0] === "reservation" && p[1]) await pageBooking(p[1]);
    else throw Object.assign(new Error("not_found"), { status: 404 });
  } catch (e) {
    if (e.status === 401) return;
    app.innerHTML = `<div class="wrap page">${empty(e.status === 404 ? t("common.notfound") : errText(e), `<a class="btn btn-green" href="#/">${t("common.home")}</a>`)}</div>`;
  }
}

document.body.insertAdjacentHTML("beforeend", `<datalist id="lk-cities">${CITIES.map(([n, cp]) => `<option value="${esc(n)}">${cp}</option>`).join("")}</datalist>`);
window.addEventListener("hashchange", route);
refreshMe().then(route);
setInterval(async () => { if (!S.me || document.hidden) return; const before = S.pending + S.unread; await refreshMe(); if (S.pending + S.unread !== before) header(); }, 60000);
})();

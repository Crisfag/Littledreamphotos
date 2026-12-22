// Client HTTP vers l'API d'administration du Worker. Utilisé par la CLI
// (prepare.mjs, detect.mjs) et par le serveur d'admin local — jamais par le
// navigateur : les identifiants et le jeton de session ne doivent circuler
// que côté serveur.
//
// Deux façons de s'authentifier :
//  - { email, password } : la CLI, qui possède le mot de passe. La connexion
//    se fait à la demande, au premier appel, et se renouvelle automatiquement
//    si la session a expiré entre-temps.
//  - { token } : l'admin-server hébergé, qui a déjà obtenu ce jeton via le
//    formulaire de connexion du visiteur et n'a jamais son mot de passe.
//    Une session expirée remonte alors telle quelle (401) plutôt que d'être
//    masquée par une tentative de reconnexion impossible.

export class WorkerClient {
  constructor({ api, email, password, token }) {
    if (!api) throw new Error("URL de l'API manquante (GALERIE_API)");
    if (!token && (!email || !password)) {
      throw new Error("Identifiants manquants : passez token, ou email + password (GALERIE_EMAIL / GALERIE_PASSWORD)");
    }
    this.base = api.replace(/\/$/, "");
    this.email = email;
    this.password = password;
    this.token = token || null;
    this.canRelogin = Boolean(email && password);
  }

  async login() {
    if (!this.canRelogin) {
      const err = new Error("Session expirée");
      err.status = 401;
      throw err;
    }
    const response = await fetch(`${this.base}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: this.email, password: this.password }),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      const err = new Error(`Connexion refusée (${response.status}) ${detail}`);
      err.status = response.status;
      throw err;
    }
    const data = await response.json();
    this.token = data.token;
    return this.token;
  }

  async request(method, path, body, raw = false) {
    if (!this.token) await this.login();

    const send = () =>
      fetch(`${this.base}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${this.token}`,
          ...(raw
            ? { "content-type": "application/octet-stream" }
            : body ? { "content-type": "application/json" } : {}),
        },
        body: raw ? body : body !== undefined ? JSON.stringify(body) : undefined,
      });

    let response = await send();
    // Session expirée en cours de route (le serveur d'admin peut tourner des
    // heures) : on se reconnecte une fois et on rejoue la requête — possible
    // seulement si on a le mot de passe (mode email/password).
    if (response.status === 401 && this.canRelogin) {
      await this.login();
      response = await send();
    }
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      const err = new Error(`${method} ${path} → ${response.status} ${detail}`);
      err.status = response.status;
      err.detail = detail;
      throw err;
    }
    return response.status === 204 ? null : response.json();
  }

  me() {
    return this.request("GET", "/api/auth/me");
  }

  connectStripe(returnUrl, refreshUrl, country) {
    return this.request("POST", "/api/admin/stripe/connect", { returnUrl, refreshUrl, ...(country ? { country } : {}) });
  }

  refreshStripeStatus() {
    return this.request("POST", "/api/admin/stripe/refresh");
  }

  setBillingProfile(data) {
    return this.request("POST", "/api/admin/billing", data);
  }

  setStudioName(studioName) {
    return this.request("POST", "/api/admin/account", { studioName });
  }

  setName(firstName, lastName) {
    return this.request("POST", "/api/admin/account/name", { firstName, lastName });
  }

  changePassword(currentPassword, newPassword) {
    return this.request("POST", "/api/admin/account/password", { currentPassword, newPassword });
  }

  requestEmailChange(newEmail, password) {
    return this.request("POST", "/api/admin/account/email", { newEmail, password });
  }

  setDefaults(defaultLayout) {
    return this.request("POST", "/api/admin/account/defaults", { defaultLayout });
  }

  setSubdomain(subdomain) {
    return this.request("POST", "/api/admin/account/subdomain", { subdomain });
  }

  setReminders(enabled) {
    return this.request("POST", "/api/admin/account/reminders", { enabled: Boolean(enabled) });
  }

  listInvoices() {
    return this.request("GET", "/api/admin/invoices");
  }

  stats() {
    return this.request("GET", "/api/admin/stats");
  }

  ownerPhotographers() {
    return this.request("GET", "/api/owner/photographers");
  }

  ownerRunReminders() {
    return this.request("POST", "/api/owner/reminders/run");
  }

  ownerStats() {
    return this.request("GET", "/api/owner/stats");
  }

  listGalleries() {
    return this.request("GET", "/api/admin/galleries");
  }

  getGallery(slug) {
    return this.request("GET", `/api/admin/galleries/${encodeURIComponent(slug)}`);
  }

  createGallery(data) {
    return this.request("POST", "/api/admin/galleries", data);
  }

  deleteGallery(slug) {
    return this.request("DELETE", `/api/admin/galleries/${encodeURIComponent(slug)}`);
  }

  regeneratePassword(slug, password) {
    return this.request("POST", `/api/admin/galleries/${encodeURIComponent(slug)}/password`, { password });
  }

  setBackgroundColor(slug, color) {
    return this.request("POST", `/api/admin/galleries/${encodeURIComponent(slug)}/background/color`, { color });
  }

  setBackgroundImage(slug, buffer) {
    return this.request("PUT", `/api/admin/galleries/${encodeURIComponent(slug)}/background/image`, buffer, true);
  }

  resetBackground(slug) {
    return this.request("DELETE", `/api/admin/galleries/${encodeURIComponent(slug)}/background`);
  }

  setLayout(slug, layout) {
    return this.request("POST", `/api/admin/galleries/${encodeURIComponent(slug)}/layout`, { layout });
  }

  setMusic(slug, buffer, name) {
    return this.request(
      "PUT",
      `/api/admin/galleries/${encodeURIComponent(slug)}/music?name=${encodeURIComponent(name)}`,
      buffer,
      true
    );
  }

  deleteMusic(slug) {
    return this.request("DELETE", `/api/admin/galleries/${encodeURIComponent(slug)}/music`);
  }

  setQuota(slug, includedPhotos, extraPhotoPrice) {
    return this.request("POST", `/api/admin/galleries/${encodeURIComponent(slug)}/quota`, { includedPhotos, extraPhotoPrice });
  }

  addPhoto(slug, photo) {
    return this.request("POST", `/api/admin/galleries/${encodeURIComponent(slug)}/photos`, photo);
  }

  deletePhoto(slug, photoId) {
    return this.request("DELETE", `/api/admin/galleries/${encodeURIComponent(slug)}/photos/${encodeURIComponent(photoId)}`);
  }

  // Fichier d'impression (boutique de tirages) : pleine définition, jamais
  // servi au client — seul le labo le télécharge, pour une commande payée.
  putOriginal(photoId, buffer) {
    return this.request("PUT", `/api/admin/photos/${encodeURIComponent(photoId)}/original`, buffer, true);
  }

  // Boutique : appels JSON génériques sous /api/admin/shop… et
  // /api/admin/print-orders… (le Worker valide et cloisonne tout).
  shopRequest(method, subPath, body) {
    return this.request(method, `/api/admin/${subPath}`, body);
  }

  setGalleryShop(slug, enabled) {
    return this.request("POST", `/api/admin/galleries/${encodeURIComponent(slug)}/shop`, { enabled: Boolean(enabled) });
  }

  putTile(photoId, level, col, row, buffer) {
    return this.request("PUT", `/api/admin/tiles/${photoId}/${level}/${col}/${row}`, buffer, true);
  }

  // Fichier d'impression d'une photo (JPEG pleine définition), ou null.
  async getOriginal(photoId) {
    if (!this.token) await this.login();
    const url = `${this.base}/api/admin/photos/${encodeURIComponent(photoId)}/original`;
    let response = await fetch(url, { headers: { authorization: `Bearer ${this.token}` } });
    if (response.status === 401 && this.canRelogin) {
      await this.login();
      response = await fetch(url, { headers: { authorization: `Bearer ${this.token}` } });
    }
    return response.ok ? Buffer.from(await response.arrayBuffer()) : null;
  }

  // Renvoie la réponse brute (pas de JSON) : c'est un flux d'octets JPEG.
  async getTileResponse(photoId, level, col, row) {
    if (!this.token) await this.login();
    let response = await fetch(`${this.base}/api/admin/tiles/${photoId}/${level}/${col}/${row}`, {
      headers: { authorization: `Bearer ${this.token}` },
    });
    if (response.status === 401 && this.canRelogin) {
      await this.login();
      response = await fetch(`${this.base}/api/admin/tiles/${photoId}/${level}/${col}/${row}`, {
        headers: { authorization: `Bearer ${this.token}` },
      });
    }
    return response;
  }

  // Renvoie la réponse brute (pas de JSON) : un flux d'octets PDF.
  // Photo du portfolio (vignette de l'admin, même si le portfolio n'est pas publié).
  async getPortfolioPhotoResponse(photoId) {
    if (!this.token) await this.login();
    const url = `${this.base}/api/admin/portfolio/photos/${encodeURIComponent(photoId)}`;
    let response = await fetch(url, { headers: { authorization: `Bearer ${this.token}` } });
    if (response.status === 401 && this.canRelogin) {
      await this.login();
      response = await fetch(url, { headers: { authorization: `Bearer ${this.token}` } });
    }
    return response;
  }

  // Réponse brute (PDF…) d'une route authentifiée du Worker.
  // Requête brute (audio de Lumi) : le corps et la réponse passent tels quels.
  async rawPost(path, body, contentType) {
    if (!this.token) await this.login();
    const send = () => fetch(`${this.base}${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${this.token}`, "content-type": contentType },
      body,
    });
    let response = await send();
    if (response.status === 401 && this.canRelogin) {
      await this.login();
      response = await send();
    }
    return response;
  }

  async rawGet(path) {
    if (!this.token) await this.login();
    let response = await fetch(`${this.base}${path}`, { headers: { authorization: `Bearer ${this.token}` } });
    if (response.status === 401 && this.canRelogin) {
      await this.login();
      response = await fetch(`${this.base}${path}`, { headers: { authorization: `Bearer ${this.token}` } });
    }
    return response;
  }

  async getInvoiceResponse(invoiceId) {
    if (!this.token) await this.login();
    let response = await fetch(`${this.base}/api/admin/invoices/${invoiceId}`, {
      headers: { authorization: `Bearer ${this.token}` },
    });
    if (response.status === 401 && this.canRelogin) {
      await this.login();
      response = await fetch(`${this.base}/api/admin/invoices/${invoiceId}`, {
        headers: { authorization: `Bearer ${this.token}` },
      });
    }
    return response;
  }

  galleryLog(slug, limit) {
    const qs = limit ? `?limit=${Number(limit)}` : "";
    return this.request("GET", `/api/admin/galleries/${encodeURIComponent(slug)}/log${qs}`);
  }

  forensicPrints() {
    return this.request("GET", "/api/admin/forensic");
  }
}

// Test de bout en bout contre un serveur local : node scripts/smoke.mjs [http://127.0.0.1:8787]
// Crée des comptes et des annonces de démonstration, puis déroule une location complète.
const BASE = process.argv[2] || "http://127.0.0.1:8787";
const tz = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Brussels" }).format(new Date());
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
let ok = 0;
const check = (cond, label) => { if (!cond) { console.error("ÉCHEC :", label); process.exit(1); } ok++; console.log("✓", label); };

function client() {
  let cookie = "";
  return async (path, { method = "GET", json, raw, type } = {}) => {
    const headers = { cookie };
    if (json !== undefined) headers["content-type"] = "application/json";
    if (raw) headers["content-type"] = type;
    const r = await fetch(BASE + path, { method, headers, body: json !== undefined ? JSON.stringify(json) : raw });
    const sc = r.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
    return { status: r.status, data: await r.json().catch(() => null) };
  };
}
const stamp = Date.now().toString(36);
const anne = client(), bert = client();
const T = tz(), TM = add(T, 1);

check((await anne("/api/auth/signup", { method: "POST", json: { email: `anne.${stamp}@exemple.be`, password: "motdepasse1", name: "Anne Dubois", city: "Namur", postal_code: "5000" } })).status === 201, "inscription Anne");
check((await bert("/api/auth/signup", { method: "POST", json: { email: `bert.${stamp}@exemple.be`, password: "wachtwoord1", name: "Bert Peeters", city: "Gent", postal_code: "9000", lang: "nl" } })).status === 201, "inscription Bert");
check((await bert("/api/auth/signup", { method: "POST", json: { email: `bert.${stamp}@exemple.be`, password: "wachtwoord1", name: "X" } })).data.error === "email_taken", "e-mail déjà pris refusé");
check((await anne("/api/me")).data.user.name === "Anne Dubois", "session active");
await anne("/api/me", { method: "PUT", json: { name: "Anne Dubois", city: "Namur", postal_code: "5000", phone: "0470 12 34 56", bio: "Jardinière du dimanche.", lang: "fr" } });

const demo = [
  [anne, { title: "Taille-haie électrique Bosch 60 cm", category: "garden", price_day: 8, deposit: 50, city: "Namur", postal_code: "5000", description: "Lame de 60 cm, rallonge de 20 m fournie.\nIdéal pour haies jusqu'à 2 m.", last_minute: true, auto_promo: 20 }],
  [anne, { title: "Nettoyeur haute pression Kärcher K5", category: "cleaning", price_day: 15, deposit: 80, city: "Namur", postal_code: "5000", last_minute: true }],
  [anne, { title: "Tonnelle pliante 3 × 6 m", category: "party", price_day: 25, deposit: 100, city: "Jambes", postal_code: "5100", min_days: 2, instant_book: true }],
  [bert, { title: "Boormachine Makita met klopfunctie", category: "diy", price_day: 6, deposit: 30, city: "Gent", postal_code: "9000", last_minute: true }],
  [bert, { title: "Aanhangwagen 750 kg", category: "moving", price_day: 30, deposit: 150, city: "Gent", postal_code: "9050" }],
  [bert, { title: "Verticuteermachine", category: "garden", price_day: 12, deposit: 40, city: "Aalst", postal_code: "9300", auto_promo: 15 }],
  [anne, { title: "Échelle télescopique 3,8 m", category: "diy", price_day: 0, deposit: 20, city: "Namur", postal_code: "5000" }],
  [bert, { title: "Tente familiale 6 places", category: "camping", price_day: 18, deposit: 60, city: "Brugge", postal_code: "8000" }],
];
const ids = [];
for (const [who, it] of demo) { const r = await who("/api/items", { method: "POST", json: it }); check(r.status === 201, "annonce : " + it.title); ids.push(r.data.id); }
check((await anne("/api/items", { method: "POST", json: { title: "X", category: "diy", postal_code: "123" } })).status === 400, "annonce invalide refusée");
check((await bert(`/api/items/${ids[0]}`, { method: "PUT", json: demo[0][1] })).status === 403, "pas de modification de l'annonce d'autrui");

// Promo manuelle sur le Kärcher demain, indisponibilité dans 3 jours.
check((await anne(`/api/items/${ids[1]}/promos`, { method: "POST", json: { start_day: TM, end_day: TM, percent: 30 } })).status === 201, "promo -30% demain");
check((await anne(`/api/items/${ids[1]}/blocks`, { method: "PUT", json: { add: [add(T, 3)] } })).status === 200, "jour bloqué");

const deals = (await bert("/api/deals")).data.items;
check(deals.some((d) => d.id === ids[1] && d.promo_tomorrow === 30), "Kärcher dans les bons plans (-30% demain)");
check(deals.some((d) => d.id === ids[0] && d.promo_today === 20), "taille-haie en promo automatique aujourd'hui");

const s = (await bert("/api/items?category=garden&province=NAM")).data;
check(s.items.some((i) => i.id === ids[0]) && s.items.every((i) => i.category === "garden" && i.province === "NAM"), "recherche jardin + province de Namur");
check((await bert(`/api/items?start=${add(T, 3)}`)).data.items.every((i) => i.id !== ids[1]), "jour bloqué exclu de la recherche par dates");

const q = (await bert(`/api/items/${ids[1]}/quote?start=${TM}&end=${add(T, 2)}`)).data;
check(q.quote.total === 1050 + 1500 && q.quote.discount === 450, "devis : 10,50 € demain (promo) + 15 € = 25,50 €");

// Réservation dernière minute avec validation par Anne.
const b1 = await bert("/api/bookings", { method: "POST", json: { item_id: ids[1], start_day: TM, end_day: add(T, 2), message: "Bonjour, pour ma terrasse !" } });
check(b1.status === 201 && b1.data.status === "pending", "demande de location (en attente)");
check((await bert("/api/bookings", { method: "POST", json: { item_id: ids[1], start_day: TM, end_day: TM } })).data.error === "already_requested", "double demande refusée");
check((await bert("/api/bookings", { method: "POST", json: { item_id: ids[1], start_day: add(T, 3), end_day: add(T, 3) } })).data.error === "unavailable", "jour bloqué non réservable");
const me = (await anne("/api/me")).data;
check(me.pending === 1 && me.unread === 1, "Anne voit 1 demande et 1 message non lu");
const view1 = (await anne(`/api/bookings/${b1.data.id}`)).data;
check(view1.other.phone === null, "coordonnées masquées avant confirmation");
check((await bert(`/api/bookings/${b1.data.id}/action`, { method: "POST", json: { action: "accept" } })).status === 400, "le locataire ne peut pas accepter");
check((await anne(`/api/bookings/${b1.data.id}/action`, { method: "POST", json: { action: "accept" } })).data.status === "accepted", "Anne accepte");
const view2 = (await bert(`/api/bookings/${b1.data.id}`)).data;
check(view2.other.phone === "0470 12 34 56", "coordonnées visibles après confirmation");
check((await bert(`/api/bookings/${b1.data.id}/messages`, { method: "POST", json: { body: "Merci ! Je passe vers 9 h." } })).status === 201, "message envoyé");
check((await anne("/api/bookings?role=owner")).data.bookings[0].unread === 1, "message non lu côté Anne");
const cal = (await bert(`/api/items/${ids[1]}`)).data.calendar;
check(cal.find((c) => c.day === TM).state === "booked", "calendrier : demain réservé");

// Réservation immédiate (tonnelle) puis tentative sur les mêmes dates.
const b2 = await bert("/api/bookings", { method: "POST", json: { item_id: ids[2], start_day: add(T, 7), end_day: add(T, 8) } });
check(b2.data.status === "accepted", "réservation immédiate confirmée");
const carl = client();
await carl("/api/auth/signup", { method: "POST", json: { email: `carl.${stamp}@exemple.be`, password: "password12", name: "Carl" } });
check((await carl("/api/bookings", { method: "POST", json: { item_id: ids[2], start_day: add(T, 8), end_day: add(T, 9) } })).data.error === "unavailable", "chevauchement refusé");
check((await carl("/api/bookings", { method: "POST", json: { item_id: ids[2], start_day: add(T, 20), end_day: add(T, 20) } })).data.error === "min_days", "durée minimum respectée");

// Fin de location et avis.
check((await anne(`/api/bookings/${b1.data.id}/review`, { method: "POST", json: { rating: 5 } })).data.error === "not_completed", "pas d'avis avant la fin");
// Location en cours depuis aujourd'hui : on la clôture.
const b3 = await carl("/api/bookings", { method: "POST", json: { item_id: ids[0], start_day: T, end_day: T, message: "Urgent, haie à finir ce soir" } });
check(b3.data.status === "pending", "demande pour aujourd'hui (dernière minute)");
check((await carl(`/api/bookings/${b3.data.id}`)).data.booking.last_minute === 1, "marquée dernière minute");
await anne(`/api/bookings/${b3.data.id}/action`, { method: "POST", json: { action: "accept" } });
check((await carl(`/api/bookings/${b3.data.id}/action`, { method: "POST", json: { action: "complete" } })).data.status === "completed", "location rendue");
check((await carl(`/api/bookings/${b3.data.id}/review`, { method: "POST", json: { rating: 5, comment: "Anne est adorable, matériel nickel." } })).status === 201, "avis du locataire");
check((await anne(`/api/bookings/${b3.data.id}/review`, { method: "POST", json: { rating: 4, comment: "Rendu propre." } })).status === 201, "avis du propriétaire");
check((await carl(`/api/bookings/${b3.data.id}/review`, { method: "POST", json: { rating: 1 } })).data.error === "already_reviewed", "un seul avis");
const det = (await bert(`/api/items/${ids[0]}`)).data;
check(det.reviews.length === 1 && det.owner.rating === 5, "avis visible sur la fiche, note de la propriétaire 5");

// Tableau de bord : suggestion de promo pour demain.
const mine = (await bert("/api/my/items")).data.items;
check(mine.find((i) => i.id === ids[3]).suggest_promo === true, "suggestion de promo pour la perceuse libre demain");
check(mine.find((i) => i.id === ids[5]).suggest_promo === false, "pas de suggestion si promo auto déjà active");

// Photo
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const up = await anne(`/api/items/${ids[0]}/photos`, { method: "POST", raw: png, type: "image/png" });
check(up.status === 201 && up.data.photos.length === 1, "photo envoyée");
check((await fetch(BASE + "/photos/" + up.data.photos[0])).status === 200, "photo servie");
await anne(`/api/items/${ids[0]}/photos`, { method: "PUT", json: { photos: [] } });

check((await fetch(BASE + "/api/items", { method: "POST", headers: { "content-type": "application/json", origin: "https://evil.example" }, body: "{}" })).status === 403, "origine étrangère refusée");
check((await anne("/api/auth/logout", { method: "POST", json: {} })).status === 200 && (await anne("/api/me")).data.user === null, "déconnexion");
console.log(`\n${ok} vérifications réussies.`);

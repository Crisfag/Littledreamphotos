// Vérifie les règles de la réservation en ligne sans réseau ni D1 : heure
// de Bruxelles (été, hiver, changements d'heure), séries de mini-séances,
// invitation de calendrier, e-mails.
//
//   node tests/booking.test.mjs

import { localToEpoch, seriesTimes, formatSlot, buildIcs, readTiers, parseTiers, MAX_TIERS, privateSlotUrl, PRIVATE_TOKEN_RE, datesBetween, MAX_RANGE_DAYS } from "../src/booking.js";
import { PLANS } from "../src/subscription.js";
import {
  buildBookingConfirmationEmail,
  buildBookingPhotographerEmail,
  buildBookingCancelledEmail,
  buildBookingReminderEmail,
  buildPrivateSlotInviteEmail,
} from "../src/notify.js";

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined ? "  — " + detail : ""}`);
}
const iso = (s) => new Date(s * 1000).toISOString();

check("10 h à Bruxelles en hiver = 9 h UTC", iso(localToEpoch("2026-12-06", "10:00")) === "2026-12-06T09:00:00.000Z", iso(localToEpoch("2026-12-06", "10:00")));
check("10 h à Bruxelles en été = 8 h UTC", iso(localToEpoch("2027-06-14", "10:00")) === "2027-06-14T08:00:00.000Z", iso(localToEpoch("2027-06-14", "10:00")));
check("jour du passage à l'heure d'été : 14 h = 12 h UTC", iso(localToEpoch("2027-03-28", "14:00")) === "2027-03-28T12:00:00.000Z", iso(localToEpoch("2027-03-28", "14:00")));
check("jour du passage à l'heure d'hiver : 14 h = 13 h UTC", iso(localToEpoch("2026-10-25", "14:00")) === "2026-10-25T13:00:00.000Z", iso(localToEpoch("2026-10-25", "14:00")));
check("date ou heure impossibles refusées",
      localToEpoch("2027-02-31", "10:00") === null && localToEpoch("2027-01-10", "25:00") === null && localToEpoch("10/01/2027", "10:00") === null && localToEpoch("2027-01-10", "") === null);

const series = seriesTimes("10:00", "12:00", 20, 15);
check("série de mini-séances : toutes les 20 min, la dernière finit avant la fin de plage",
      series.join(",") === "10:00,10:20,10:40,11:00,11:20,11:40", series.join(","));
check("séance d'1 h de 14 h à 16 h, toutes les heures : 14 h et 15 h", seriesTimes("14:00", "16:00", 60, 60).join(",") === "14:00,15:00");
check("plage vide ou pas trop court refusés", seriesTimes("12:00", "10:00", 20, 15).length === 0 && seriesTimes("10:00", "12:00", 2, 15).length === 0);

const label = formatSlot(localToEpoch("2026-12-06", "10:20"));
check("horaire lisible, à l'heure de Bruxelles", label === "dimanche 6 décembre 2026 à 10 h 20", label);

const ics = buildIcs({ uid: "bkg_abc", startsAt: localToEpoch("2026-12-06", "10:20"), durationMin: 20, title: "Mini-séance Noël; Studio, Liège", location: "Parc de la Boverie" });
check("invitation .ics : début, fin, titre échappé, lignes CRLF",
      ics.includes("DTSTART:20261206T092000Z") && ics.includes("DTEND:20261206T094000Z") &&
      ics.includes("SUMMARY:Mini-séance Noël\\; Studio\\, Liège") && ics.includes("\r\nEND:VCALENDAR\r\n") && ics.includes("UID:bkg_abc@holypixx.com"));
check("invitation d'annulation", buildIcs({ uid: "x", startsAt: 0, durationMin: 10, title: "t", cancelled: true }).includes("METHOD:CANCEL"));

const params = {
  studioName: "Little Dream Photos", studioEmail: "studio@example.com", studioPhone: "+32 470 00 00 00",
  clientName: "Camille", clientEmail: "camille@example.com", clientPhone: "", message: "Avec notre chien <Rex>",
  offerTitle: "Mini-séance de Noël", when: "dimanche 6 décembre 2026 à 10 h 20", durationMin: 20,
  location: "Studio, Liège", depositCents: 3000, priceCents: 9000, adminUrl: "https://admin.example/#/reservations",
};
const confirmation = buildBookingConfirmationEmail(params);
check("e-mail client : formule, horaire, acompte et reste à régler",
      confirmation.subject.includes("Mini-séance de Noël") && confirmation.html.includes("30,00 €") && confirmation.html.includes("60,00 €") && confirmation.text.includes("10 h 20"));
const notice = buildBookingPhotographerEmail(params);
check("e-mail photographe : coordonnées du client, message échappé, lien vers l'admin",
      notice.html.includes("camille@example.com") && notice.html.includes("&lt;Rex&gt;") && notice.html.includes("#/reservations"));
check("e-mails d'annulation et de rappel", buildBookingCancelledEmail(params).html.includes("remboursé") && buildBookingReminderEmail(params).subject.startsWith("Rappel"));

check("réservation en ligne : Pro et Studio, pas Découverte, Essentiel ni Scolaire",
      !PLANS.essentiel.features.booking && PLANS.pro.features.booking && PLANS.studio.features.booking && !PLANS.free.features.booking && !PLANS.scolaire.features.booking);

/* ---------- Plusieurs tarifs selon le nombre de photos ---------- */

let tiers = readTiers([{ photos: 15, priceCents: 15000 }, { label: "Complète", photos: 10, priceCents: 12000 }, { photos: 5, priceCents: 9000 }]);
check("tarifs triés du moins cher au plus cher, nom facultatif gardé",
      tiers.tiers.map((t) => t.photos).join(",") === "5,10,15" && tiers.tiers[1].label === "Complète" && tiers.tiers[0].label === "", JSON.stringify(tiers));
check("pas de tarif = prix unique", readTiers(undefined).tiers.length === 0 && readTiers([]).tiers.length === 0);
check("tarif sans photos ou sans prix refusé",
      /photos/.test(readTiers([{ photos: 0, priceCents: 9000 }]).error) && /prix/.test(readTiers([{ photos: 5, priceCents: 50 }]).error));
check("deux tarifs identiques refusés", /identiques/.test(readTiers([{ photos: 5, priceCents: 9000 }, { photos: 5, priceCents: 9500 }]).error || ""));
check(`${MAX_TIERS} tarifs au maximum`, Boolean(readTiers(Array.from({ length: MAX_TIERS + 1 }, (_, i) => ({ photos: i + 1, priceCents: 1000 + i }))).error));
check("tarifs illisibles en base : liste vide plutôt qu'une erreur", parseTiers("{oups").length === 0 && parseTiers("").length === 0);
const tierMail = buildBookingConfirmationEmail({ ...params, photos: 10, tierLabel: "Complète", priceCents: 12000 });
check("e-mail de confirmation : la formule choisie, son prix", tierMail.html.includes("10 photos retouchées (Complète), 120,00") && tierMail.text.includes("Formule : 10 photos retouchées (Complète)"),
      tierMail.text.split("\n").find((l) => l.startsWith("Formule")));
const notes = { ...params, included: "10 photos retouchées\nGalerie <privée>", dressCode: "Tons doux & unis" };
const notedMail = buildBookingConfirmationEmail(notes);
check("e-mail de confirmation : « Compris dans votre forfait » et conseil vestimentaire, échappés",
      notedMail.html.includes("Compris dans votre forfait") && notedMail.html.includes("Galerie &lt;privée&gt;") &&
      notedMail.html.includes("Tons doux &amp; unis") && notedMail.text.includes("Conseil vestimentaire :\nTons doux & unis"));
const notedReminder = buildBookingReminderEmail(notes);
check("rappel de la veille : le conseil vestimentaire, sans répéter ce qui est compris",
      notedReminder.html.includes("Conseil vestimentaire") && !notedReminder.html.includes("Compris dans votre forfait"));
check("sans ces champs, les e-mails restent inchangés",
      !buildBookingConfirmationEmail(params).html.includes("Conseil vestimentaire") && !buildBookingConfirmationEmail(params).text.includes("Compris"));

// Créneau privé : lien du mini-site, e-mail d'invitation.
const env = { PUBLIC_SITE_ORIGIN: "https://www.holypixx.com" };
const miniSite = { handle: "little-dream", published: 1, booking_page: 0, booking_on_site: 1 };
check("lien privé (mini-site) : ?creneau=…, ancre #reserver",
      privateSlotUrl(env, {}, miniSite, "tok_ABCDEFGHIJKLMNOP") === "https://www.holypixx.com/portfolio.html?s=little-dream&creneau=tok_ABCDEFGHIJKLMNOP#reserver",
      privateSlotUrl(env, {}, miniSite, "tok_ABCDEFGHIJKLMNOP"));
check("lien privé : la page de réservation seule quand elle est ouverte",
      privateSlotUrl(env, {}, { ...miniSite, booking_page: 1 }, "tok_ABCDEFGHIJKLMNOP") === "https://www.holypixx.com/reserver.html?s=little-dream&creneau=tok_ABCDEFGHIJKLMNOP");
check("lien privé : page seule, sans mini-site publié",
      privateSlotUrl(env, {}, { handle: "studio-x", published: 0, booking_page: 1 }, "tok_ABCDEFGHIJKLMNOP").startsWith("https://www.holypixx.com/reserver.html?s=studio-x&"));
check("ni mini-site publié, ni page : pas de lien",
      privateSlotUrl(env, {}, { handle: "studio-x", published: 0, booking_page: 0 }, "tok") === "" &&
      privateSlotUrl(env, {}, { ...miniSite, booking_on_site: 0 }, "tok") === "");
const studioEnv = { ...env, STUDIO_DOMAIN: "holypixx.com" };
check("formule Pro avec adresse de studio : julie.holypixx.com/reserver",
      privateSlotUrl(studioEnv, { subdomain: "julie", plan: "pro", plan_status: "active" }, { handle: "julie", published: 0, booking_page: 1 }, "tok_ABCDEFGHIJKLMNOP")
        .startsWith("https://julie.holypixx.com/reserver?creneau="),
      privateSlotUrl(studioEnv, { subdomain: "julie", plan: "pro", plan_status: "active" }, { handle: "julie", published: 0, booking_page: 1 }, "tok_ABCDEFGHIJKLMNOP"));
check("jeton de lien : 16 à 64 caractères sûrs", PRIVATE_TOKEN_RE.test("abcdEFGH1234_-xy") && !PRIVATE_TOKEN_RE.test("court") && !PRIVATE_TOKEN_RE.test("abcdEFGH1234_-xy<script>"));
const invite = buildPrivateSlotInviteEmail({
  studioName: "Little Dream Photos", studioEmail: "studio@example.com", studioPhone: "", clientName: "Camille Dubois",
  offerTitle: "Séance <famille>", when: "samedi 5 décembre 2026 à 10 h 00", durationMin: 60, location: "Studio", priceCents: 18000, depositCents: 5000,
  url: "https://www.holypixx.com/portfolio.html?s=x&creneau=abc#reserver",
});
check("invitation : prénom, créneau, acompte, bouton vers le lien, titre échappé",
      invite.subject.includes("samedi 5 décembre") && invite.html.includes("Camille, ce créneau est pour vous") && invite.html.includes("Séance &lt;famille&gt;") &&
      invite.html.includes("50,00 €") && invite.html.includes("creneau=abc") && invite.text.includes("Réserver ce créneau : https://"), invite.subject);
const inviteTiers = buildPrivateSlotInviteEmail({ studioName: "S", offerTitle: "T", when: "w", priceCents: 9000, depositCents: 0, hasTiers: true, url: "u" });
check("invitation : formule à plusieurs tarifs, pas de prix unique annoncé ; sans nom, titre neutre",
      !inviteTiers.html.includes("Prix") && inviteTiers.html.includes("Ce créneau est pour vous"));

// Période : jours d'une plage, filtrés par jour de la semaine.
check("période : du lundi 30 novembre au dimanche 6 décembre, tous les jours = 7 dates",
      datesBetween("2026-11-30", "2026-12-06").length === 7 && datesBetween("2026-11-30", "2026-12-06")[6] === "2026-12-06");
check("période : les samedis de décembre 2026 (5, 12, 19, 26)",
      datesBetween("2026-12-01", "2026-12-31", [6]).join(",") === "2026-12-05,2026-12-12,2026-12-19,2026-12-26", datesBetween("2026-12-01", "2026-12-31", [6]).join(","));
check("période : du lundi au vendredi d'une semaine (1 à 5)", datesBetween("2026-11-30", "2026-12-06", [1, 2, 3, 4, 5]).length === 5);
check("période : sans date de fin, la seule date de début", datesBetween("2026-12-05").join() === "2026-12-05");
check("période invalide, à l'envers, ou trop longue : refusée",
      datesBetween("2026-12-10", "2026-12-01").length === 0 && datesBetween("2026-02-30", "2026-03-02").length === 0 &&
      datesBetween("2026-01-01", "2026-12-31").length === 0 && datesBetween("2026-01-01", "2026-07-05").length === MAX_RANGE_DAYS && MAX_RANGE_DAYS >= 180 &&
      datesBetween("2026-01-01", "2026-07-06").length === 0);
check("période : le changement d'heure ne décale pas les jours", datesBetween("2027-03-26", "2027-03-30").join(",") === "2027-03-26,2027-03-27,2027-03-28,2027-03-29,2027-03-30");

const failed = checks.filter((c) => !c.ok).length;
console.log(`\n${checks.length - failed}/${checks.length} vérifications réussies`);
process.exit(failed ? 1 : 0);

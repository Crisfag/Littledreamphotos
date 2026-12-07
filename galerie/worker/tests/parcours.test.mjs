// Parcours d'une séance réservée, côté Worker (sans réseau) : e-mails des
// infos de séance avec catalogue et des choix du client (FR, EN, NL),
// préparation affichée dans le Planning, nom de la galerie créée d'office.
import { buildBookingPrepEmail, buildCatalogPicksEmail } from "../src/notify.js";
import { sessionFlow } from "../src/planning.js";
import { sessionGallerySlug } from "../src/sessiongallery.js";
import { catalogIdList, readPicks } from "../src/catalogs.js";

let passed = 0;
let failed = 0;
function check(label, ok, detail) {
  if (ok) { passed++; console.log("✓ " + label); } else { failed++; console.log("✗ " + label + (detail ? "  — " + detail : "")); }
}

const base = { studioName: "Studio Lumière", clientName: "Sophie Laurent", offerTitle: "Séance grossesse", when: "mercredi 16 décembre 2026 à 10 h 00", prep: "Arrivez 10 minutes avant", note: "" };
const url = "https://www.holypixx.com/catalogue.html?t=abc";
for (const [lang, button, intro] of [["fr", "Voir le catalogue", "Robes de grossesse"], ["en", "See the catalogue", "Choose your favourites"], ["nl", "Bekijk de catalogus", "Kies je favorieten"]]) {
  const mail = buildBookingPrepEmail({ ...base, lang, catalogs: ["Robes de grossesse"], catalogUrl: url });
  check(`${lang} : infos de séance avec le bouton du catalogue`, mail.html.includes(url) && mail.html.includes(button) && mail.text.includes(url) && mail.text.includes(intro), mail.text.slice(-200));
}
const plain = buildBookingPrepEmail({ ...base, lang: "fr" });
check("sans catalogue : pas de bouton", !plain.html.includes("Voir le catalogue") && !plain.text.includes("catalogue.html"));

const picks = [{ id: "bci_1", title: "Robe longue ivoire", catalog: "Robes de grossesse" }, { id: "bci_2", title: "Robe bleu nuit", catalog: "Robes de grossesse" }];
const fr = buildCatalogPicksEmail({ clientName: "Sophie Laurent", offerTitle: "Séance grossesse", when: "16 décembre", picks, note: "Je fais du 38.", adminUrl: "https://admin.holypixx.com/#/reservations", lang: "fr" });
check("choix du client au photographe : sujet, robes, mot", fr.subject === "Choix du catalogue : Sophie Laurent, Séance grossesse" && fr.text.includes("- Robe bleu nuit (Robes de grossesse)") && fr.text.includes("« Je fais du 38. »"), fr.text);
const en = buildCatalogPicksEmail({ clientName: "Sophie", offerTitle: "Maternity", when: "16 December", picks, note: "Size 10", updated: true, lang: "en" });
check("en anglais, choix modifiés, guillemets anglais", en.subject.startsWith("Choices updated") && en.text.includes("“Size 10”") && !en.text.includes("«"), en.text);
const nl = buildCatalogPicksEmail({ clientName: "Sophie", offerTitle: "Zwangerschap", when: "16 december", picks: [], note: "Maat 38", lang: "nl" });
check("en néerlandais, un mot sans choix", nl.subject.startsWith("Keuze uit de catalogus") && nl.text.includes("Maat 38"));

check("préparation : rien envoyé", JSON.stringify(sessionFlow({ deposit_cents: 0 }, true)) === JSON.stringify({ contract: "todo", contractSignedAt: null, deposit: "none", infoSentAt: null, catalog: false, catalogPicks: 0, catalogPickedAt: null }));
check("préparation : contrat envoyé, acompte de réservation réglé", sessionFlow({ contract_id: "ctr_1", contract_status: "viewed", deposit_cents: 3000, paid_at: 1 }, true).contract === "sent" &&
      sessionFlow({ deposit_cents: 3000, paid_at: 1 }, true).deposit === "paid");
check("préparation : signé, acompte du contrat attendu", (() => { const f = sessionFlow({ contract_id: "c", contract_status: "signed", contract_deposit_cents: 5000, deposit_cents: 0 }, true); return f.contract === "signed" && f.deposit === "waiting"; })());
check("préparation : sans contrats (formule), catalogue et choix", (() => {
  const f = sessionFlow({ catalog_ids: "bkc_aaaaaa", catalog_picks: JSON.stringify(picks), catalog_picked_at: 5, prep_sent_at: 4 }, false);
  return f.contract === "off" && f.catalog && f.catalogPicks === 2 && f.infoSentAt === 4;
})());
check("séance avec bon cadeau : pas d'acompte attendu", sessionFlow({ deposit_cents: 3000, gift_card_id: "gc_1" }, true).deposit === "none");

check("galerie d'office : « Famille Élodie Dupont » → famille-elodie-dupont-AAAA-MM-JJ", sessionGallerySlug("Famille Élodie Dupont", Date.UTC(2026, 11, 8, 10) / 1000) === "famille-elodie-dupont-2026-12-08");
check("galerie d'office : nom vide → seance-…", sessionGallerySlug("", Date.UTC(2026, 11, 8, 23, 30) / 1000) === "seance-2026-12-09");
check("ids de catalogues : valides, sans doublon", catalogIdList("bkc_aaaaaa, bkc_aaaaaa,nimporte,bkc_bbbbbb").join() === "bkc_aaaaaa,bkc_bbbbbb");
check("choix illisibles : liste vide", readPicks("{oups").length === 0 && readPicks("").length === 0);

console.log(`\n${passed}/${passed + failed} vérifications réussies`);
if (failed) process.exit(1);

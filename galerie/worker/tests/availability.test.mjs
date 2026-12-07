// Disponibilités en ligne du Planning : créneaux libres comptés mois par
// mois (worker/src/planning.js, summarizeAvailability).
import { summarizeAvailability, monthsFrom, AVAILABILITY_MONTHS } from "../src/planning.js";

let passed = 0;
let failed = 0;
function check(label, ok, detail) {
  if (ok) { passed++; console.log("✓ " + label); } else { failed++; console.log("✗ " + label + (detail ? "  — " + detail : "")); }
}

const at = (iso) => Math.floor(Date.parse(iso) / 1000);

check("six mois à partir du mois en cours, année comprise", monthsFrom("2026-12-07", 6).join() === "2026-12,2027-01,2027-02,2027-03,2027-04,2027-05");
check("six mois par défaut", AVAILABILITY_MONTHS === 6);

const sum = summarizeAvailability([at("2026-12-19T09:00:00Z"), at("2026-12-19T13:00:00Z"), at("2026-12-19T09:00:00Z"), at("2027-03-06T09:00:00Z")], 2, "2026-12-07");
check("un même horaire pour deux formules compte une fois", sum.free === 3, JSON.stringify(sum));
check("premier et dernier créneau", sum.first === at("2026-12-19T09:00:00Z") && sum.last === at("2027-03-06T09:00:00Z"));
check("mois par mois, les mois vides à zéro", sum.months.map((m) => m.free).join() === "2,0,0,1,0,0", JSON.stringify(sum.months));
// 31 décembre 23 h 30 UTC = 1er janvier à Bruxelles.
const edge = summarizeAvailability([at("2026-12-31T23:30:00Z")], 1, "2026-12-07");
check("le mois se lit à l'heure de Bruxelles", edge.months[1].free === 1 && edge.months[0].free === 0, JSON.stringify(edge.months));
const none = summarizeAvailability([], 1, "2026-12-07");
check("rien d'ouvert : zéro, sans dates", none.free === 0 && none.first === null && none.last === null && none.months.length === 6);

console.log(`\n${passed}/${passed + failed} vérifications réussies`);
if (failed) process.exit(1);

// E-mails aux photographes sur leurs suggestions (notify.js) : réponse de la
// propriétaire et suggestion réalisée, en français, anglais et néerlandais.
//
//   node tests/feedbackmail.test.mjs        (depuis worker/)

import { buildFeedbackReplyEmail, buildFeedbackDoneEmail } from "../src/notify.js";

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined ? "  — " + detail : ""}`);
}
const base = { name: "Anna <Studio>", title: "Compte Stripe <bloqué>", adminUrl: "https://admin.holypixx.com/#/suggestions" };

const fr = buildFeedbackReplyEmail({ ...base, status: "done", reply: "C'est corrigé.", lang: "fr" });
check("réponse FR : objet, statut « Faite », texte, bouton", /réponse à votre suggestion/.test(fr.subject) && /<strong>Faite<\/strong>/.test(fr.html) && /C&#39;est corrigé|C'est corrigé/.test(fr.html) && /Voir mes suggestions/.test(fr.html) && /lang="fr"/.test(fr.html), fr.subject);
check("réponse : titre et prénom échappés", fr.html.includes("Compte Stripe &lt;bloqué&gt;") && !fr.html.includes("<bloqué>") && /Merci Anna/.test(fr.html));
const en = buildFeedbackReplyEmail({ ...base, status: "planned", reply: "Coming next week.", lang: "en" });
check("réponse EN : statut « Planned », bouton anglais", /reply to your suggestion/.test(en.subject) && /<strong>Planned<\/strong>/.test(en.html) && /See my suggestions/.test(en.html) && /lang="en"/.test(en.html), en.subject);
const nl = buildFeedbackReplyEmail({ ...base, status: "considering", reply: "We bekijken het.", lang: "nl" });
check("réponse NL : je/jouw, statut « Wordt bekeken »", /antwoord op je suggestie/.test(nl.subject) && /<strong>Wordt bekeken<\/strong>/.test(nl.html) && /Bedankt Anna voor je suggestie/.test(nl.html) && /lang="nl"/.test(nl.html), nl.subject);

const dFr = buildFeedbackDoneEmail({ ...base, lang: "fr" });
check("réalisée FR : « Bonne nouvelle », invitation à proposer une autre idée", /est réalisée/.test(dFr.subject) && /Bonne nouvelle, Anna/.test(dFr.html) && /Une autre idée/.test(dFr.html) && /Nouveautés &amp; suggestions/.test(dFr.html) && /Nouveautés & suggestions/.test(dFr.text), dFr.subject);
const dEn = buildFeedbackDoneEmail({ ...base, lang: "en" });
const dNl = buildFeedbackDoneEmail({ ...base, lang: "nl" });
check("réalisée EN et NL", /is done/.test(dEn.subject) && /Good news, Anna/.test(dEn.html) && /is gerealiseerd/.test(dNl.subject) && /Goed nieuws, Anna/.test(dNl.html) && /Nieuw &amp; suggesties/.test(dNl.html));
check("langue inconnue : français", /est réalisée/.test(buildFeedbackDoneEmail({ ...base, lang: "de" }).subject));

const failed = checks.filter((c) => !c.ok);
console.log(failed.length ? `\n${failed.length} vérification(s) en échec.` : `\n${checks.length} vérifications, toutes passent.`);
process.exit(failed.length ? 1 : 0);

/* =====================================================================
   Holypixx — guide « Contrat de photographe » : menu, liens vers
   l'interface photographe, et le modèle de contrat personnalisable
   (aperçu en direct, téléchargement .rtf, impression en PDF, copie).
   Rien n'est envoyé : le formulaire reste dans le navigateur.
   ===================================================================== */
(function () {
  "use strict";

  var config = window.HOME_CONFIG || {};

  // Langue de la page : le contrat n'existe qu'en français ; l'autorisation
  // de droit à l'image existe en français, anglais et néerlandais.
  var LANG = String(document.documentElement.lang || "fr").slice(0, 2);
  if (LANG !== "en" && LANG !== "nl") LANG = "fr";
  var UI = {
    fr: { open: "Ouvrir le menu", close: "Fermer le menu", blank: "à compléter", approved: "Lu et approuvé, signature", signers: ["Le photographe", "Le client"], downloaded: "Modèle téléchargé : il s'ouvre dans Word, Pages ou LibreOffice.", copied: "Texte copié : collez-le dans votre traitement de texte.", noCopy: "Copie impossible ici : utilisez plutôt le téléchargement.", file: "autorisation-droit-image" },
    en: { open: "Open menu", close: "Close menu", blank: "to be completed", approved: "Read and approved, signature", signers: ["The photographer", "The client"], downloaded: "Template downloaded: it opens in Word, Pages or LibreOffice.", copied: "Text copied: paste it into your word processor.", noCopy: "Copying isn't possible here: use the download instead.", file: "photo-consent-form" },
    nl: { open: "Menu openen", close: "Menu sluiten", blank: "in te vullen", approved: "Gelezen en goedgekeurd, handtekening", signers: ["De fotograaf", "De klant"], downloaded: "Model gedownload: het opent in Word, Pages of LibreOffice.", copied: "Tekst gekopieerd: plak hem in je tekstverwerker.", noCopy: "Kopiëren lukt hier niet: gebruik liever de download.", file: "toestemming-fotos" },
  }[LANG];

  /* ---------- Liens, année, menu ---------- */

  var admin = config.adminUrl || "#";
  var langQuery = LANG === "fr" ? "" : "?lang=" + LANG;
  document.querySelectorAll("[data-admin]").forEach(function (a) { a.href = admin + langQuery; });
  document.querySelectorAll("[data-signup]").forEach(function (a) { a.href = admin + "#/inscription" + langQuery; });
  var year = document.getElementById("year");
  if (year) year.textContent = String(new Date().getFullYear());

  var nav = document.getElementById("nav");
  var onScroll = function () { nav.classList.toggle("nav-solid", window.scrollY > 8); };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  var toggle = document.querySelector(".nav-toggle");
  var links = document.getElementById("nav-links");
  function setMenu(open) {
    links.classList.toggle("open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? UI.close : UI.open);
    toggle.querySelector("use").setAttribute("href", open ? "#i-close" : "#i-menu");
  }
  toggle.addEventListener("click", function () { setMenu(!links.classList.contains("open")); });
  links.addEventListener("click", function (e) { if (e.target.closest("a")) setMenu(false); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && links.classList.contains("open")) { setMenu(false); toggle.focus(); }
  });

  var toastEl = document.getElementById("toast");
  var toastTimer = null;
  function toast(text) {
    toastEl.textContent = text;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, 3200);
  }

  /* ---------- Le modèle ---------- */

  var form = document.getElementById("g-form");
  var paper = document.getElementById("g-paper");
  if (!form || !paper) return;

  // Deux modèles partagent ce générateur : le contrat (par défaut) et
  // l'autorisation de droit à l'image (<form data-doc="image">).
  var IMAGE = form.getAttribute("data-doc") === "image";
  var STORE = IMAGE ? "holypixx-modele-droit-image-" + LANG : "holypixx-modele-contrat";
  var FIELDS = IMAGE
    ? ["country", "person", "studio", "number", "address", "email", "use_social", "use_website", "use_print", "use_contest", "use_ads", "use_press", "years", "days"]
    : ["country", "studio", "number", "address", "email", "kind", "price", "deposit", "photos", "weeks", "notice"];

  var KINDS = {
    famille: { title: "Séance famille, naissance ou grossesse", object: "une séance photo de famille, de naissance ou de grossesse", outdoor: true },
    mariage: { title: "Reportage de mariage", object: "le reportage photographique du mariage", outdoor: false },
    portrait: { title: "Séance portrait", object: "une séance photo portrait", outdoor: true },
    entreprise: { title: "Prestation pour entreprise", object: "une prestation photographique pour l'entreprise du client", outdoor: false },
    evenement: { title: "Reportage d'événement", object: "le reportage photographique de l'événement", outdoor: false },
  };
  var COUNTRY = {
    be: { number: "Numéro d'entreprise (BCE)", numberPh: "BE 0123.456.789", addressPh: "Rue des Lilas 12, 1000 Bruxelles", emailPh: "bonjour@monstudio.be", law: "belge", code: "livre XI du Code de droit économique" },
    fr: { number: "SIRET", numberPh: "123 456 789 00012", addressPh: "12 rue des Lilas, 69001 Lyon", emailPh: "bonjour@monstudio.fr", law: "français", code: "Code de la propriété intellectuelle" },
  };

  function read() {
    var data = {};
    FIELDS.forEach(function (name) {
      var el = form.elements[name];
      if (el && el.type === "checkbox") data[name] = el.checked ? "1" : "";
      else data[name] = el ? String(el.value || "").trim() : "";
    });
    return data;
  }

  function num(value) {
    var n = parseFloat(String(value || "").replace(/\s/g, "").replace(",", "."));
    return isFinite(n) && n >= 0 ? n : null;
  }
  function euros(n) {
    return n.toLocaleString("fr-BE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
  }

  // Un contrat = une liste de blocs ; chaque bloc, une suite de morceaux :
  // du texte, une valeur saisie (ou son repère entre crochets), un blanc à
  // remplir pour chaque client, une case à cocher.
  function F(value, placeholder) { return value ? { fill: value } : { ph: placeholder }; }
  var B = { blank: true };
  var BOX = { box: true };

  function build(d) {
    var kind = KINDS[d.kind] || KINDS.famille;
    var c = COUNTRY[d.country] || COUNTRY.be;
    var wedding = d.kind === "mariage";
    var business = d.kind === "entreprise";
    var price = num(d.price);
    var deposit = num(d.deposit);
    var photos = num(d.photos);
    var weeks = num(d.weeks);
    var notice = num(d.notice);
    var blocks = [];
    var p = function () { blocks.push({ t: "p", parts: Array.prototype.slice.call(arguments) }); };
    var h = function (text) { blocks.push({ t: "h", parts: [text] }); };

    blocks.push({ t: "title", parts: ["Contrat de prestation photographique"] });
    blocks.push({ t: "sub", parts: [kind.title] });

    h("Entre les soussignés");
    p("Le photographe : ", F(d.studio, "[Nom du studio]"), ", " + c.number + " ", F(d.number, "[numéro]"), ", ", F(d.address, "[adresse]"), ", ", F(d.email, "[e-mail]"), ".");
    if (wedding) p("Les mariés : ", B, " et ", B, ", demeurant ", B, ", e-mail ", B, ", téléphone ", B, ".");
    else if (business) p("Le client : la société ", B, ", numéro d'entreprise ", B, ", représentée par ", B, ", e-mail ", B, ".");
    else p("Le client : ", B, ", demeurant ", B, ", e-mail ", B, ", téléphone ", B, ".");

    h("1. Objet");
    p("Le présent contrat porte sur " + kind.object + ", le ", B, " à ", B, " (lieu), à partir de ", B, ", pour une durée d'environ ", B, ".");

    h("2. Prix et paiement");
    var depositText = deposit !== null ? deposit.toLocaleString("fr-BE") + " %" : "[pourcentage]";
    var amount = price !== null && deposit !== null ? " (" + euros(price * deposit / 100) + ")" : "";
    p("Le prix total de la prestation est de ", price !== null ? { fill: euros(price) } : { ph: "[prix] €" }, " TTC. Un acompte de ", deposit !== null ? { fill: depositText } : { ph: depositText }, amount ? { fill: amount } : "", " est versé à la signature du présent contrat ; il réserve la date.");
    if (d.country === "fr") p("Cette somme constitue un acompte et non des arrhes : la commande est ferme pour les deux parties.");
    p("Le solde est réglé au plus tard le jour de la séance, sauf accord écrit différent.");

    h("3. Report et annulation");
    p("Le client peut reporter la séance une fois, sans frais, en prévenant le photographe au moins ", notice !== null ? { fill: String(notice) } : { ph: "[nombre]" }, " jours à l'avance. En cas d'annulation par le client, l'acompte reste acquis au photographe. En cas d'annulation par le photographe, notamment pour maladie ou force majeure, l'acompte est intégralement remboursé, à moins que le client n'accepte le photographe de remplacement qui lui est proposé.");
    if (kind.outdoor) p("Pour une séance en extérieur, une météo défavorable permet à chacune des parties de reporter la séance sans frais.");

    h("4. Déroulement");
    p("Un retard du client est décompté de la durée prévue de la séance.");
    if (wedding) p("Les mariés communiquent au photographe le programme de la journée au plus tard 15 jours avant le mariage, et prévoient son repas lorsque la prestation couvre le repas.");

    h("5. Livraison");
    p("Le photographe livre environ ", photos !== null ? { fill: String(photos) } : { ph: "[nombre]" }, " photos retouchées, dans une galerie en ligne privée, au plus tard ", weeks !== null ? { fill: String(weeks) } : { ph: "[nombre]" }, " semaines après la séance. Le choix des photos et leur retouche relèvent du style artistique du photographe. Les fichiers bruts et les photos écartées ne sont pas remis. Le photographe conserve les fichiers livrés pendant 12 mois ; il appartient au client d'en faire une copie.");

    h("6. Droits d'auteur");
    p("Le photographe reste titulaire des droits d'auteur sur les photos (" + c.code + ").");
    if (business) {
      p("Il autorise le client à les utiliser pour les usages professionnels suivants : supports ", B, ", durée ", B, ", territoire ", B, ". Tout autre usage, ainsi que toute modification des photos, demande l'accord écrit du photographe.");
    } else {
      p("Il accorde au client le droit de les utiliser pour un usage strictement privé : impression, partage avec ses proches, publication sur ses réseaux sociaux personnels, sans les modifier ni en faire un usage commercial. Tout usage commercial demande l'accord écrit du photographe.");
    }
    p("En cas de publication, le client mentionne si possible le nom du photographe.");
    p("Les photos montrées pour la sélection portent un filigrane. Il est interdit de retirer ou de masquer ce filigrane, par quelque moyen que ce soit, y compris à l'aide d'un outil d'intelligence artificielle, et d'utiliser ces épreuves : toute photo ainsi utilisée est facturée au tarif d'une photo supplémentaire en haute définition.");

    h("7. Droit à l'image");
    p("Le client ", BOX, " autorise ", BOX, " n'autorise pas le photographe à publier une sélection de photos de la séance sur son site, son portfolio et ses réseaux sociaux.");
    if (!business) p("Pour un enfant mineur, l'accord est donné par ses deux parents. Le client peut retirer son accord à tout moment ; le photographe retire alors les photos concernées dans un délai raisonnable.");
    else p("Les personnes photographiées ont donné leur accord au client pour les usages prévus à l'article 6.");

    h("8. Données personnelles");
    p("Les coordonnées du client servent à l'organisation de la séance, à la facturation et à la livraison des photos. Le photographe peut aussi lui proposer par e-mail des séances semblables (étapes de l'enfant, anniversaires, séances de saison) ; le client peut s'y opposer à tout moment, gratuitement, en répondant simplement à l'un de ces messages. Les coordonnées sont conservées le temps nécessaire à ces fins et aux obligations comptables. Le client peut les consulter, les faire corriger ou effacer en écrivant à ", F(d.email, "[e-mail]"), ".");

    h("9. Litiges");
    p("Le présent contrat est soumis au droit " + c.law + ". En cas de désaccord, les parties recherchent d'abord une solution amiable.");
    if (!business && d.country === "fr") p("Le client consommateur peut recourir gratuitement au médiateur de la consommation suivant : ", B, " (nom et coordonnées du médiateur).");
    if (!business && d.country !== "fr") p("Le client peut aussi s'adresser gratuitement au Service de médiation pour le consommateur.");

    blocks.push({ t: "place", parts: ["Fait à ", B, ", le ", B, ", en deux exemplaires."] });
    blocks.push({ t: "sign", parts: [] });
    return blocks;
  }

  /* L'autorisation de droit à l'image : usage par usage, facultative,
     retirable, signée par les deux parents pour un enfant. Rédigée dans la
     langue de la page (fr, en, nl), pour la Belgique, la France ou les
     Pays-Bas. */
  var USE_KEYS = ["use_social", "use_website", "use_print", "use_contest", "use_ads", "use_press"];
  var IMG = {
    fr: {
      uses: ["Réseaux sociaux du photographe (Instagram, Facebook, Pinterest…)", "Site web et portfolio en ligne du photographe", "Supports imprimés du photographe (exposition, flyers, cartes, book en studio)", "Concours photo et publications spécialisées", "Publicité payante pour le studio (annonces sponsorisées en ligne)", "Presse et médias (articles sur le travail du photographe)"],
      country: {
        be: { number: "Numéro d'entreprise (BCE)", numberPh: "BE 0123.456.789", addressPh: "Rue des Lilas 12, 1000 Bruxelles", emailPh: "bonjour@monstudio.be", authority: "l'Autorité de protection des données (autoriteprotectiondonnees.be)", law: "Elle est soumise au droit belge : article XI.174 du Code de droit économique, règlement (UE) 2016/679 (RGPD) et loi du 30 juillet 2018 relative à la protection des données." },
        fr: { number: "SIRET", numberPh: "123 456 789 00012", addressPh: "12 rue des Lilas, 69001 Lyon", emailPh: "bonjour@monstudio.fr", authority: "la CNIL (cnil.fr)", law: "Elle est soumise au droit français : article 9 du Code civil, règlement (UE) 2016/679 (RGPD) et loi « Informatique et libertés » du 6 janvier 1978." },
        nl: { number: "Numéro KvK", numberPh: "12345678", addressPh: "Lindengracht 12, 1015 KM Amsterdam", emailPh: "hallo@mijnstudio.nl", authority: "l'Autoriteit Persoonsgegevens (autoriteitpersoonsgegevens.nl)", law: "Elle est soumise au droit néerlandais : articles 19 à 21 de la loi sur le droit d'auteur (Auteurswet), règlement (UE) 2016/679 (RGPD) et loi d'exécution du RGPD (UAVG)." },
      },
      ph: { studio: "[Nom du studio]", number: "[numéro]", address: "[adresse]", email: "[e-mail]", n: "[nombre]" },
      title: "Autorisation d'utilisation de l'image",
      sub: function (m) { return m ? "Photographies d'un enfant mineur" : "Photographies d'une personne majeure"; },
      between: "Entre les soussignés",
      photographer: "Le photographe : ",
      child: ["L'enfant : ", ", né(e) le ", ", représenté(e) par ses parents (ou titulaires de l'autorité parentale) : ", " et ", ", demeurant ", ", e-mail ", "."],
      adult: ["La personne photographiée : ", ", demeurant ", ", e-mail ", "."],
      h1: "1. Objet",
      object: ["La présente autorisation porte sur les photographies réalisées lors de la séance du ", " à ", " (lieu). Elle est facultative : la refuser, en tout ou en partie, ne change rien à la séance, à son prix ni à la livraison des photos."],
      h2: "2. Usages autorisés",
      allow: function (m) { return (m ? "Les parents autorisent" : "La personne photographiée autorise") + " le photographe à publier une sélection de ces photographies pour présenter son travail, uniquement pour les usages cochés ci-dessous :"; },
      other: "Tout autre usage demande un nouvel accord écrit.",
      h3: "3. Engagements du photographe",
      commit: function (m) { return "Le photographe ne vend ni ne cède les photographies à un tiers, et ne les fournit pas pour l'entraînement d'une intelligence artificielle. Il ne publie jamais le nom, l'adresse ou le lieu exact de la séance sans un accord écrit distinct. Il n'utilise pas les photographies d'une manière qui porterait atteinte à la dignité ou à la réputation de " + (m ? "l'enfant" : "la personne photographiée") + ". Les retouches restent celles de son style habituel."; },
      h4: "4. Durée et gratuité",
      duration: ["La présente autorisation est donnée à titre gratuit, pour une durée de ", " ans à compter de sa signature. Les publications en ligne étant accessibles depuis tout pays, elle n'est pas limitée à un territoire."],
      h5: "5. Retrait de l'accord",
      withdraw: function (m) { return [(m ? "Chacun des parents peut" : "La personne photographiée peut") + " retirer son accord à tout moment, pour tout ou partie des usages, sans avoir à se justifier, en écrivant à ", ". Le photographe retire alors les photographies de ses publications en ligne dans un délai de ", " jours. Les supports déjà imprimés et les publications déjà parues n'ont pas à être détruits."]; },
      hMinor: "6. Enfant mineur",
      minor: "L'autorisation est signée par les deux parents. L'enfant est associé à la décision selon son âge et sa maturité ; s'il refuse d'être publié, son refus est respecté. À sa majorité, il peut lui-même retirer l'autorisation.",
      hData: "Données personnelles",
      data: function (m, authority) { return ["Une photographie qui permet de reconnaître une personne est une donnée personnelle. Sa publication repose sur le présent consentement (article 6.1.a du RGPD). " + (m ? "Les parents peuvent" : "La personne photographiée peut") + " demander l'accès aux photographies publiées, leur rectification ou leur effacement en écrivant à ", ", et introduire une réclamation auprès de " + authority + "."]; },
      hLaw: "Droit applicable",
      place: ["Fait à ", ", le ", ", en deux exemplaires."],
      signers: function (m) { return m ? ["Le photographe", "Parent 1", "Parent 2"] : ["Le photographe", "La personne photographiée"]; },
    },
    en: {
      uses: ["The photographer's social media (Instagram, Facebook, Pinterest…)", "The photographer's website and online portfolio", "The photographer's printed materials (exhibition, flyers, cards, studio album)", "Photo contests and specialist publications", "Paid advertising for the studio (sponsored online ads)", "Press and media (articles about the photographer's work)"],
      country: {
        be: { number: "Company number (CBE)", numberPh: "BE 0123.456.789", addressPh: "Rue des Lilas 12, 1000 Brussels", emailPh: "hello@mystudio.be", authority: "the Data Protection Authority (dataprotectionauthority.be)", law: "It is governed by Belgian law: article XI.174 of the Code of Economic Law, Regulation (EU) 2016/679 (GDPR) and the Act of 30 July 2018 on the protection of personal data." },
        fr: { number: "SIRET", numberPh: "123 456 789 00012", addressPh: "12 rue des Lilas, 69001 Lyon", emailPh: "hello@mystudio.fr", authority: "the CNIL (cnil.fr)", law: "It is governed by French law: article 9 of the Civil Code, Regulation (EU) 2016/679 (GDPR) and the Data Protection Act of 6 January 1978." },
        nl: { number: "KvK number", numberPh: "12345678", addressPh: "Lindengracht 12, 1015 KM Amsterdam", emailPh: "hello@mystudio.nl", authority: "the Dutch Data Protection Authority (autoriteitpersoonsgegevens.nl)", law: "It is governed by Dutch law: articles 19 to 21 of the Copyright Act (Auteurswet), Regulation (EU) 2016/679 (GDPR) and the GDPR Implementation Act (UAVG)." },
      },
      ph: { studio: "[Studio name]", number: "[number]", address: "[address]", email: "[email]", n: "[number]" },
      title: "Consent to use photographs",
      sub: function (m) { return m ? "Photographs of a minor child" : "Photographs of an adult"; },
      between: "Between the undersigned",
      photographer: "The photographer: ",
      child: ["The child: ", ", born on ", ", represented by their parents (or holders of parental authority): ", " and ", ", residing at ", ", email ", "."],
      adult: ["The person photographed: ", ", residing at ", ", email ", "."],
      h1: "1. Purpose",
      object: ["This consent covers the photographs taken during the session of ", " at ", " (place). It is optional: refusing it, in whole or in part, changes nothing about the session, its price or the delivery of the photos."],
      h2: "2. Permitted uses",
      allow: function (m) { return (m ? "The parents allow" : "The person photographed allows") + " the photographer to publish a selection of these photographs to showcase their work, only for the uses ticked below:"; },
      other: "Any other use requires new written consent.",
      h3: "3. The photographer's commitments",
      commit: function (m) { return "The photographer does not sell or transfer the photographs to any third party, and does not supply them for training artificial intelligence. The photographer never publishes the name, address or exact location of the session without separate written consent, and does not use the photographs in a way that would harm the dignity or reputation of " + (m ? "the child" : "the person photographed") + ". Editing remains in the photographer's usual style."; },
      h4: "4. Duration, free of charge",
      duration: ["This consent is given free of charge, for a period of ", " years from its signature. As online publications can be viewed from any country, it is not limited to a territory."],
      h5: "5. Withdrawing consent",
      withdraw: function (m) { return [(m ? "Either parent may" : "The person photographed may") + " withdraw consent at any time, for all or some of the uses, without giving a reason, by writing to ", ". The photographer then removes the photographs from their online publications within ", " days. Printed materials and publications that have already appeared do not have to be destroyed."]; },
      hMinor: "6. Minor child",
      minor: "This consent is signed by both parents. The child is involved in the decision according to their age and maturity; if they refuse to be published, their refusal is respected. When they come of age, they may withdraw this consent themselves.",
      hData: "Personal data",
      data: function (m, authority) { return ["A photograph in which a person can be recognised is personal data. Its publication is based on this consent (article 6(1)(a) GDPR). " + (m ? "The parents may" : "The person photographed may") + " request access to the published photographs, their correction or their erasure by writing to ", ", and lodge a complaint with " + authority + "."]; },
      hLaw: "Governing law",
      place: ["Signed at ", ", on ", ", in two copies."],
      signers: function (m) { return m ? ["The photographer", "Parent 1", "Parent 2"] : ["The photographer", "The person photographed"]; },
    },
    nl: {
      uses: ["Sociale media van de fotograaf (Instagram, Facebook, Pinterest…)", "Website en online portfolio van de fotograaf", "Drukwerk van de fotograaf (tentoonstelling, flyers, kaarten, studioalbum)", "Fotowedstrijden en vakpublicaties", "Betaalde advertenties voor de studio (gesponsorde online advertenties)", "Pers en media (artikels over het werk van de fotograaf)"],
      country: {
        be: { number: "Ondernemingsnummer (KBO)", numberPh: "BE 0123.456.789", addressPh: "Lindenstraat 12, 9000 Gent", emailPh: "hallo@mijnstudio.be", authority: "de Gegevensbeschermingsautoriteit (gegevensbeschermingsautoriteit.be)", law: "Ze valt onder het Belgisch recht: artikel XI.174 van het Wetboek van economisch recht, Verordening (EU) 2016/679 (AVG) en de wet van 30 juli 2018 betreffende de bescherming van persoonsgegevens." },
        fr: { number: "SIRET", numberPh: "123 456 789 00012", addressPh: "12 rue des Lilas, 69001 Lyon", emailPh: "hallo@mijnstudio.fr", authority: "de CNIL (cnil.fr)", law: "Ze valt onder het Frans recht: artikel 9 van het Burgerlijk Wetboek (Code civil), Verordening (EU) 2016/679 (AVG) en de wet ‘Informatique et libertés’ van 6 januari 1978." },
        nl: { number: "KvK-nummer", numberPh: "12345678", addressPh: "Lindengracht 12, 1015 KM Amsterdam", emailPh: "hallo@mijnstudio.nl", authority: "de Autoriteit Persoonsgegevens (autoriteitpersoonsgegevens.nl)", law: "Ze valt onder het Nederlands recht: artikelen 19 tot 21 van de Auteurswet, Verordening (EU) 2016/679 (AVG) en de Uitvoeringswet AVG." },
      },
      ph: { studio: "[Naam van de studio]", number: "[nummer]", address: "[adres]", email: "[e-mail]", n: "[aantal]" },
      title: "Toestemming voor het gebruik van foto's",
      sub: function (m) { return m ? "Foto's van een minderjarig kind" : "Foto's van een meerderjarige persoon"; },
      between: "Tussen de ondergetekenden",
      photographer: "De fotograaf: ",
      child: ["Het kind: ", ", geboren op ", ", vertegenwoordigd door de ouders (of wie het ouderlijk gezag uitoefent): ", " en ", ", wonende te ", ", e-mail ", "."],
      adult: ["De gefotografeerde persoon: ", ", wonende te ", ", e-mail ", "."],
      h1: "1. Voorwerp",
      object: ["Deze toestemming geldt voor de foto's gemaakt tijdens de fotoshoot van ", " in ", " (plaats). Ze is vrijblijvend: weigeren, geheel of gedeeltelijk, verandert niets aan de fotoshoot, de prijs of de levering van de foto's."],
      h2: "2. Toegestaan gebruik",
      allow: function (m) { return (m ? "De ouders geven" : "De gefotografeerde persoon geeft") + " de fotograaf toestemming om een selectie van deze foto's te publiceren om het eigen werk te tonen, uitsluitend voor het hieronder aangevinkte gebruik:"; },
      other: "Elk ander gebruik vereist een nieuwe schriftelijke toestemming.",
      h3: "3. Verbintenissen van de fotograaf",
      commit: function (m) { return "De fotograaf verkoopt de foto's niet en draagt ze niet over aan derden, en levert ze niet aan voor het trainen van artificiële intelligentie. De fotograaf publiceert nooit de naam, het adres of de exacte locatie van de fotoshoot zonder afzonderlijke schriftelijke toestemming, en gebruikt de foto's niet op een manier die de waardigheid of de reputatie van " + (m ? "het kind" : "de gefotografeerde persoon") + " schaadt. De nabewerking blijft in de gebruikelijke stijl van de fotograaf."; },
      h4: "4. Duur en kosteloosheid",
      duration: ["Deze toestemming wordt kosteloos gegeven, voor een periode van ", " jaar vanaf de ondertekening. Omdat online publicaties vanuit elk land te bekijken zijn, is ze niet beperkt tot een grondgebied."],
      h5: "5. Intrekking van de toestemming",
      withdraw: function (m) { return [(m ? "Elke ouder kan" : "De gefotografeerde persoon kan") + " de toestemming op elk moment intrekken, voor alle of een deel van de toepassingen, zonder opgave van reden, door te schrijven naar ", ". De fotograaf verwijdert de foto's dan binnen ", " dagen uit de online publicaties. Reeds gedrukt materiaal en reeds verschenen publicaties hoeven niet vernietigd te worden."]; },
      hMinor: "6. Minderjarig kind",
      minor: "Deze toestemming wordt ondertekend door beide ouders. Het kind wordt bij de beslissing betrokken naargelang zijn leeftijd en maturiteit; als het niet gepubliceerd wil worden, wordt die weigering gerespecteerd. Bij meerderjarigheid kan het de toestemming zelf intrekken.",
      hData: "Persoonsgegevens",
      data: function (m, authority) { return ["Een foto waarop iemand herkenbaar is, is een persoonsgegeven. De publicatie berust op deze toestemming (artikel 6.1.a AVG). " + (m ? "De ouders kunnen" : "De gefotografeerde persoon kan") + " inzage, verbetering of verwijdering van de gepubliceerde foto's vragen door te schrijven naar ", ", en een klacht indienen bij " + authority + "."]; },
      hLaw: "Toepasselijk recht",
      place: ["Opgemaakt te ", ", op ", ", in twee exemplaren."],
      signers: function (m) { return m ? ["De fotograaf", "Ouder 1", "Ouder 2"] : ["De fotograaf", "De gefotografeerde persoon"]; },
    },
  };

  function imgCountry(d) {
    var t = IMG[LANG];
    return t.country[d.country] || t.country.be;
  }

  function buildImage(d) {
    var t = IMG[LANG];
    var c = imgCountry(d);
    var m = d.person === "minor";
    var years = num(d.years);
    var days = num(d.days);
    var uses = USE_KEYS.map(function (k, i) { return [k, t.uses[i]]; }).filter(function (u) { return d[u[0]] === "1"; });
    if (!uses.length) uses = [[USE_KEYS[0], t.uses[0]], [USE_KEYS[1], t.uses[1]]];
    var N = function (v) { return v !== null ? { fill: String(v) } : { ph: t.ph.n }; };
    var mail = F(d.email, t.ph.email);
    var blocks = [];
    var p = function () { blocks.push({ t: "p", parts: Array.prototype.slice.call(arguments) }); };
    var h = function (text) { blocks.push({ t: "h", parts: [text] }); };
    var weave = function (texts, fills) { var out = []; texts.forEach(function (s, i) { out.push(s); if (i < fills.length) out.push(fills[i]); }); return out; };

    blocks.push({ t: "title", parts: [t.title] });
    blocks.push({ t: "sub", parts: [t.sub(m)] });

    h(t.between);
    p(t.photographer, F(d.studio, t.ph.studio), ", " + c.number + " ", F(d.number, t.ph.number), ", ", F(d.address, t.ph.address), ", ", mail, ".");
    if (m) p.apply(null, weave(t.child, [B, B, B, B, B, B]));
    else p.apply(null, weave(t.adult, [B, B, B]));

    h(t.h1);
    p.apply(null, weave(t.object, [B, B]));

    h(t.h2);
    p(t.allow(m));
    uses.forEach(function (u) { blocks.push({ t: "p", parts: [BOX, " " + u[1]] }); });
    p(t.other);

    h(t.h3);
    p(t.commit(m));

    h(t.h4);
    p.apply(null, weave(t.duration, [N(years)]));

    h(t.h5);
    p.apply(null, weave(t.withdraw(m), [mail, N(days)]));

    if (m) {
      h(t.hMinor);
      p(t.minor);
    }

    h((m ? "7" : "6") + ". " + t.hData);
    p.apply(null, weave(t.data(m, c.authority), [mail]));

    h((m ? "8" : "7") + ". " + t.hLaw);
    p(c.law);

    blocks.push({ t: "place", parts: weave(t.place, [B, B]) });
    blocks.push({ t: "sign", parts: [], labels: t.signers(m) });
    return blocks;
  }

  /* Rendus : aperçu HTML, texte brut, RTF. */

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (ch) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]; });
  }
  var BLANK_TEXT = "______________";

  function partHtml(part) {
    if (typeof part === "string") return esc(part);
    if (part.fill) return '<span class="g-fill">' + esc(part.fill) + "</span>";
    if (part.ph) return '<span class="g-ph">' + esc(part.ph) + "</span>";
    if (part.blank) return '<span class="g-blank" aria-label="' + UI.blank + '"></span>';
    if (part.box) return '<span class="g-box" aria-hidden="true"></span>';
    return "";
  }
  function partText(part) {
    if (typeof part === "string") return part;
    if (part.fill) return part.fill;
    if (part.ph) return part.ph;
    if (part.blank) return BLANK_TEXT;
    if (part.box) return "☐";
    return "";
  }

  function signers(b) { return b.labels || UI.signers; }

  function toHtml(blocks) {
    return blocks.map(function (b) {
      var inner = b.parts.map(partHtml).join("");
      if (b.t === "title") return '<p class="g-doc-title">' + inner + "</p>";
      if (b.t === "sub") return '<p class="g-doc-sub">' + inner + "</p>";
      if (b.t === "h") return '<p class="g-doc-h">' + inner + "</p>";
      if (b.t === "place") return '<p class="g-doc-place">' + inner + "</p>";
      if (b.t === "sign") return '<div class="g-doc-sign">' + signers(b).map(function (who) { return "<div><span>" + esc(who) + "</span><em>" + esc(UI.approved) + "</em></div>"; }).join("") + "</div>";
      return "<p>" + inner + "</p>";
    }).join("");
  }

  function toText(blocks) {
    var out = [];
    blocks.forEach(function (b) {
      var line = b.parts.map(partText).join("");
      if (b.t === "title") out.push(line.toUpperCase());
      else if (b.t === "sub") out.push(line);
      else if (b.t === "h") out.push("", line);
      else if (b.t === "place") out.push("", line);
      else if (b.t === "sign") out.push("", signers(b).map(function (who) { return who + " (" + UI.approved.charAt(0).toLowerCase() + UI.approved.slice(1) + ")"; }).join("          "), "", "", "");
      else out.push(line);
    });
    return out.join("\n") + "\n";
  }

  // RTF : s'ouvre tel quel dans Word, Pages et LibreOffice, accents compris.
  function rtfEscape(s) {
    var out = "";
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      var code = s.charCodeAt(i);
      if (ch === "\\" || ch === "{" || ch === "}") out += "\\" + ch;
      else if (code > 127) out += "\\u" + (code > 32767 ? code - 65536 : code) + "?";
      else out += ch;
    }
    return out;
  }
  function toRtf(blocks) {
    var body = blocks.map(function (b) {
      var text = rtfEscape(b.parts.map(partText).join(""));
      if (b.t === "title") return "\\pard\\qc\\sb0\\sa60\\b\\fs32 " + text + "\\b0\\par";
      if (b.t === "sub") return "\\pard\\qc\\sa360\\fs22\\cf2 " + text + "\\cf1\\par";
      if (b.t === "h") return "\\pard\\sb280\\sa80\\b\\fs22 " + text + "\\b0\\par";
      if (b.t === "place") return "\\pard\\sb360\\sa120\\fs21 " + text + "\\par";
      if (b.t === "sign") {
        var who = signers(b);
        var out = "";
        for (var i = 0; i < who.length; i += 2) {
          var pair = who.slice(i, i + 2);
          out += "\\pard\\sb240\\tx5200\\fs21 " + pair.map(rtfEscape).join("\\tab ") + "\\par\\pard\\tx5200\\fs18\\cf2 " + pair.map(function () { return rtfEscape(UI.approved); }).join("\\tab ") + "\\cf1\\par\\par\\par\\par";
        }
        return out;
      }
      return "\\pard\\sa100\\sl300\\slmult1\\fs21 " + text + "\\par";
    }).join("\n");
    return "{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0\\fswiss Helvetica;}}{\\colortbl;\\red11\\green11\\blue16;\\red98\\green98\\blue111;}\n" +
      "\\paperw11906\\paperh16838\\margl1418\\margr1418\\margt1418\\margb1418\\f0\\cf1\n" + body + "\n}";
  }

  /* Formulaire : libellés selon le pays, mémoire locale, aperçu. */

  function syncCountry(d) {
    var c = IMAGE ? imgCountry(d) : (COUNTRY[d.country] || COUNTRY.be);
    if (IMAGE) document.body.classList.toggle("g-minor", d.person === "minor");
    document.getElementById("g-number-label").textContent = c.number;
    form.elements.number.placeholder = c.numberPh;
    form.elements.address.placeholder = c.addressPh;
    form.elements.email.placeholder = c.emailPh;
  }

  function make(d) { return IMAGE ? buildImage(d) : build(d); }

  function render() {
    var d = read();
    syncCountry(d);
    paper.innerHTML = toHtml(make(d));
    try { localStorage.setItem(STORE, JSON.stringify(d)); } catch (err) { /* navigation privée : sans mémoire */ }
  }

  try {
    var saved = JSON.parse(localStorage.getItem(STORE) || "null");
    if (saved) {
      FIELDS.forEach(function (name) {
        var el = form.elements[name];
        if (!el || saved[name] === undefined) return;
        if (el.type === "checkbox") {
          el.checked = saved[name] === "1";
        } else if (el instanceof RadioNodeList) {
          Array.prototype.forEach.call(el, function (radio) { radio.checked = radio.value === saved[name]; });
        } else {
          el.value = saved[name];
        }
      });
    }
  } catch (err) { /* rien à reprendre */ }

  form.addEventListener("input", render);
  form.addEventListener("change", render);
  form.addEventListener("submit", function (e) { e.preventDefault(); });
  render();

  function fileName(ext) {
    var studio = read().studio.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    return (IMAGE ? UI.file : "contrat-photographe") + (studio ? "-" + studio : "") + "." + ext;
  }

  document.getElementById("g-download").addEventListener("click", function () {
    var blob = new Blob([toRtf(make(read()))], { type: "application/rtf" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = fileName("rtf");
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast(UI.downloaded);
  });

  document.getElementById("g-print").addEventListener("click", function () {
    window.print();
  });

  document.getElementById("g-copy").addEventListener("click", function () {
    var text = toText(make(read()));
    var done = function () { toast(UI.copied); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(fallback);
    } else {
      fallback();
    }
    function fallback() {
      var area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (err) { ok = false; }
      area.remove();
      toast(ok ? UI.copied : UI.noCopy);
    }
  });
})();

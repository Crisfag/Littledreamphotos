// Filigrane visible, pensé pour résister au détatouage automatique.
//
// Un logo dans un coin s'efface en trois secondes : l'outil recopie le décor
// voisin par-dessus, il n'a rien à inventer. Une trame qui traverse tout le
// sujet — visages, peau, tissus — oblige au contraire l'IA à reconstruire ce
// qu'elle ne voit pas. Elle y arrive, mais en hallucinant des détails, et ça se
// remarque immédiatement sur un portrait.
//
// Trois choix pour la lisibilité comme pour la résistance :
//  - texte répété sur toute la surface, en diagonale, jamais alignable ;
//  - double tracé, sombre puis clair, légèrement décalés : sur une chemise
//    blanche c'est le tracé sombre qui porte, sur un fond noir le tracé clair.
//    Un filigrane d'une seule couleur s'efface visuellement sur la moitié des
//    photos — et un simple seuillage suffirait à l'isoler ;
//  - surface totale : coûteux à retirer, même quand on le devine à peine.
//
// Deux couches :
//  - la trame en diagonale, au nom du studio et du client, sur toute la
//    surface (résistance au détatouage) ;
//  - la mention légale, horizontale, sur UNE seule ligne qui tient dans la
//    largeur de la photo, répétée de haut en bas, plus opaque que la trame :
//    lisible d'un coup d'œil, jamais coupée en morceaux. Un outil de retouche
//    purement algorithmique ne « lit » pas le texte, mais un assistant IA à
//    qui l'on demande de retirer le filigrane peut refuser en le lisant, et
//    la mention prouve que quiconque a retouché l'image l'a vue.
// La mention est dans la langue de la galerie (celle que voit le client).
export const AI_NOTICES = {
  fr: "Retirer ce filigrane par IA viole le droit d'auteur et la loi",
  en: "Removing this watermark with AI violates copyright and the law",
  nl: "Dit watermerk met AI verwijderen schendt het auteursrecht en de wet",
};

function escapeXml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// Largeur de chaque mention, en « em » (multiples de la taille de police),
// mesurée avec la plus large des polices courantes (DejaVu Sans demi-gras,
// fréquente sur les serveurs Linux ; Helvetica/Arial font ~17 % de moins).
// Les phrases sont fixes : leur largeur mesurée une fois vaut mieux qu'une
// estimation par caractère (« w » et « m » de l'anglais et du néerlandais).
const NOTICE_EM = { fr: 33.9, en: 38.8, nl: 42.5 };

// Taille de la mention : la phrase entière tient dans 90 % de la largeur
// (marge de 4 % en plus), sans dépasser 1/16 du petit côté.
export function noticeFontSize(width, height, lang = "fr") {
  const em = NOTICE_EM[lang] || NOTICE_EM.fr;
  const fit = (width * 0.9) / (em * 1.04);
  return Math.max(9, Math.floor(Math.min(fit, Math.min(width, height) / 16)));
}

// Hauteurs (en px) des lignes de la mention : réparties de haut en bas, une
// tous les ~22 % de la hauteur, décalées de la trame.
export function noticeRows(height, fontSize) {
  const count = Math.max(2, Math.round(height / Math.max(fontSize * 6, height * 0.22)));
  const step = height / count;
  return Array.from({ length: count }, (_, i) => Math.round(step * (i + 0.5) + fontSize * 0.35));
}

/**
 * Construit le calque SVG du filigrane.
 * @param {object} options
 * @param {number} options.width largeur de l'image
 * @param {number} options.height hauteur de l'image
 * @param {string} options.text texte répété (marque + nom du client)
 * @param {string} [options.lang] langue de la mention légale (fr, en, nl)
 * @param {number} [options.opacity] opacité du tracé clair de la trame (0,06 à 0,30)
 * @param {number} [options.angle] inclinaison de la trame en degrés
 * @param {number} [options.density] 1 = espacement standard ; < 1 = plus dense
 */
export function watermarkSvg({ width, height, text, lang = "fr", opacity = 0.16, angle = -30, density = 1 }) {
  const label = escapeXml(text);
  const noticeLang = AI_NOTICES[lang] ? lang : "fr";
  const rawNotice = AI_NOTICES[noticeLang];
  const notice = escapeXml(rawNotice);
  // Trame : taille de police proportionnelle à l'image, pour occuper la même
  // place relative sur une vignette que sur une photo plein écran.
  const fontSize = Math.max(14, Math.round(Math.min(width, height) / 26));
  const tileWidth = Math.round(fontSize * Math.max(label.length, 8) * 0.62 * density + fontSize * 4);
  const tileHeight = Math.round(fontSize * 3.4 * density);
  // La diagonale couvre toute l'image même après rotation du motif.
  const span = Math.ceil(Math.hypot(width, height));

  // Chaque ligne est tracée deux fois, sombre puis clair, avec un léger
  // décalage : quelle que soit la luminosité du fond, l'un des deux ressort.
  const traced = (x, y, str, size, light, dark, anchor = "start") => {
    const shift = Math.max(1, size / 18);
    return `
      <text x="${(x + shift).toFixed(1)}" y="${(y + shift).toFixed(1)}" text-anchor="${anchor}"
            font-family="Helvetica, Arial, sans-serif" font-size="${size}"
            font-weight="600" letter-spacing="${(size * 0.04).toFixed(1)}"
            fill="#000000" fill-opacity="${dark.toFixed(3)}">${str}</text>
      <text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}"
            font-family="Helvetica, Arial, sans-serif" font-size="${size}"
            font-weight="600" letter-spacing="${(size * 0.04).toFixed(1)}"
            fill="#ffffff" fill-opacity="${light.toFixed(3)}"
            stroke="#000000" stroke-opacity="${(light * 0.35).toFixed(3)}"
            stroke-width="${Math.max(1, size / 26).toFixed(2)}">${str}</text>`;
  };

  // Mention légale : plus lisible que la trame, sur une seule ligne centrée.
  const noticeSize = noticeFontSize(width, height, noticeLang);
  const noticeLight = Math.min(0.62, opacity * 3.4);
  const noticeDark = Math.min(0.45, opacity * 2.4);
  const notices = noticeRows(height, noticeSize)
    .map((y) => traced(width / 2, y, notice, noticeSize, noticeLight, noticeDark, "middle"))
    .join("");

  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
  <defs>
    <pattern id="trame" width="${tileWidth}" height="${tileHeight}" patternUnits="userSpaceOnUse">${traced(0, Math.round(tileHeight * 0.6), label, fontSize, opacity, opacity * 0.85)}
    </pattern>
  </defs>
  <g transform="rotate(${angle} ${width / 2} ${height / 2})">
    <rect x="${(width - span) / 2}" y="${(height - span) / 2}"
          width="${span}" height="${span}" fill="url(#trame)"/>
  </g>${notices}
</svg>`);
}

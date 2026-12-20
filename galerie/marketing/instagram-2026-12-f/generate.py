# Génère slides.template.html (carrousel 14, affiches 15 et 16, en fil et en story)
# à partir de head.part (styles et icônes communs) et des listes ci-dessous.
#   python3 generate.py && node build.mjs
import html
D = "/home/user/Littledreamphotos/galerie/marketing/instagram-2026-12-f/"
IMG = "file:///home/user/Littledreamphotos/images/"
QR = open(D + "qr-holypixx.svg").read().replace("<svg ", '<svg class="qr" ', 1)
e = html.escape

CATS = [
  dict(key="seance", icon="i-cal", name="Réservation et contrats", plan="Formule Pro",
       h=("Réservé, signé, payé.", "Avant le premier déclic."),
       items=[("Agenda en ligne", "Sur votre site (WordPress, Wix…), une page à votre nom ou un QR code"),
              ("Six mois de créneaux d'un coup", "Mini-séances, créneaux privés pour vos habitués"),
              ("Acompte payé en ligne", "Directement sur votre compte Stripe"),
              ("Devis et contrats sur mesure", "Signés en ligne, un PDF pour chacun"),
              ("Catalogues à choisir", "Robes, accessoires, décors : le client coche ses envies"),
              ("Chaque séance suivie", "Rappel la veille, séances prises par téléphone, galerie prête après")]),
  dict(key="cadeaux", icon="i-gift", name="Bons cadeaux", plan="Formule Pro",
       h=("Vos séances,", "offertes en cadeau."),
       items=[("Vendus sur votre mini-site", "Une séance ou un montant, payé en ligne"),
              ("À votre image", "Photo, logo, polices et couleurs, modèles enregistrés"),
              ("Valeur affichée ou cachée", "Au choix de la personne qui offre"),
              ("PDF envoyé aussitôt", "Avec son QR code et son code à saisir"),
              ("Prévenu à l'ouverture", "Puis la séance se réserve en ligne avec le bon"),
              ("Fiches clients créées", "Pour l'acheteur comme pour la personne gâtée")]),
  dict(key="galerie", icon="i-shield", name="Galeries et sélection", plan="Toutes les formules",
       h=("Ils choisissent.", "Vos photos restent à vous."),
       items=[("Galeries protégées", "Tuiles, filigrane, empreinte, alerte en cas de capture"),
              ("Neuf styles de galerie", "Vos polices, votre mot d'accueil, le film en ouverture"),
              ("Coups de cœur et annotations", "Des repères posés à l'endroit précis à retoucher"),
              ("Relances automatiques", "7 et 2 jours avant la fin, prolongation d'un clic"),
              ("Sélection vers Lightroom", "JPEG et RAW retrouvés d'un coup"),
              ("Livraison HD suivie", "En ZIP ou une par une : vous savez quand c'est téléchargé")]),
  dict(key="vente", icon="i-cart", name="Vente et tirages", plan="Essentiel et Pro",
       h=("Ils commandent.", "Vous gardez la marge."),
       items=[("Boutique de tirages", "Coût réel du labo, votre prix, livraison chez le client"),
              ("Suppléments payés en ligne", "À la validation de la sélection"),
              ("Options à cocher", "Retouche avancée, noir et blanc, clé USB…"),
              ("Virement ou espèces", "Réglés d'un clic, rappels avec votre IBAN"),
              ("Factures PDF", "Envoyées toutes seules, tableau de bord des ventes"),
              ("Aucune commission", "Seulement les frais de paiement : 2 % + 0,30 €")]),
  dict(key="clients", icon="i-user", name="Clients et relances", plan="Dès la formule gratuite",
       h=("Vos clients reviennent.", "Sans y penser."),
       items=[("Une fiche par client", "Séances, factures, règlements, notes"),
              ("Les dates qui comptent", "Étapes de bébé, anniversaire de mariage, « un an déjà »"),
              ("Relances automatiques", "Veille de séance, sélection oubliée, panier, avis"),
              ("Droit à l'image", "L'accord du client gardé avec sa date et le texte signé"),
              ("Campagnes prêtes (Pro)", "Noël, fête des mères, mini-séances, et ce qu'elles rapportent"),
              ("Votre planning", "Séances, préparation, tâches du jour")]),
  dict(key="marque", icon="i-globe", name="Votre marque", plan="Toutes les formules",
       h=("Votre nom,", "du premier lien à la dernière photo."),
       items=[("votre-studio.holypixx.com (Pro)", "Galeries et réservation à votre adresse"),
              ("Portfolio en ligne", "Vos photos, vos prestations, un formulaire de contact"),
              ("Une appli", "Sur l'écran d'accueil : iPhone, Android, ordinateur"),
              ("Français, anglais, néerlandais", "Pour vous, et pour chacun de vos clients"),
              ("Lumi, votre guide", "Répond à vos questions à toute heure"),
              ("Vos idées, réalisées", "Proposez une fonction : la plupart sont en ligne en quelques jours")]),
  dict(key="presse", icon="i-mic", name="Salle de presse", plan="Formule Pro",
       h=("Concerts, festivals, événements.", "Vos photos aux médias."),
       items=[("Un lien par destinataire", "Commanditaire, artiste, médias, sponsors, sans compte"),
              ("Validation et embargo", "Photo par photo, à la minute près"),
              ("Licence signée en ligne", "Texte, date et empreinte gardés comme preuve"),
              ("Votre crédit dans chaque fichier", "Légende, licence et refus de l'IA inscrits"),
              ("En direct pendant l'événement", "Les photos partent seules du dossier où elles arrivent"),
              ("Tout en un ZIP", "Pour chaque média, à l'heure de l'embargo")]),
  dict(key="stand", icon="i-ticket", name="Stand photo", plan="Essentiel et Pro",
       h=("Marché de Noël, galerie commerciale…", "Chaque famille a sa galerie."),
       items=[("Tickets QR à imprimer", "Client 1, client 2… huit tickets par feuille A4"),
              ("Tri automatique", "La photo du ticket sépare les familles à l'import"),
              ("Une galerie privée par famille", "Ouverte en scannant son ticket"),
              ("Payé sur place ou en ligne", "La formule, et les photos en plus"),
              ("Impression sur place", "Si vous le souhaitez : ils repartent avec leur photo"),
              ("Livraison automatique", "Seulement les photos choisies, sans rien faire")]),
  dict(key="scolaire", icon="i-school", name="Photo scolaire", plan="Dès 0 € par mois",
       h=("Écoles, crèches, clubs.", "De la classe à la pochette."),
       items=[("Photos rangées par enfant", "D'après l'heure de prise de vue, vérifiées d'un geste"),
              ("Fiches parents avec QR code", "À imprimer ou pour le labo, en français, anglais ou néerlandais"),
              ("Un espace famille", "Frères et sœurs réunis, un seul panier"),
              ("Le labo par lots", "Livraison à l'école ou à domicile"),
              ("Rappels aux familles", "Avant la date limite de commande"),
              ("La part de l'établissement", "Calculée toute seule, avec son relevé PDF")]),
]
N = len(CATS) + 2

def brand(right=""):
    return f'<div class="brand"><svg><use href="#logo"/></svg>Holypixx{right}</div>'

def chip(plan):
    cls = "chip soon" if plan == "Bientôt" else "chip acc"
    return f'<span class="new {cls}">{e(plan)}</span>'

def foot(i, last=False):
    dots = "".join(f'<i class="{"on" if k == i else ""}"></i>' for k in range(N))
    right = '<span class="url">holypixx.com</span>' if last else '<span class="swipe">Glissez <svg width="30" height="30"><use href="#arrow"/></svg></span>'
    return f'<div class="foot"><div class="dots">{dots}</div>{right}</div>'

out = []
# 1. Couverture
tiles = "".join(
    f'<div class="ct{" soon" if c["plan"] == "Bientôt" else ""}"><span class="n">{k+1}</span><svg><use href="#{c["icon"]}"/></svg><b>{e(c["name"])}</b>'
    + ('<em>Bientôt</em>' if c["plan"] == "Bientôt" else "") + "</div>"
    for k, c in enumerate(CATS))
out.append(f'''<section class="slide warm" id="post14-1">
  {brand()}
  <h1>Tout Holypixx.<span class="g">En 9 catégories.</span></h1>
  <p class="lead">Toutes les options, <b>une image par catégorie</b>. Gardez ce post sous le coude.</p>
  <div class="cover-grid">{tiles}</div>
  {foot(0)}
</section>''')
# 2..10. Une catégorie par image
for k, c in enumerate(CATS):
    rows = "".join(f'<div class="opt"><span class="bx"><svg><use href="#check-w"/></svg></span><div><b>{e(t)}</b><span>{e(d)}</span></div></div>' for t, d in c["items"])
    out.append(f'''<section class="slide warm cat" id="post14-{k+2}">
  {brand(chip(c["plan"]))}
  <p class="kicker"><svg><use href="#{c["icon"]}"/></svg>{k+1} · {e(c["name"])}</p>
  <h1 class="sm">{e(c["h"][0])}<span class="g">{e(c["h"][1])}</span></h1>
  <div class="card opts-card">{rows}</div>
  {foot(k+1)}
</section>''')
# 11. Fin
out.append(f'''<section class="slide warm" id="post14-{N}">
  {brand()}
  <h1>Essayez tout.<span class="g">Gratuitement.</span></h1>
  <p class="lead">Commencez avec la formule gratuite, <b>passez à Essentiel ou Pro</b> quand vous voulez : 10 jours d'essai, sans engagement.</p>
  <div class="plans">
    <div class="plan"><b>Découverte</b><div class="p">0 € <small>/ mois</small></div><span>3 galeries, protection complète, sélection, fiches clients, portfolio, appli</span></div>
    <div class="plan"><b>Essentiel</b><div class="p">15 € <small>/ mois</small></div><span>Tout Découverte, boutique de tirages, suppléments en ligne, factures, stand photo</span></div>
    <div class="plan pro"><b>Pro</b><div class="p">29 € <small>/ mois</small></div><span>Tout Essentiel, réservation, contrats, bons cadeaux, salle de presse, votre adresse</span></div>
  </div>
  <div class="idea card"><svg><use href="#i-bulb"/></svg><div><b>Une fonction vous manque ?</b><span>Proposez-la dans l'onglet Nouveautés &amp; suggestions : la plupart sont en ligne en quelques jours.</span></div></div>
  <div class="cta-row" style="margin-top:44px"><span class="cta">Créer mon compte gratuit <svg width="30" height="30"><use href="#arrow"/></svg></span><span>Sans carte bancaire<br/>Lien en bio</span></div>
  {foot(N-1, last=True)}
</section>''')

# 15. Affiche : toutes les fonctionnalités (fil + story)
def poster_all(id_, story):
    n = 4
    blocks = "".join(
        f'<div class="pa{" soon" if c["plan"] == "Bientôt" else ""}"><div class="pa-h"><svg><use href="#{c["icon"]}"/></svg><b>{e(c["name"])}</b>'
        + ('<em>Bientôt</em>' if c["plan"] == "Bientôt" else "") + "</div><ul>"
        + "".join(f"<li>{e(t.replace(' (Pro)', ''))}</li>" for t, _ in c["items"][:n]) + "</ul></div>"
        for c in CATS)
    return f'''<section class="slide warm poster{" story" if story else ""}" id="{id_}">
  {brand('<span class="new url">holypixx.com</span>')}
  <h1>Tout ce que fait Holypixx.<span class="g">Au même endroit.</span></h1>
  <div class="pa-grid">{blocks}</div>
  <p class="pa-foot"><b>Aucune commission</b> sur vos ventes de séances · <b>FR, EN, NL</b> · Essai gratuit, sans carte bancaire</p>
</section>'''
out.append(poster_all("post15", False))
out.append(poster_all("post15-story", True))

# 16. Affiche : une seule plateforme (fil + story)
UNI = [
  dict(cls="photo", img="famille/famille-06.jpeg", pos="50% 40%", spos="50% 62%", icon="i-heart", t="Studio et mariages",
       d="Réservation, contrats, galeries, sélection, tirages, bons cadeaux"),
  dict(cls="photo", img="portrait-enfant/portrait-enfant-18.jpeg", pos="50% 30%", spos="75% 34%", icon="i-school", t="Photo scolaire",
       d="Écoles, crèches, clubs : fiches parents QR, espace famille, labo"),
  dict(cls="stage", img=None, icon="i-mic", t="Presse et événements",
       d="Concerts, festivals, entreprises : médias, embargo, licences"),
  dict(cls="photo", img="portrait-enfant/portrait-enfant-07.jpeg", pos="50% 30%", spos="60% 22%", icon="i-ticket", t="Stand photo",
       d="Galeries commerciales, marchés de Noël, Saint-Nicolas, salons"),
]
def nowrap(t):
    return t.replace("Saint-Nicolas", '<span style="white-space:nowrap">Saint-Nicolas</span>')

def poster_one(id_, story):
    tiles = ""
    for u in UNI:
        bg = f' style="background-image:url({IMG}{u["img"]});background-position:{u["spos"] if story else u["pos"]}"' if u["img"] else ""
        extra = ""
        if u["cls"] == "stage":
            extra = ('<div class="press-pill"><span class="live"></span>Accès média · embargo 22 h</div>'
                     '<div class="press-stack"><div><svg><use href="#check"/></svg>24 photos validées · licence signée</div></div>')
        if u["t"] == "Stand photo":
            extra = '<div class="ticket">' + QR + '<span>Ticket n° 12</span></div>'
        tiles += (f'<div class="uni {u["cls"]}"{bg}>{extra}<div class="uni-txt"><span class="ic"><svg><use href="#{u["icon"]}-w"/></svg></span>'
                  f'<b>{e(u["t"])}{" <em>Bientôt</em>" if u.get("soon") else ""}</b><span>{nowrap(e(u["d"]))}</span></div></div>')
    return f'''<section class="slide warm poster one{" story" if story else ""}" id="{id_}">
  {brand('<span class="new url">holypixx.com</span>')}
  <h1>Une seule plateforme.<span class="g">Tous vos métiers.</span></h1>
  <p class="lead">Séances au studio, mariages, écoles, concerts ou stand au marché de Noël : <b>un compte, un abonnement, tous vos clients</b> au même endroit.</p>
  <div class="uni-grid">{tiles}</div>
  {'<p class="pa-foot">Galeries protégées · paiements en ligne · <b>aucune commission</b> sur vos séances</p>' if story else '<div class="one-foot"><span class="cta">Essai gratuit <svg width="28" height="28"><use href="#arrow"/></svg></span><span>Galeries protégées · paiements en ligne · <b>aucune commission</b> sur vos séances</span></div>'}
</section>'''
out.append(poster_one("post16", False))
out.append(poster_one("post16-story", True))

CSS = '''
<svg width="0" height="0" style="position:absolute">
  <symbol id="i-ticket" viewBox="0 0 24 24"><g fill="none" stroke="#3b3bf6" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 7.5a2 2 0 0 0 2-2h13a2 2 0 0 0 2 2v2a2.5 2.5 0 0 0 0 5v2a2 2 0 0 0-2 2h-13a2 2 0 0 0-2-2v-2a2.5 2.5 0 0 0 0-5z"/><path d="M14.5 6v2M14.5 11v2M14.5 16v2"/></g></symbol>
  <symbol id="i-heart-w" viewBox="0 0 24 24"><path d="M12 20s-7.5-4.6-7.5-10.1A4.4 4.4 0 0 1 12 7.4a4.4 4.4 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20Z" fill="none" stroke="#fff" stroke-width="1.9" stroke-linejoin="round"/></symbol>
  <symbol id="i-school-w" viewBox="0 0 24 24"><g fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m3 9 9-5 9 5-9 5z"/><path d="M7 11.5V16c1.5 1.5 3 2 5 2s3.5-.5 5-2v-4.5"/></g></symbol>
  <symbol id="i-mic-w" viewBox="0 0 24 24"><g fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5v3M8.5 20.5h7"/></g></symbol>
  <symbol id="i-ticket-w" viewBox="0 0 24 24"><g fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 7.5a2 2 0 0 0 2-2h13a2 2 0 0 0 2 2v2a2.5 2.5 0 0 0 0 5v2a2 2 0 0 0-2 2h-13a2 2 0 0 0-2-2v-2a2.5 2.5 0 0 0 0-5z"/><path d="M14.5 6v2M14.5 11v2M14.5 16v2"/></g></symbol>
  <symbol id="i-qr-w" viewBox="0 0 24 24"><g fill="#0b0b10"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="3" height="3"/><rect x="18" y="18" width="3" height="3"/><rect x="18" y="14" width="3" height="2"/><rect x="14" y="19" width="3" height="2"/></g><g fill="#fff"><rect x="5" y="5" width="3" height="3"/><rect x="16" y="5" width="3" height="3"/><rect x="5" y="16" width="3" height="3"/></g></symbol>
</svg>
<style>
  .chip.soon { background: #fff4e5; color: #b45309; }
  .slide.cat .kicker { margin-top: 52px; }
  .slide.cat .kicker svg { width: 34px; height: 34px; }
  .slide.cat h1.sm { font-size: 70px; line-height: 1.02; }
  .opts-card { margin-top: 44px; padding: 8px 36px; }
  .opt { display: grid; grid-template-columns: 38px 1fr; gap: 22px; padding: 21px 0; border-bottom: 1px solid var(--line); }
  .opt:last-child { border-bottom: 0; }
  .opt .bx { width: 36px; height: 36px; border-radius: 10px; background: var(--accent); display: grid; place-items: center; margin-top: 2px; }
  .opt .bx svg { width: 24px; height: 24px; }
  .opt b { display: block; font: 600 28px/1.2 Geist; letter-spacing: -.012em; }
  .opt span { display: block; margin-top: 6px; font: 400 22px/1.4 Geist; color: var(--muted); }
  .cover-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-top: 54px; }
  .ct { position: relative; display: grid; gap: 14px; align-content: start; padding: 26px 24px 24px; border-radius: 22px; background: #fff; border: 1px solid var(--line); min-height: 172px; }
  .ct svg { width: 38px; height: 38px; }
  .ct b { font: 600 25px/1.2 Geist; letter-spacing: -.012em; }
  .ct .n { position: absolute; top: 22px; right: 22px; font: 500 19px "Geist Mono"; color: #b3b3c2; }
  .ct em, .pa em, .uni em { font-style: normal; display: inline-block; padding: 4px 11px; border-radius: 99px; background: #fff4e5; color: #b45309; font: 600 16px Geist; justify-self: start; }
  .idea { display: grid; grid-template-columns: 44px 1fr; gap: 20px; padding: 28px 30px; margin-top: 34px; }
  .idea svg { width: 40px; height: 40px; }
  .idea b { display: block; font: 600 27px/1.25 Geist; }
  .idea span { display: block; margin-top: 6px; font: 400 21px/1.45 Geist; color: var(--muted); }
  .plans { margin-top: 44px; }
  /* Affiches */
  .slide.poster { padding: 70px 64px 0; }
  .slide.poster .brand .url { font-size: 22px; }
  .slide.poster h1 { margin-top: 44px; font-size: 76px; }
  .slide.story { height: 1920px; padding-top: 200px; }
  .slide.story h1 { margin-top: 52px; font-size: 80px; }
  .pa-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin-top: 44px; }
  .pa { padding: 22px 22px 20px; border-radius: 20px; background: #fff; border: 1px solid var(--line); box-shadow: 0 14px 30px rgba(22,22,48,.05); }
  .pa-h { display: grid; grid-template-columns: 30px 1fr; align-items: start; column-gap: 12px; row-gap: 10px; }
  .pa-h svg { width: 30px; height: 30px; margin-top: -2px; }
  .pa-h em { grid-column: 2; }
  .pa-h b { font: 650 23px/1.15 Geist; letter-spacing: -.015em; }
  .pa ul { list-style: none; margin-top: 16px; display: grid; gap: 9px; }
  .pa li { position: relative; padding-left: 20px; font: 400 19.5px/1.3 Geist; color: var(--ink-2); }
  .pa li::before { content: ""; position: absolute; left: 2px; top: 9px; width: 7px; height: 7px; border-radius: 50%; background: var(--accent); }
  .pa-foot { margin-top: 30px; font: 400 21px/1.4 Geist; color: var(--muted); text-align: center; }
  .pa-foot b { color: var(--ink); font-weight: 600; }
  .story .pa-grid { grid-template-columns: repeat(2, 1fr); gap: 14px; margin-top: 46px; }
  .story .pa-h { display: flex; align-items: center; gap: 12px; }
  .story .pa { padding: 26px 26px 24px; }
  .story .pa:last-child { grid-column: 1 / -1; }
  .story .pa:last-child ul { grid-template-columns: 1fr 1fr; column-gap: 24px; }
  .story .pa-h b { font-size: 25px; }
  .story .pa li { font-size: 20px; }
  .story .pa ul { gap: 7px; margin-top: 14px; }
  .story .pa-foot { margin-top: 30px; font-size: 22px; }
  .one .lead { font-size: 27px; margin-top: 24px; max-width: none; }
  .uni-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 38px; }
  .uni { position: relative; height: 362px; border-radius: 26px; overflow: hidden; background: #222 center / cover no-repeat; display: flex; align-items: flex-end; }
  .uni.photo::after { content: ""; position: absolute; inset: 0; background: linear-gradient(180deg, rgba(8,8,20,0) 30%, rgba(8,8,20,.78) 100%); }
  .uni.stage { background: radial-gradient(120% 80% at 20% 0%, #5b4bff 0%, rgba(59,59,246,0) 55%), radial-gradient(90% 70% at 90% 10%, #c0399a 0%, rgba(192,57,154,0) 55%), #0b0b18; }
  .uni-txt { position: relative; z-index: 1; padding: 26px 26px 26px; color: #fff; }
  .uni .ic { width: 48px; height: 48px; border-radius: 13px; background: rgba(255,255,255,.18); backdrop-filter: blur(6px); display: grid; place-items: center; margin-bottom: 14px; }
  .uni .ic svg { width: 28px; height: 28px; }
  .uni b { display: block; font: 650 31px/1.1 Geist; letter-spacing: -.02em; }
  .uni b em { vertical-align: 5px; margin-left: 6px; }
  .uni .uni-txt > span:last-child { display: block; margin-top: 8px; font: 400 19px/1.4 Geist; color: rgba(255,255,255,.86); }
  .press-pill { position: absolute; top: 24px; left: 24px; z-index: 1; display: inline-flex; align-items: center; gap: 10px; padding: 10px 16px; border-radius: 99px; background: rgba(255,255,255,.12); border: 1px solid rgba(255,255,255,.22); color: #fff; font: 500 18px Geist; }
  .press-pill .live { width: 10px; height: 10px; border-radius: 50%; background: #ff4d6d; box-shadow: 0 0 0 5px rgba(255,77,109,.25); }
  .ticket { position: absolute; top: 22px; right: 22px; z-index: 1; display: grid; justify-items: center; gap: 6px; padding: 14px 16px 10px; border-radius: 14px; background: #fff; box-shadow: 0 14px 30px rgba(0,0,0,.25); transform: rotate(4deg); }
  .ticket .qr { width: 96px; height: 96px; display: block; }
  .press-stack { position: absolute; z-index: 1; left: 24px; right: 24px; top: 80px; display: flex; }
  .press-stack div { display: flex; align-items: center; gap: 10px; padding: 12px 16px; border-radius: 14px; background: rgba(255,255,255,.95); color: var(--ink); font: 500 18px Geist; }
  .press-stack svg { width: 22px; height: 22px; flex: none; }
  .ticket span { font: 600 15px "Geist Mono"; color: var(--ink); }
  .one-foot { display: flex; align-items: center; gap: 26px; margin-top: 34px; }
  .one-foot .cta { padding: 22px 32px; font-size: 27px; flex: none; }
  .one-foot > span:last-child { font: 400 21px/1.4 Geist; color: var(--muted); }
  .one-foot b { color: var(--ink); font-weight: 600; }
  .story.one .lead { font-size: 28px; margin-top: 26px; }
  .story .uni-grid { grid-template-columns: 1fr; gap: 14px; margin-top: 40px; }
  .story .uni { height: 232px; }
  .story .press-pill { left: auto; right: 24px; }
  .story .press-stack { display: none; }
  .story .ticket { top: 50%; transform: translateY(-50%) rotate(4deg); right: 34px; }
  .story .uni.photo::after { background: linear-gradient(90deg, rgba(8,8,20,.82) 0%, rgba(8,8,20,.35) 60%, rgba(8,8,20,0) 100%); }
  .story .uni-txt { max-width: 640px; align-self: center; }
  .story .one-foot { margin-top: 48px; }
</style>
'''
head = open(D + "head.part").read()
open(D + "slides.template.html", "w").write(head + CSS + "\n" + "\n\n".join(out) + "\n</body>\n</html>\n")
print("ok", len(out))

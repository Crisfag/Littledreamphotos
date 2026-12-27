# Génère slides.template.html : carrousel Jarvis (post 17, 5 images 1080 × 1350)
# et story Jarvis en FR, EN et NL (1080 × 1920).
#   python3 generate.py && node build.mjs
import html

SYMBOLS = '''
<svg width="0" height="0" style="position:absolute">
<symbol id="logo" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#3b3bf6"/><path d="M10 8v16M22 8v16M10 16h12" stroke="#fff" stroke-width="3" stroke-linecap="round"/></symbol>
<symbol id="arrow" viewBox="0 0 24 24"><path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></symbol>
<symbol id="check" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#16a34a" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></symbol>
<symbol id="i-cal" viewBox="0 0 24 24"><g fill="none" stroke="#3b3bf6" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></g></symbol>
<symbol id="i-mic" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5v3M8.5 20.5h7"/></g></symbol>
<symbol id="i-chat" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 5.5h15v10h-8l-4.5 3.5v-3.5H4.5z"/></g></symbol>
<symbol id="i-sparkle" viewBox="0 0 24 24"><path d="M12 3.5c.6 4.3 2.5 6.6 7.5 8.5-5 1.9-6.9 4.2-7.5 8.5-.6-4.3-2.5-6.6-7.5-8.5 5-1.9 6.9-4.2 7.5-8.5Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></symbol>
<symbol id="i-lock" viewBox="0 0 24 24"><g fill="none" stroke="#62626f" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></g></symbol>
</svg>'''

CSS = '''
  @font-face { font-family: "Geist"; font-weight: 300 700; src: url(assets/fonts/geist-latin.woff2) format("woff2"); unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215; }
  @font-face { font-family: "Geist"; font-weight: 300 700; src: url(assets/fonts/geist-latin-ext.woff2) format("woff2"); unicode-range: U+0100-02BA, U+02BD-02C5, U+1E00-1E9F, U+20A0-20AB, U+20AD-20C4; }
  @font-face { font-family: "Geist Mono"; font-weight: 400 500; src: url(assets/fonts/geist-mono-latin.woff2) format("woff2"); }
  :root { --accent: #3b3bf6; --accent-soft: #ededff; --ink: #0b0b10; --ink-2: #2f2f3a; --muted: #62626f; --grey: #8b8b99; --line: #e6e6ee; --mist: #f6f6f9; --mist-2: #eeeef4; --ok: #16a34a; --ok-bg: #eaf7ef; --warm: #f7f1ea;
          --night: #0a0a12; --night-line: #2a2a3d; --night-text: #ecebf5; --night-muted: #a3a3ba; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #ddd; font-family: Geist, sans-serif; color: var(--ink); }
  .slide { position: relative; width: 1080px; height: 1350px; overflow: hidden; background: #fff; padding: 76px 84px 0; margin: 0 0 40px; }
  .slide.story { height: 1920px; padding: 120px 84px 0; }
  .slide.warm { background: linear-gradient(180deg, #fff 0%, #fff 52%, var(--warm) 100%); }
  .slide.night { color: var(--night-text); background: radial-gradient(90% 70% at 85% 10%, rgba(63, 208, 244, .16) 0%, rgba(63, 208, 244, 0) 60%), radial-gradient(120% 90% at 0% 0%, #23238a 0%, var(--night) 58%), var(--night); }
  .brand { display: flex; align-items: center; gap: 16px; font: 600 31px/1 Geist; letter-spacing: -.01em; }
  .brand svg { width: 46px; height: 46px; }
  .brand .new { margin-left: auto; }
  .night .brand { color: #fff; }
  h1 { margin-top: 60px; font: 650 90px/.98 Geist; letter-spacing: -.045em; }
  h1 .g { color: var(--grey); display: block; }
  .night h1 { color: #fff; }
  .night h1 .g { color: #8f8fc8; }
  .lead { margin-top: 30px; font: 400 31px/1.5 Geist; color: var(--muted); max-width: 880px; }
  .lead b { color: var(--ink); font-weight: 600; }
  .night .lead { color: var(--night-muted); }
  .night .lead b { color: #fff; }
  .kicker { display: inline-flex; align-items: center; gap: 12px; margin-top: 56px; font: 600 24px Geist; color: var(--accent); }
  .kicker .n { width: 40px; height: 40px; border-radius: 50%; background: var(--accent); color: #fff; display: grid; place-items: center; font-size: 21px; }
  .kicker + h1 { margin-top: 22px; font-size: 80px; }
  .chip { display: inline-flex; align-items: center; gap: 10px; padding: 9px 18px; border-radius: 99px; font: 600 21px Geist; background: var(--mist); color: var(--ink-2); }
  .chip.acc { background: var(--accent-soft); color: #2626d4; }
  .chip.glow { background: rgba(255, 255, 255, .1); color: #fff; box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .18); }
  .chip.glow i { width: 10px; height: 10px; border-radius: 50%; background: #3fd0f4; box-shadow: 0 0 12px #3fd0f4; }
  .foot { position: absolute; left: 84px; right: 84px; bottom: 58px; display: flex; justify-content: space-between; align-items: center; }
  .dots { display: flex; gap: 10px; align-items: center; }
  .dots i { width: 10px; height: 10px; border-radius: 99px; background: #d7d7e0; }
  .dots i.on { width: 30px; background: var(--accent); }
  .night .dots i { background: rgba(255, 255, 255, .22); }
  .night .dots i.on { background: #fff; }
  .swipe { font: 500 26px Geist; display: flex; align-items: center; gap: 12px; }
  .swipe svg { width: 30px; height: 30px; }
  .url { font: 400 24px "Geist Mono"; color: var(--muted); }
  .night .url { color: var(--night-muted); }

  /* L'orbe de Jarvis, comme dans l'espace photographe. */
  .orb { position: absolute; width: 420px; height: 420px; }
  .orb i { position: absolute; inset: 0; border-radius: 50%; border: 3px solid rgba(120, 200, 255, .45); border-top-color: transparent; }
  .orb i:nth-child(1) { inset: 118px; border: 0; background: radial-gradient(circle at 35% 30%, #d8faff, #3fd0f4 42%, #3b3bf6 100%); box-shadow: 0 0 90px rgba(63, 208, 244, .7), 0 0 200px rgba(59, 59, 246, .55); }
  .orb i:nth-child(2) { inset: 62px; border-style: dashed; border-color: rgba(120, 200, 255, .5); transform: rotate(-20deg); }
  .orb i:nth-child(3) { transform: rotate(40deg); }
  .orb i:nth-child(4) { inset: -70px; border-width: 1.5px; border-color: rgba(120, 200, 255, .16); }

  /* Conversation */
  .win { border-radius: 26px; background: #fff; overflow: hidden; box-shadow: 0 50px 100px -30px rgba(20, 20, 60, .35), 0 0 0 1px rgba(20, 20, 60, .07); }
  .win-head { display: flex; align-items: center; gap: 20px; padding: 26px 30px; color: var(--night-text); background: radial-gradient(120% 140% at 0% 0%, #23238a 0%, var(--night) 55%), var(--night); }
  .win-head .mini { position: relative; width: 64px; height: 64px; flex: none; }
  .win-head .mini i { position: absolute; inset: 0; border-radius: 50%; border: 2px solid rgba(120, 200, 255, .55); border-top-color: transparent; }
  .win-head .mini i:nth-child(1) { inset: 17px; border: 0; background: radial-gradient(circle at 35% 30%, #c8f6ff, #3fd0f4 45%, #3b3bf6 100%); box-shadow: 0 0 24px rgba(63, 208, 244, .7); }
  .win-head .mini i:nth-child(2) { inset: 7px; border-style: dashed; }
  .win-head b { display: block; font: 600 29px Geist; color: #fff; letter-spacing: -.01em; }
  .win-head em { display: block; margin-top: 4px; font: 400 21px Geist; font-style: normal; color: var(--night-muted); }
  .log { display: grid; gap: 20px; padding: 30px; background: var(--mist); font: 400 25px/1.5 Geist; color: var(--ink-2); }
  .u { justify-self: end; max-width: 82%; padding: 16px 22px; border-radius: 22px 22px 6px 22px; background: var(--accent); color: #fff; }
  .bot { justify-self: start; max-width: 94%; padding: 20px 26px; border-radius: 22px 22px 22px 6px; background: #fff; border: 1px solid var(--line); }
  .bot b { color: var(--ink); font-weight: 600; }
  .bot ul { margin-top: 6px; padding-left: 28px; }
  .bot li + li { margin-top: 4px; }
  .bot p + p, .bot ul + p { margin-top: 12px; }
  .seen { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 14px; font: 400 19px Geist; color: var(--muted); }
  .seen span { padding: 3px 12px; border-radius: 99px; background: var(--mist-2); }
  .inp { display: flex; align-items: center; gap: 16px; padding: 18px 20px 18px 30px; border-top: 1px solid var(--line); font: 400 23px Geist; color: var(--muted); }
  .inp .mic { margin-left: auto; width: 54px; height: 54px; border-radius: 50%; background: var(--accent-soft); color: var(--accent); display: grid; place-items: center; }
  .inp .mic svg { width: 26px; height: 26px; }

  /* Questions rapides */
  .asks { display: flex; flex-wrap: wrap; gap: 14px; }
  .ask { padding: 16px 26px; border-radius: 99px; background: #fff; border: 1.5px solid var(--line); font: 500 25px Geist; color: var(--ink-2); box-shadow: 0 14px 30px -18px rgba(20, 20, 60, .3); }
  .ask.on { background: var(--accent); border-color: var(--accent); color: #fff; }

  /* Action à confirmer */
  .pend { padding: 30px; border-radius: 26px; border: 2.5px solid var(--accent); background: var(--accent-soft); box-shadow: 0 40px 80px -36px rgba(59, 59, 246, .5); }
  .pend-t { font: 600 26px Geist; color: var(--ink); }
  .act { display: flex; justify-content: space-between; align-items: center; gap: 24px; margin-top: 18px; padding: 22px 24px; background: #fff; border-radius: 16px; font: 400 25px/1.45 Geist; color: var(--ink-2); }
  .act b { color: var(--ink); font-weight: 600; }
  .ok-box { flex: none; display: flex; align-items: center; gap: 10px; font: 500 22px Geist; color: var(--ink); }
  .ok-box i { width: 30px; height: 30px; border-radius: 8px; background: var(--accent); display: grid; place-items: center; }
  .ok-box i svg { width: 22px; height: 22px; }
  .btns { display: flex; gap: 14px; margin-top: 22px; }
  .btn { padding: 18px 30px; border-radius: 14px; font: 600 24px Geist; }
  .btn.p { background: var(--accent); color: #fff; box-shadow: 0 14px 30px rgba(59, 59, 246, .3); }
  .btn.g { background: #fff; color: var(--ink-2); box-shadow: inset 0 0 0 1.5px var(--line); }
  .toast { position: absolute; display: flex; gap: 18px; align-items: center; padding: 22px 26px; border-radius: 20px; background: #fff; border: 1px solid var(--line); box-shadow: 0 24px 50px rgba(22, 22, 48, .16); }
  .toast .ck { width: 56px; height: 56px; border-radius: 14px; background: var(--ok-bg); display: grid; place-items: center; flex: none; }
  .toast .ck svg { width: 30px; height: 30px; }
  .toast b { display: block; font: 600 24px/1.25 Geist; }
  .toast span { display: block; font: 400 20px/1.4 Geist; color: var(--muted); margin-top: 3px; }
  .never { display: flex; gap: 16px; align-items: flex-start; font: 400 25px/1.5 Geist; color: var(--muted); }
  .never svg { width: 32px; height: 32px; flex: none; margin-top: 3px; }
  .never b { color: var(--ink); font-weight: 600; }

  /* Fin */
  .cta { display: inline-flex; align-items: center; gap: 14px; padding: 26px 38px; border-radius: 18px; background: var(--accent); color: #fff; font: 600 31px Geist; box-shadow: 0 18px 36px rgba(59, 59, 246, .45); }
  .cta svg { width: 32px; height: 32px; }
  .facts { display: grid; gap: 0; border-top: 1px solid var(--night-line); }
  .fact { display: grid; grid-template-columns: 56px 1fr; gap: 22px; align-items: center; padding: 26px 0; border-bottom: 1px solid var(--night-line); }
  .fact .ic { width: 56px; height: 56px; border-radius: 16px; background: rgba(255, 255, 255, .08); color: #9fe6fb; display: grid; place-items: center; }
  .fact .ic svg { width: 28px; height: 28px; }
  .fact b { display: block; font: 600 29px/1.25 Geist; color: #fff; }
  .fact span { display: block; margin-top: 4px; font: 400 22px/1.4 Geist; color: var(--night-muted); }
'''

def esc(s): return s  # textes écrits à la main, HTML voulu

def dots(n, total=5):
    return '<div class="dots">' + "".join('<i class="on"></i>' if i == n else "<i></i>" for i in range(total)) + "</div>"

def brand(extra=""):
    return f'<div class="brand"><svg><use href="#logo"/></svg>Holypixx{extra}</div>'

def chat(t, compact=False):
    items = "".join(f"<li>{x}</li>" for x in t["items"])
    return f'''<div class="win">
      <div class="win-head"><span class="mini"><i></i><i></i><i></i></span><span><b>{t["hello"]}</b><em>{t["sub"]}</em></span></div>
      <div class="log">
        <p class="u">{t["ask"]}</p>
        <div class="bot"><p class="seen">{t["seen"]} {"".join("<span>"+x+"</span>" for x in t["seen_items"])}</p>
          <p><b>{t["today"]}</b></p><ul>{items}</ul><p>{t["prio"]}</p></div>
      </div>
      {"" if compact else '<div class="inp"><span>' + t["input"] + '</span><span class="mic"><svg><use href="#i-mic"/></svg></span></div>'}
    </div>'''

def pending(t):
    return f'''<div class="pend">
      <p class="pend-t">{t["propose"]}</p>
      <div class="act"><span>{t["action"]}</span><span class="ok-box"><i><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg></i>{t["agree"]}</span></div>
      <div class="btns"><span class="btn p">{t["confirm"]}</span><span class="btn g">{t["refuse"]}</span></div>
    </div>'''

FR = dict(
  hello="Bonjour, Camille", sub="Jarvis · votre assistant personnel", ask="Fais-moi mon briefing du jour.",
  seen="Consulté :", seen_items=["Planning", "Factures", "Galeries"], today="Aujourd'hui",
  items=["10 h : séance naissance de Léa", "2 factures en attente : <b>380 €</b>", "Sélection des Martin : 5 jours d'attente"],
  prio="Priorité : relancer la facture de Tom.", input="Demandez-moi ce que vous voulez…",
  propose="Je propose :", action="Ajouter au planning <b>« Rappeler Léa pour l'album »</b> vendredi 8 janvier à 14 h",
  agree="D'accord", confirm="Confirmer", refuse="Refuser",
)

slides = []
# 1. Couverture
slides.append(f'''<section class="slide night" id="post17-1">
  {brand('<span class="new chip glow"><i></i>Nouveau</span>')}
  <h1>Jarvis.<span class="g">Votre assistant<br>personnel.</span></h1>
  <p class="lead">Il connaît votre studio&nbsp;: planning, clients, ventes, factures. <b>Demandez-lui, il répond avec vos chiffres.</b></p>
  <div class="orb" style="left:360px; top:740px"><i></i><i></i><i></i><i></i></div>
  <p class="u" style="position:absolute; left:84px; top:770px; font:400 27px/1.45 Geist; padding:18px 26px; border-radius:24px 24px 6px 24px; background:var(--accent); color:#fff; box-shadow:0 20px 40px rgba(0,0,0,.35)">Qui dois-je relancer cette semaine&nbsp;?</p>
  <p style="position:absolute; right:84px; top:1070px; max-width:460px; font:400 25px/1.45 Geist; padding:20px 26px; border-radius:24px 24px 24px 6px; background:#fff; color:var(--ink-2); box-shadow:0 24px 50px rgba(0,0,0,.4)"><b style="color:var(--ink)">3 clients</b>&nbsp;: la facture de Tom, la sélection des Martin, l'acompte de Sarah.</p>
  <div class="foot">{dots(0)}<span class="swipe" style="color:#fff">Glissez<svg><use href="#arrow"/></svg></span></div>
</section>''')

# 2. Le briefing
slides.append(f'''<section class="slide warm" id="post17-2">
  {brand()}
  <p class="kicker"><span class="n">1</span>Votre briefing du jour</p>
  <h1>Chaque matin,<span class="g">l'essentiel en une phrase.</span></h1>
  <div style="margin-top:56px">{chat(FR)}</div>
  <div class="foot">{dots(1)}<span class="swipe">Glissez<svg><use href="#arrow"/></svg></span></div>
</section>''')

# 3. Vos chiffres
slides.append(f'''<section class="slide warm" id="post17-3">
  {brand()}
  <p class="kicker"><span class="n">2</span>Des réponses avec vos chiffres</p>
  <h1>Demandez-lui<span class="g">comme à un assistant.</span></h1>
  <div class="asks" style="margin-top:52px">
    <span class="ask on">Comment vont mes ventes ce mois-ci&nbsp;?</span>
    <span class="ask">Quelles séances la semaine prochaine&nbsp;?</span>
    <span class="ask">Quels bons cadeaux restent à utiliser&nbsp;?</span>
    <span class="ask">Quelles galeries expirent bientôt&nbsp;?</span>
  </div>
  <div class="win" style="margin-top:44px">
    <div class="log" style="background:#fff">
      <div class="bot" style="max-width:100%; border:0; padding:6px 4px"><p class="seen">Consulté : <span>Ventes</span><span>Réservations</span></p>
        <p><b>Ce mois-ci : 2&nbsp;340&nbsp;€ encaissés</b>, soit 18&nbsp;% de plus que le mois dernier.</p>
        <p>Votre meilleure vente&nbsp;: les séances famille, avec <b>12 réservations</b>. Il reste 3 créneaux samedi.</p></div>
    </div>
  </div>
  <div class="foot">{dots(2)}<span class="swipe">Glissez<svg><use href="#arrow"/></svg></span></div>
</section>''')

# 4. Votre accord
slides.append(f'''<section class="slide warm" id="post17-4">
  {brand()}
  <p class="kicker"><span class="n">3</span>Rien sans votre accord</p>
  <h1>Il propose.<span class="g">Vous confirmez.</span></h1>
  <div style="margin-top:56px">{pending(FR)}</div>
  <div class="toast" style="right:56px; top:745px"><span class="ck"><svg><use href="#check"/></svg></span><span><b>Ajouté au planning</b><span>Vendredi 8 janvier · 14 h</span></span></div>
  <div class="never" style="position:absolute; left:84px; right:84px; top:1000px"><svg><use href="#i-lock"/></svg><p>Jarvis <b>n'écrit jamais à vos clients</b> et ne touche ni à vos galeries, ni à vos factures, ni à vos réservations.</p></div>
  <div class="foot">{dots(3)}<span class="swipe">Glissez<svg><use href="#arrow"/></svg></span></div>
</section>''')

# 5. Fin
slides.append(f'''<section class="slide night" id="post17-5">
  {brand('<span class="new url">holypixx.com</span>')}
  <h1>Inclus dans<span class="g">la formule Pro.</span></h1>
  <div class="facts" style="margin-top:64px">
    <div class="fact"><span class="ic"><svg><use href="#i-chat"/></svg></span><span><b>20 questions par jour</b><span>Briefing, relances, ventes, planning</span></span></div>
    <div class="fact"><span class="ic"><svg><use href="#i-mic"/></svg></span><span><b>À l'écrit ou à voix haute</b><span>Au clavier ou au micro, sur ordinateur et téléphone</span></span></div>
    <div class="fact"><span class="ic"><svg><use href="#i-sparkle"/></svg></span><span><b>Dans votre espace Holypixx</b><span>Onglet Jarvis, en tête du menu</span></span></div>
  </div>
  <div class="orb" style="right:-170px; top:840px; opacity:.5"><i></i><i></i><i></i><i></i></div>
  <div style="position:absolute; left:84px; bottom:150px; display:flex; align-items:center; gap:28px">
    <span class="cta">Essai gratuit de 10 jours<svg><use href="#arrow"/></svg></span>
  </div>
  <div class="foot">{dots(4)}<span class="url">Lien en bio</span></div>
</section>''')

# Stories FR / EN / NL
STORY = {
 "fr": dict(t1="Jarvis.", t2="Votre assistant<br>personnel.", lead="Il connaît votre studio et répond <b>avec vos chiffres</b>. Rien ne bouge sans votre accord.",
            badge="Nouveau", cta="Inclus dans la formule Pro", url="holypixx.com", chat=FR),
 "en": dict(t1="Jarvis.", t2="Your personal<br>assistant.", lead="It knows your studio and answers <b>with your figures</b>. Nothing changes without your OK.",
            badge="New", cta="Included in the Pro plan", url="holypixx.com/en",
            chat=dict(hello="Good morning, Camille", sub="Jarvis · your personal assistant", ask="Give me my daily briefing.", seen="Checked:", seen_items=["Planning", "Invoices", "Galleries"], today="Today",
                      items=["10 am: Léa's newborn session", "2 unpaid invoices: <b>€380</b>", "The Martins' selection: waiting 5 days"], prio="Priority: chase Tom's invoice.", input="Ask me anything…",
                      propose="I suggest:", action="Add <b>“Call Léa about the album”</b> to the planning, Friday 8 January at 2 pm", agree="OK", confirm="Confirm", refuse="Decline")),
 "nl": dict(t1="Jarvis.", t2="Je persoonlijke<br>assistent.", lead="Hij kent je studio en antwoordt <b>met jouw cijfers</b>. Niets verandert zonder jouw akkoord.",
            badge="Nieuw", cta="Inbegrepen in de formule Pro", url="holypixx.com/nl",
            chat=dict(hello="Goedemorgen, Camille", sub="Jarvis · je persoonlijke assistent", ask="Geef me mijn briefing van vandaag.", seen="Bekeken:", seen_items=["Planning", "Facturen", "Galerijen"], today="Vandaag",
                      items=["10 u: newbornshoot van Léa", "2 openstaande facturen: <b>€ 380</b>", "Selectie van de Martins: 5 dagen"], prio="Prioriteit: de factuur van Tom opvolgen.", input="Vraag me wat je wilt…",
                      propose="Ik stel voor:", action="<b>‘Léa bellen over het album’</b> toevoegen aan de planning, vrijdag 8 januari om 14 u", agree="Akkoord", confirm="Bevestigen", refuse="Weigeren")),
}
for lang, s in STORY.items():
    c = s["chat"]
    slides.append(f'''<section class="slide story night" id="post17-story-{lang}" lang="{lang}">
  {brand('<span class="new chip glow"><i></i>' + s["badge"] + '</span>')}
  <h1 style="margin-top:80px; font-size:104px">{s["t1"]}<span class="g">{s["t2"]}</span></h1>
  <p class="lead" style="font-size:33px">{s["lead"]}</p>
  <div class="orb" style="right:-150px; top:180px; opacity:.45; transform:scale(.75)"><i></i><i></i><i></i><i></i></div>
  <div style="margin-top:72px; position:relative">{chat(c)}</div>
  <div style="position:absolute; left:84px; right:84px; bottom:290px; display:flex; justify-content:space-between; align-items:center">
    <span class="cta">{s["cta"]}<svg><use href="#arrow"/></svg></span><span class="url" style="font-size:26px">{s["url"]}</span>
  </div>
</section>''')

page = f'''<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<!-- Post 17 : carrousel Jarvis (5 images) et story Jarvis FR/EN/NL. Généré par generate.py. -->
<base href="file:///home/user/Littledreamphotos/galerie/web/" />
<style>{CSS}</style>
</head>
<body>
{SYMBOLS}
{"".join(slides)}
</body>
</html>
'''
open("slides.template.html", "w", encoding="utf-8").write(page)
print("slides.template.html")

# Polices des bons cadeaux personnalisés (licence SIL OFL, voir
# assets/giftfonts/OFL.txt) : instance fixe de chaque graisse, jeu de
# caractères latin, sans crénage ni ligatures (le PDF et l'éditeur mesurent
# alors exactement pareil). Écrit assets/giftfonts/*.ttf et src/giftfonts.js
# (polices en base64 et largeurs des caractères, pour la mise en page).
#
#   python3 scripts/build-giftfonts.py <dossier des polices Google Fonts> assets/giftfonts src/giftfonts.js
import sys, os, json, base64
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools import subset
D, OUT, JS = sys.argv[1], sys.argv[2], sys.argv[3]
META = {}
JOBS = [
  ("PlayfairDisplay[wght].ttf", 400, "playfair-regular"), ("PlayfairDisplay[wght].ttf", 700, "playfair-bold"),
  ("PlayfairDisplay-Italic[wght].ttf", 400, "playfair-italic"),
  ("CormorantGaramond[wght].ttf", 500, "cormorant-regular"), ("CormorantGaramond[wght].ttf", 700, "cormorant-bold"),
  ("CormorantGaramond-Italic[wght].ttf", 500, "cormorant-italic"),
  ("Montserrat[wght].ttf", 400, "montserrat-regular"), ("Montserrat[wght].ttf", 600, "montserrat-bold"),
  ("Jost[wght].ttf", 400, "jost-regular"), ("Jost[wght].ttf", 600, "jost-bold"),
  ("DMSerifDisplay-Regular.ttf", None, "dmserif-regular"),
  ("GreatVibes-Regular.ttf", None, "greatvibes-regular"),
  ("Caveat[wght].ttf", 400, "caveat-regular"), ("Caveat[wght].ttf", 700, "caveat-bold"),
]
UNI = "U+0020-007E,U+00A0-017F,U+2000-206F,U+20AC,U+2122,U+2212"
for src, w, name in JOBS:
    f = TTFont(os.path.join(D, src))
    if w is not None and "fvar" in f:
        f = instancer.instantiateVariableFont(f, {"wght": w}, updateFontNames=False)
    opts = subset.Options()
    opts.layout_features = []; opts.hinting = False; opts.desubroutinize = True          # ni crénage ni ligatures : PDF et écran mesurent pareil
    opts.name_IDs = ["*"]; opts.notdef_outline = True; opts.drop_tables += ["GPOS", "GSUB", "kern", "STAT", "fvar", "gvar", "HVAR", "MVAR", "avar"]
    s = subset.Subsetter(opts); s.populate(unicodes=subset.parse_unicodes(UNI)); s.subset(f)
    p = os.path.join(OUT, name + ".ttf"); f.save(p); print(name, os.path.getsize(p))
    g = TTFont(p)
    upm = g["head"].unitsPerEm
    cmap = g.getBestCmap(); hmtx = g["hmtx"].metrics
    META[name] = {
        "upm": upm, "ascent": g["hhea"].ascent, "descent": -g["hhea"].descent,
        "widths": ",".join(f"{cp:x}:{hmtx[gl][0]:x}" for cp, gl in sorted(cmap.items())),
        "missing": hmtx[".notdef"][0] if ".notdef" in hmtx else upm // 2,
        "b64": base64.b64encode(open(p, "rb").read()).decode(),
    }
with open(JS, "w") as out:
    out.write("// Généré par scripts/build-giftfonts.py : ne pas modifier à la main.\n")
    out.write("// Polices des bons cadeaux (SIL OFL) : fichier en base64, métriques\n")
    out.write("// verticales et largeurs « point de code hexadécimal : largeur ».\n")
    out.write("export const GIFT_FONT_FILES = " + json.dumps(META, separators=(",", ":")) + ";\n")

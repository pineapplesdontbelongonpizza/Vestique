"""
knowledge.py - Vestique fashion knowledge base.

Everything the stylist "knows" lives here:
  * what each kind of garment is (warmth, formality, bulk, breathability, rain, coverage...)
  * colour facts (neutral or not, colour family, mood tags)
  * hard rules (an outfit that breaks one is never shown)
  * soft scores (how GOOD a legal outfit is)
  * the feature vector used by the trained model (train.py / stylist.py)

Pieces are plain dicts. An outfit is a dict with some of these keys:
  top, bottom, dress, outer, shoes
"""
import colorsys
import math
import re

OCCASIONS = ["Casual", "College", "Work", "Date", "Party", "Formal"]
MOODS = ["Cosy", "Bold", "Minimal", "Elegant", "Playful"]

# lo/hi = allowed formality range (1 = loungewear, 5 = black tie)
# tg = ideal formality, sporty = gym-style pieces allowed, outer_lo = min formality of a jacket/coat
OCC = {
    "Casual":  dict(lo=0.0, hi=4.0, tg=1.8, sporty=True,  outer_lo=0.0),
    "College": dict(lo=0.0, hi=4.0, tg=1.7, sporty=True,  outer_lo=0.0),
    "Work":    dict(lo=2.0, hi=5.0, tg=3.6, sporty=False, outer_lo=1.5),
    "Date":    dict(lo=1.0, hi=5.0, tg=3.2, sporty=False, outer_lo=1.0),
    "Party":   dict(lo=1.0, hi=5.0, tg=3.4, sporty=False, outer_lo=1.0),
    "Formal":  dict(lo=3.0, hi=5.0, tg=4.5, sporty=False, outer_lo=2.5),
}

# ---------------------------------------------------------------- garments
SUBS = {}


def _add(name, role, label, warm, form, bulk, breath, rain=1, cover=2, sleeve=2,
         open_=False, sporty=False, moods=""):
    """warm: insulation (0 none .. 4 puffer). form: formality 0-5. bulk: layer thickness.
    breath: 0-1. rain: 0 bad, 1 ok, 2 great. cover: legs 0 short, 1 knee/midi, 2 full.
    sleeve: 0 none, 1 short, 2 long."""
    SUBS[name] = dict(name=name, role=role, label=label, warm=warm, form=form, bulk=bulk,
                      breath=breath, rain=rain, cover=cover, sleeve=sleeve, open=open_,
                      sporty=sporty, moods=set(moods.split()))


# tops
_add("t-shirt", "top", "a t-shirt", 0.5, 1.0, 0.8, 0.9, sleeve=1, moods="Minimal")
_add("tank top", "top", "a tank top", 0.3, 1.0, 0.5, 1.0, sleeve=0, moods="Playful")
_add("crop top", "top", "a crop top", 0.4, 1.2, 0.5, 0.9, sleeve=1, moods="Bold Playful")
_add("polo", "top", "a polo shirt", 0.8, 2.5, 0.9, 0.8, sleeve=1, moods="Minimal")
_add("shirt", "top", "a button-up shirt", 1.0, 3.5, 0.9, 0.7, moods="Minimal Elegant")
_add("blouse", "top", "a blouse", 0.8, 3.5, 0.8, 0.7, moods="Elegant")
_add("kurta", "top", "a kurta", 1.0, 3.0, 0.9, 0.8, moods="Elegant")
_add("sweater", "top", "a knit sweater", 2.5, 2.5, 1.5, 0.2, moods="Cosy")
_add("turtleneck", "top", "a turtleneck", 2.2, 3.0, 1.0, 0.3, moods="Minimal Elegant Cosy")
_add("sweatshirt", "top", "a sweatshirt", 2.0, 1.0, 1.8, 0.3, moods="Cosy")
_add("hoodie", "top", "a hoodie", 2.5, 1.0, 2.0, 0.3, moods="Cosy")
# bottoms
_add("jeans", "bottom", "jeans", 1.5, 2.0, 1.0, 0.4)
_add("trousers", "bottom", "tailored trousers", 1.2, 4.0, 1.0, 0.5, moods="Minimal Elegant")
_add("chinos", "bottom", "chinos", 1.2, 3.0, 1.0, 0.6, moods="Minimal")
_add("shorts", "bottom", "shorts", 0.3, 1.0, 1.0, 1.0, cover=0, moods="Playful")
_add("skirt", "bottom", "a skirt", 0.6, 3.0, 1.0, 0.8, cover=1, moods="Elegant Playful")
_add("leggings", "bottom", "leggings", 1.0, 1.0, 1.0, 0.4, moods="Cosy")
_add("joggers", "bottom", "sweatpants", 1.5, 0.5, 1.0, 0.4, sporty=True, moods="Cosy")
_add("cargo pants", "bottom", "cargo pants", 1.5, 1.5, 1.0, 0.5, moods="Playful Bold")
_add("palazzo", "bottom", "palazzo pants", 0.8, 3.0, 1.0, 0.8, moods="Elegant")
# dresses (warmth counted as top + bottom together)
_add("sundress", "dress", "a sundress", 1.0, 2.0, 1.0, 1.0, cover=1, sleeve=0, moods="Playful")
_add("dress", "dress", "a casual dress", 1.6, 2.5, 1.0, 0.8, cover=1, sleeve=1, moods="Playful")
_add("midi dress", "dress", "a midi dress", 1.8, 3.5, 1.0, 0.8, cover=1, sleeve=1, moods="Elegant")
_add("maxi dress", "dress", "a maxi dress", 2.0, 3.5, 1.0, 0.8, cover=2, sleeve=1, moods="Elegant")
_add("cocktail dress", "dress", "a cocktail dress", 1.6, 4.5, 1.0, 0.6, cover=1, sleeve=1, moods="Bold Elegant")
_add("gown", "dress", "an evening gown", 2.0, 5.0, 1.0, 0.4, cover=2, sleeve=1, moods="Elegant Bold")
_add("jumpsuit", "dress", "a jumpsuit", 2.2, 3.5, 1.0, 0.6, cover=2, sleeve=1, moods="Bold Elegant")
# outerwear
_add("denim jacket", "outer", "a denim jacket", 1.5, 1.5, 1.7, 0.4, rain=0, moods="Playful")
_add("leather jacket", "outer", "a leather jacket", 2.0, 3.0, 1.8, 0.2, rain=0, moods="Bold")
_add("bomber jacket", "outer", "a bomber jacket", 2.0, 1.5, 1.8, 0.3, rain=0, moods="Bold")
_add("blazer", "outer", "a blazer", 1.5, 4.5, 1.6, 0.4, rain=0, moods="Elegant Minimal")
_add("cardigan", "outer", "a cardigan", 1.5, 2.5, 1.3, 0.5, rain=0, moods="Cosy")
_add("coat", "outer", "a long coat", 3.5, 4.0, 2.5, 0.1, rain=1, moods="Elegant Minimal Cosy")
_add("trench coat", "outer", "a trench coat", 2.5, 4.0, 2.0, 0.4, rain=2, moods="Elegant Minimal")
_add("puffer jacket", "outer", "a puffer jacket", 4.0, 1.5, 3.0, 0.0, rain=1, moods="Cosy")
_add("raincoat", "outer", "a raincoat", 1.5, 1.5, 2.0, 0.3, rain=2)
_add("windbreaker", "outer", "a windbreaker", 1.0, 1.0, 1.8, 0.5, rain=1)
_add("jacket", "outer", "a jacket", 2.0, 2.5, 1.8, 0.3, rain=1)
# shoes
_add("sneakers", "shoes", "sneakers", 0.5, 1.5, 1.0, 0.6, moods="Minimal Playful")
_add("running shoes", "shoes", "running shoes", 0.5, 0.8, 1.0, 0.7, sporty=True)
_add("loafers", "shoes", "loafers", 0.6, 3.5, 1.0, 0.5, moods="Minimal Elegant")
_add("heels", "shoes", "high heels", 0.4, 4.5, 1.0, 0.5, rain=0, moods="Bold Elegant")
_add("flats", "shoes", "ballet flats", 0.4, 3.0, 1.0, 0.6, rain=0, moods="Elegant Minimal")
_add("boots", "shoes", "boots", 2.0, 3.0, 1.0, 0.2, rain=2, moods="Cosy Bold")
_add("sandals", "shoes", "sandals", 0.1, 1.5, 1.0, 1.0, rain=0, open_=True, moods="Playful")
_add("flip-flops", "shoes", "flip-flops", 0.0, 0.3, 1.0, 1.0, rain=0, open_=True)
_add("formal shoes", "shoes", "formal leather shoes", 0.6, 5.0, 1.0, 0.4, rain=1, moods="Elegant Minimal")

SUB_NAMES = list(SUBS)
DEFAULT_SUB = {"top": "t-shirt", "bottom": "jeans", "dress": "dress", "outer": "jacket", "shoes": "sneakers"}
ROLE_SUBS = {r: [n for n in SUB_NAMES if SUBS[n]["role"] == r] for r in DEFAULT_SUB}

# keyword -> garment, checked in this order (specific words first)
KW = [
    (r"rain ?coat|rain jacket|poncho", "raincoat"),
    (r"trench", "trench coat"),
    (r"puffer|down jacket|quilted|parka", "puffer jacket"),
    (r"wind ?breaker|track jacket", "windbreaker"),
    (r"bomber|varsity", "bomber jacket"),
    (r"leather jacket|biker", "leather jacket"),
    (r"denim jacket|jean jacket|jeans jacket", "denim jacket"),
    (r"blazer|suit jacket", "blazer"),
    (r"cardigan|shrug", "cardigan"),
    (r"overcoat|\bcoat\b", "coat"),
    (r"\bjacket\b", "jacket"),
    (r"jumpsuit|romper|playsuit|dungaree", "jumpsuit"),
    (r"gown|saree|sari|lehenga", "gown"),
    (r"cocktail|bodycon", "cocktail dress"),
    (r"maxi", "maxi dress"),
    (r"midi", "midi dress"),
    (r"sun ?dress", "sundress"),
    (r"\bdress\b|frock", "dress"),
    (r"legging|jegging", "leggings"),
    (r"jogger|sweat ?pants|track ?pants|pyjama|pajama", "joggers"),
    (r"cargo", "cargo pants"),
    (r"\bshorts?\b|bermuda", "shorts"),
    (r"skirt|skort", "skirt"),
    (r"palazzo|culotte|harem", "palazzo"),
    (r"chino", "chinos"),
    (r"trouser|slacks|formal pants?|dress pants?", "trousers"),
    (r"\bjeans?\b", "jeans"),
    (r"\bpants?\b", "trousers"),
    (r"\btank\b|camisole|\bcami\b|sleeveless", "tank top"),
    (r"\bcrop|bralette|bandeau", "crop top"),
    (r"turtle ?neck|polo neck", "turtleneck"),
    (r"hoodie|hooded", "hoodie"),
    (r"sweat ?shirt|pullover|fleece", "sweatshirt"),
    (r"sweater|jumper|knit", "sweater"),
    (r"\bpolo\b", "polo"),
    (r"blouse|peplum", "blouse"),
    (r"kurta|kurti|tunic", "kurta"),
    (r"t-?shirt|\btee\b|t shirt", "t-shirt"),
    (r"shirt", "shirt"),
    (r"\btop\b", "t-shirt"),
    (r"denim", "jeans"),
    (r"running|trainer|sports? shoe|gym shoe", "running shoes"),
    (r"sneaker|canvas shoe|kicks", "sneakers"),
    (r"loafer|moccasin|\bmules?\b", "loafers"),
    (r"heel|\bpumps?\b|stiletto|wedge|platform", "heels"),
    (r"ballet|\bflats?\b|ballerina", "flats"),
    (r"\bboots?\b", "boots"),
    (r"sandal", "sandals"),
    (r"flip|slipper|\bslides?\b|chappal|crocs", "flip-flops"),
    (r"oxford|derby|brogue|formal shoe|dress shoe", "formal shoes"),
]
KW = [(re.compile(p), s) for p, s in KW]
ACCESSORY = re.compile(r"\b(bags?|purse|belts?|hats?|caps?|scarf|scarves|sunglass\w*|watch|jewel\w*|necklace|"
                       r"earrings?|bracelets?|rings?|socks?|tights?|stockings?|pantyhose|gloves?|ties?|wallet|umbrella)\b")


def sub_from_name(name, role_hint=None):
    n = (name or "").lower()
    for rx, sub in KW:
        if rx.search(n):
            if role_hint and SUBS[sub]["role"] != role_hint:
                continue
            return sub
    return None


def is_accessory(name):
    return bool(ACCESSORY.search((name or "").lower()))


def role_from_category(cat):
    c = (cat or "").lower()
    if not c:
        return None
    if any(w in c for w in ("dress", "jumpsuit", "gown")):
        return "dress"
    if any(w in c for w in ("outer", "jacket", "coat", "blazer")):
        return "outer"
    if any(w in c for w in ("shoe", "foot", "sneaker", "boot", "sandal", "heel")):
        return "shoes"
    if any(w in c for w in ("bottom", "pant", "jean", "trouser", "skirt", "short")):
        return "bottom"
    if any(w in c for w in ("top", "shirt", "tee", "sweater", "hoodie", "blouse")):
        return "top"
    return None


# ---------------------------------------------------------------- colours
# name: (hex, neutral, family, moods the colour suits)
PALETTE = {
    "Black": ("#111111", True, "black", "Minimal Elegant"),
    "White": ("#F7F7F7", True, "white", "Minimal Elegant"),
    "Grey": ("#8E8E8E", True, "grey", "Minimal Cosy Elegant"),
    "Beige": ("#D8C6A5", True, "beige", "Minimal Cosy Elegant"),
    "Cream": ("#F2EAD3", True, "beige", "Minimal Cosy Elegant"),
    "Brown": ("#6B4A2F", True, "brown", "Cosy"),
    "Tan": ("#C19A6B", True, "brown", "Cosy Minimal"),
    "Khaki": ("#A89F6A", True, "olive", "Cosy Minimal"),
    "Olive": ("#6B7A3A", True, "olive", "Cosy"),
    "Navy": ("#1F2A44", True, "blue", "Minimal Elegant"),
    "Blue": ("#3B6FB6", False, "blue", "Bold"),
    "Light Blue": ("#A9CCE8", False, "blue", "Playful Minimal"),
    "Teal": ("#2A8C8C", False, "teal", "Bold"),
    "Green": ("#3C8D4F", False, "green", "Bold"),
    "Mint": ("#A8DDC4", False, "green", "Playful"),
    "Yellow": ("#F2C94C", False, "yellow", "Bold Playful"),
    "Orange": ("#E67E22", False, "orange", "Bold Playful"),
    "Red": ("#C62828", False, "red", "Bold"),
    "Maroon": ("#6D1F2F", False, "red", "Elegant Cosy"),
    "Pink": ("#E8A0BF", False, "pink", "Playful"),
    "Purple": ("#7E57C2", False, "purple", "Bold Elegant"),
    "Lavender": ("#C8B6E2", False, "purple", "Playful"),
    "Multi": ("#B0B0B0", False, "multi", "Bold Playful"),
}
_LOW = {n.lower(): n for n in PALETTE}
SYN = {
    "gray": "Grey", "charcoal": "Grey", "silver": "Grey", "off white": "Cream", "off-white": "Cream",
    "ivory": "Cream", "burgundy": "Maroon", "wine": "Maroon", "mustard": "Yellow", "gold": "Yellow",
    "turquoise": "Teal", "aqua": "Teal", "sky blue": "Light Blue", "baby blue": "Light Blue",
    "powder blue": "Light Blue", "royal blue": "Blue", "cobalt": "Blue", "denim": "Blue", "indigo": "Navy",
    "camel": "Tan", "nude": "Beige", "sand": "Beige", "taupe": "Beige", "coral": "Orange", "rust": "Orange",
    "peach": "Pink", "blush": "Pink", "rose": "Pink", "magenta": "Pink", "fuchsia": "Pink",
    "violet": "Purple", "lilac": "Lavender", "emerald": "Green", "forest green": "Green", "lime": "Green",
    "sage": "Olive", "army green": "Olive", "multicolor": "Multi", "multicolour": "Multi",
    "multi-color": "Multi", "printed": "Multi", "floral": "Multi", "pattern": "Multi",
    "patterned": "Multi", "striped": "Multi", "tie-dye": "Multi", "tie dye": "Multi",
}
_KEYS = sorted(list(_LOW) + list(SYN), key=len, reverse=True)


def _rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def colour_name(x):
    s = (x or "").strip().lower()
    if not s:
        return "Grey"
    if s in _LOW:
        return _LOW[s]
    if s in SYN:
        return SYN[s]
    if re.fullmatch(r"#?[0-9a-f]{6}", s):
        r, g, b = _rgb(s if s.startswith("#") else "#" + s)
        return min(PALETTE, key=lambda n: sum((a - c) ** 2 for a, c in zip((r, g, b), _rgb(PALETTE[n][0]))))
    for k in _KEYS:
        if re.search(r"\b" + re.escape(k) + r"\b", s):
            return _LOW.get(k) or SYN[k]
    return "Grey"


DENIM_SUBS = {"jeans", "denim jacket"}
DENIM_OK = {"Blue", "Light Blue", "Navy", "Grey", "Black", "White"}
CLASH = {frozenset(p) for p in [("red", "green"), ("red", "pink"), ("red", "orange"),
                                ("orange", "pink"), ("purple", "green"), ("yellow", "pink")]}


def make_piece(sub, color, pid=None, user_warmth=None):
    s = SUBS[sub]
    col = colour_name(color)
    hx, neutral, fam, cm = PALETTE[col]
    if sub in DENIM_SUBS and col in DENIM_OK:
        neutral, fam = True, "denim"
    warm = s["warm"]
    if user_warmth:
        warm *= 0.9 + 0.1 * (max(1, min(3, user_warmth)) - 1)
    r, g, b = _rgb(hx)
    light = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)[1]
    return dict(id=pid, sub=sub, role=s["role"], colour=col, neutral=neutral, family=fam,
                warm=warm, form=s["form"], bulk=s["bulk"], breath=s["breath"], rain=s["rain"],
                cover=s["cover"], sleeve=s["sleeve"], open=s["open"], sporty=s["sporty"],
                moods=s["moods"], cmoods=set(cm.split()), light=light, hexv=hx)


def pieces(o):
    return [o[k] for k in ("outer", "top", "dress", "bottom", "shoes") if o.get(k)]


# ---------------------------------------------------------------- weather
def target_warmth(t):
    """How much total insulation an outfit should have at this feels-like temperature."""
    return max(0.8, 2.6 + (22.0 - t) * 0.34)


def _ctx(c):
    d = dict(temp=22.0, rain=0.0, wind=0.0, swing=0.0, occasion="Casual", mood=None, pref=[], avoid=[],
             need_outer=True, relax=False)
    d.update({k: v for k, v in c.items() if v is not None})
    if d["occasion"] not in OCC:
        d["occasion"] = "Casual"
    return d


def piece_ok(p, c):
    """Rules that look at ONE piece."""
    c = _ctx(c)
    t, r, occ = c["temp"], c["rain"], OCC[c["occasion"]]
    role, f = p["role"], p["form"]
    if p["sporty"] and not occ["sporty"]:
        return False
    if role == "shoes":
        if f > occ["hi"] + 0.7 or f < occ["lo"] - 0.5:
            return False
        if r >= 60 and p["rain"] == 0:
            return False
        if p["open"] and t < 16:
            return False
        if p["warm"] >= 2 and t >= 20:
            return False
    elif role in ("bottom", "dress"):
        if f > occ["hi"] or f < occ["lo"]:
            return False
        if p["cover"] == 0 and (t < 19 or r >= 50):
            return False
        if p["cover"] == 1 and t < 8:
            return False
        if p["sleeve"] == 0 and role == "dress" and t < 17:
            return False
    elif role == "top":
        if f > occ["hi"]:
            return False
        if p["sleeve"] == 0 and t < 16:
            return False
        if p["warm"] >= 2 and t >= 27:
            return False
    elif role == "outer":
        if f < occ["outer_lo"]:
            return False
        if t >= 28:
            rainy_ok = r >= 50 and p["rain"] >= 1 and p["warm"] <= 1.5
            suit_ok = c["occasion"] in ("Work", "Formal") and p["sub"] == "blazer" and t < 34
            if not (rainy_ok or suit_ok):
                return False
        if p["warm"] > 2.0 and t >= 20:
            return False
        if p["warm"] >= 3.5 and t >= 16:
            return False
    return True


def _eff_top_form(top, outer):
    if outer and outer["form"] >= 3:
        return max(top["form"], 2.5)
    return top["form"]


def hard_ok(o, c):
    """Rules that look at the WHOLE outfit. Break one and the outfit is never shown."""
    c = _ctx(c)
    ps = pieces(o)
    if not ps or not all(piece_ok(p, c) for p in ps):
        return False
    t, occ = c["temp"], OCC[c["occasion"]]
    top, bottom, dress, outer, shoes = (o.get(k) for k in ("top", "bottom", "dress", "outer", "shoes"))
    if dress and (top or bottom):
        return False
    if not dress and not (top and bottom):
        return False
    if top and _eff_top_form(top, outer) < occ["lo"]:
        return False
    if bottom and bottom["cover"] == 0 and top and top["warm"] >= 2:      # no chunky knit with shorts
        return False
    if outer and top and top["bulk"] > outer["bulk"]:           # no thin jacket over a chunky hoodie
        return False
    for p in (top, dress):
        if p and p["sleeve"] == 0 and t < 19 and not outer:
            return False
    if c["need_outer"] and t <= 10 and not outer:
        return False
    forms = [x["form"] for x in (bottom, dress, shoes) if x]
    if top:
        forms.append(_eff_top_form(top, outer))
    if forms and max(forms) - min(forms) > 3.0:
        return False
    if len({p["family"] for p in ps if not p["neutral"]}) > 2:
        return False
    slack = 1.5 if c["relax"] else 0.0
    total = sum(p["warm"] for p in ps)
    tg = target_warmth(t)
    if total < tg - 2.2 - slack or total > tg + 3.5 + slack:
        return False
    return True


# ---------------------------------------------------------------- soft scores
def _clip(x, a=0.0, b=1.0):
    return max(a, min(b, x))


def harmony(ps):
    accents = [p for p in ps if not p["neutral"]]
    fams = {p["family"] for p in accents}
    if not fams:
        h = 0.8
    elif len(fams) == 1:
        h = 0.95
    elif len(fams) == 2:
        h = 0.7
        if frozenset(fams) in CLASH:
            h -= 0.35
        if "multi" in fams:
            h -= 0.3
    else:
        h = 0.2
    colours = {p["colour"] for p in ps}
    if "Black" in colours and colours & {"Navy", "Brown", "Tan"}:
        h -= 0.12
    return _clip(h)


def mood_fit(ps, mood):
    if not mood:
        return 0.5
    vals = []
    for p in ps:
        sub = 1.0 if mood in p["moods"] else (0.35 if not p["moods"] else 0.0)
        col = 1.0 if mood in p["cmoods"] else 0.0
        vals.append(0.6 * sub + 0.4 * col)
    return sum(vals) / len(vals)


def analyse(o, c):
    c = _ctx(c)
    ps = pieces(o)
    top, bottom, dress, outer, shoes = (o.get(k) for k in ("top", "bottom", "dress", "outer", "shoes"))
    t, r, occ = c["temp"], c["rain"], OCC[c["occasion"]]
    total = sum(p["warm"] for p in ps)
    tg = target_warmth(t)
    forms = [x["form"] for x in (bottom, dress, shoes) if x]
    if top:
        forms.append(_eff_top_form(top, outer))
    mean_form = sum(forms) / len(forms) if forms else 0.0
    spread = (max(forms) - min(forms)) if forms else 0.0
    diff = total - tg
    warm_fit = math.exp(-((diff / (2.2 if diff < 0 else 3.0)) ** 2))
    form_fit = math.exp(-(((mean_form - occ["tg"]) / 1.2) ** 2))
    harm = harmony(ps)
    mfit = mood_fit(ps, c["mood"])
    pref = c["pref"]
    hits = [p for p in ps if p["colour"] in pref]
    if not pref:
        pref_s = 0.5
    elif any(p["role"] != "shoes" for p in hits):
        pref_s = 1.0
    elif hits:
        pref_s = 0.5
    else:
        pref_s = 0.0
    if r < 30:
        rain_s = 0.7
    else:
        rs = (shoes["rain"] / 2.0) if shoes else 0.5
        ro = (outer["rain"] / 2.0) if outer else 0.2
        rain_s = 0.5 * rs + 0.5 * ro
    breath = sum(p["breath"] for p in ps) / len(ps)
    light = sum(p["light"] for p in ps) / len(ps)
    comfort = (0.7 * breath + 0.3 * light) if t >= 26 else 0.7
    if c["swing"] >= 10 and outer:
        comfort += 0.2
    comfort = _clip(comfort)
    spread_pen = _clip((spread - 1.5) / 1.5)
    soft = (0.28 * warm_fit + 0.20 * form_fit + 0.14 * harm + 0.12 * mfit + 0.12 * pref_s
            + 0.08 * rain_s + 0.06 * comfort - 0.10 * spread_pen)
    feats = [t, r, c["wind"], c["swing"]]
    feats += [1.0 if c["occasion"] == x else 0.0 for x in OCCASIONS]
    feats += [1.0 if c["mood"] == x else 0.0 for x in MOODS]
    feats += [total, tg, diff, mean_form, occ["tg"], abs(mean_form - occ["tg"]), spread,
              1.0 if outer else 0.0, 1.0 if dress else 0.0, 1.0 if shoes else 0.0,
              outer["warm"] if outer else 0.0,
              float(len({p["family"] for p in ps if not p["neutral"]})), harm, pref_s, mfit, comfort,
              rain_s, float(min(p["cover"] for p in ps)), float(min(p["sleeve"] for p in ps if p["role"] in ("top", "dress")) if (top or dress) else 2),
              float(sum(1 for p in ps if p["sporty"])), breath, 1.0 if (shoes and shoes["open"]) else 0.0,
              light, float(len(hits))]
    return feats, _clip(soft)


FEATURE_NAMES = (["temp", "rain", "wind", "swing"] + ["occ_" + x for x in OCCASIONS] + ["mood_" + x for x in MOODS]
                 + ["total_warmth", "target_warmth", "warmth_diff", "mean_form", "target_form", "form_diff",
                    "form_spread", "has_outer", "has_dress", "has_shoes", "outer_warm", "n_accents", "harmony",
                    "pref_score", "mood_fit", "comfort", "rain_protect", "min_cover", "min_sleeve",
                    "sporty_count", "mean_breath", "open_shoe", "mean_light", "pref_hits"])
N_FEATURES = len(FEATURE_NAMES)


def features(o, c):
    return analyse(o, c)[0]


def soft_score(o, c):
    return analyse(o, c)[1]


def evaluate(o, c):
    """(feature vector, soft score) computed together - faster than calling both."""
    return analyse(o, c)


def baseline_score(o, c):
    """The old 'warmth only' idea. Used as the baseline to beat in the report."""
    c = _ctx(c)
    total = sum(p["warm"] for p in pieces(o))
    return _clip(1.0 - abs(total - target_warmth(c["temp"])) / 6.0)


def piece_score(p, c):
    """Quick usefulness score for ONE piece, used to choose which pieces to combine."""
    c = _ctx(c)
    occ = OCC[c["occasion"]]
    s = -abs(p["form"] - occ["tg"]) * 0.35
    if p["colour"] in c["pref"]:
        s += 1.0
    if c["mood"]:
        s += 0.6 * ((1.0 if c["mood"] in p["moods"] else 0.0) * 0.6 + (1.0 if c["mood"] in p["cmoods"] else 0.0) * 0.4)
    if c["rain"] >= 50:
        if p["role"] == "outer":
            s += 0.4 * p["rain"]
        if p["role"] == "shoes":
            s += 0.3 * p["rain"]
    if p["role"] in ("top", "bottom", "dress"):
        s += -0.15 * abs(p["warm"] - max(0.3, target_warmth(c["temp"]) * 0.3))
    return s

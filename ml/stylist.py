"""
stylist.py - Vestique outfit-stylist server (port 8001).

Pipeline for every request:
  1. Work out what each clothing item really is (name keywords -> FashionCLIP zero-shot -> default).
  2. Build the "situation": feels-like temperature, rain, wind, occasion, mood, colours, search text.
  3. Combine pieces into outfits and throw away every outfit that breaks a hard rule (knowledge.py).
  4. Score what is left with the trained model + the knowledge-based score + CLIP search match.
  5. Return the 3 best, different outfits with a plain-English reason.
"""
import csv
import os
import random
import re

import joblib
import numpy as np
import uvicorn
from fastapi import FastAPI
from pydantic import BaseModel
from typing import List, Optional

import fclip
import knowledge as K

HERE = os.path.dirname(os.path.abspath(__file__))

MODEL = None
mp = os.path.join(HERE, "model.joblib")
if os.path.exists(mp):
    blob = joblib.load(mp)
    if blob.get("n_features") == K.N_FEATURES:
        MODEL = blob["model"]
        print("Trained model loaded.")
    else:
        print("WARNING: model.joblib is from an older knowledge.py. Run: python train.py")
else:
    print("WARNING: model.joblib not found. Run: python train.py  (using knowledge score only)")

print("Preparing FashionCLIP text prompts (first run downloads the model)...")
ZS = {}
for _role, _names in list(K.ROLE_SUBS.items()) + [("any", K.SUB_NAMES)]:
    ZS[_role] = (_names, fclip.text_emb([f"a photo of {K.SUBS[n]['label']}" for n in _names]))
print("Ready.")

app = FastAPI(title="Vestique stylist")


class ItemIn(BaseModel):
    id: str
    name: Optional[str] = ""
    category: Optional[str] = ""
    ai_category: Optional[str] = ""
    color: Optional[str] = ""
    warmth: Optional[float] = 2
    embedding: Optional[List[float]] = None


class WeatherIn(BaseModel):
    temp: float = 22
    feels: Optional[float] = None
    rain: float = 0
    wind: float = 0
    hi: Optional[float] = None
    lo: Optional[float] = None


class StyleReq(BaseModel):
    items: List[ItemIn]
    weather: WeatherIn = WeatherIn()
    occasion: Optional[str] = None
    mood: Optional[str] = None
    colors: List[str] = []
    query: str = ""
    seed: int = 0


class FeedbackReq(BaseModel):
    features: List[float]
    liked: bool


COLORS = {n.lower(): n for n in K.PALETTE}
OCC_WORDS = [
    ("Formal", ["formal", "wedding", "ceremony", "graduation", "black tie", "reception"]),
    ("Work", ["work", "office", "meeting", "interview", "presentation", "corporate", "professional"]),
    ("Date", ["date", "dinner", "romantic", "anniversary"]),
    ("Party", ["party", "club", "night out", "birthday", "concert", "clubbing", "evening out"]),
    ("College", ["college", "class", "campus", "university", "lecture"]),
    ("Casual", ["casual", "lunch", "brunch", "coffee", "errands", "walk", "shopping", "movie", "hangout", "everyday"]),
]
MOOD_WORDS = {
    "Cosy": ["cosy", "cozy", "comfy", "comfortable", "chill", "lazy", "snug", "warm"],
    "Bold": ["bold", "statement", "loud", "edgy", "standout"],
    "Minimal": ["minimal", "simple", "clean", "neutral", "understated"],
    "Elegant": ["elegant", "classy", "chic", "smart", "sophisticated", "polished", "effortlessly chic"],
    "Playful": ["playful", "fun", "cute", "girly", "colourful", "colorful"],
}
RAIN_W = ["rain", "rainy", "monsoon", "drizzle", "wet", "storm"]
HOT_W = ["hot", "heat", "sunny", "humid", "scorching"]
COLD_W = ["cold", "freezing", "chilly", "snow", "snowy"]


def has(text, words):
    return any(re.search(r"\b" + re.escape(w) + r"\b", text) for w in words)


def parse_query(q):
    ql = (q or "").lower()
    out = {"occasion": None, "mood": None, "rain": None, "temp": None, "pref": [], "avoid": [], "clean": ""}
    for occ, words in OCC_WORDS:
        if has(ql, words):
            out["occasion"] = occ
            break
    for mood, words in MOOD_WORDS.items():
        if has(ql, words):
            out["mood"] = mood
            break
    if has(ql, RAIN_W):
        out["rain"] = 80.0
    if has(ql, HOT_W):
        out["temp"] = 33.0
    if has(ql, COLD_W):
        out["temp"] = 8.0
    for m in re.finditer(r"\b(?:no|not|without|avoid|except|skip)\s+(?:any\s+)?([a-z]+)", ql):
        w = m.group(1)
        if w not in COLORS:
            w = w.rstrip("s")
        if w in COLORS:
            out["avoid"].append(COLORS[w])
    clean = re.sub(r"\b(?:no|not|without|avoid|except|skip)\s+(?:any\s+)?[a-z]+", " ", ql)
    for w in re.findall(r"[a-z]+", clean):
        if w in COLORS and COLORS[w] not in out["avoid"] and COLORS[w] not in out["pref"]:
            out["pref"].append(COLORS[w])
    out["clean"] = re.sub(r"\s+", " ", clean).strip()
    return out


def to_piece(it):
    name = it.name or ""
    role = K.role_from_category(it.category) or K.role_from_category(it.ai_category)
    sub = K.sub_from_name(name, role)
    if sub is None and role is None and K.is_accessory(name):
        return None
    if sub is None and it.embedding:
        names, M = ZS.get(role or "any", ZS["any"])
        e = np.array(it.embedding, dtype="float32")
        if e.shape[0] == M.shape[1]:
            e = e / (np.linalg.norm(e) + 1e-9)
            logits = 100.0 * (M @ e)
            pr = np.exp(logits - logits.max())
            pr /= pr.sum()
            j = int(np.argmax(pr))
            if pr[j] >= 0.4:
                sub = names[j]
    if sub is None and role:
        sub = K.DEFAULT_SUB[role]
    if sub is None:
        return None
    return K.make_piece(sub, it.color, it.id, it.warmth)


def feels_temp(w):
    base = w.feels if w.feels is not None else w.temp
    if w.hi is not None and w.lo is not None:
        return 0.6 * base + 0.4 * (w.hi + w.lo) / 2.0
    return base


def why(o, c):
    t = c["temp"]
    parts = []
    if t >= 30:
        parts.append(f"Light and airy for about {t:.0f}\u00b0C")
    elif t >= 24:
        parts.append(f"Breathable for a warm {t:.0f}\u00b0C")
    elif t >= 16:
        parts.append(f"Comfortable mid-weight layers for {t:.0f}\u00b0C")
    elif t >= 8:
        parts.append(f"Properly layered for a cool {t:.0f}\u00b0C")
    else:
        parts.append(f"Warm layers for the cold ({t:.0f}\u00b0C)")
    sh, ou = o.get("shoes"), o.get("outer")
    if c["rain"] >= 50:
        bits = []
        if sh and sh["rain"] >= 1:
            bits.append("shoes that cope with wet ground")
        if ou and ou["rain"] >= 1:
            bits.append("a layer that handles the rain")
        if bits:
            parts.append(" and ".join(bits))
    elif c["swing"] >= 10 and ou:
        parts.append("a layer for the cooler parts of the day")
    accents = []
    for p in K.pieces(o):
        if not p["neutral"] and p["colour"] not in accents:
            accents.append(p["colour"])
    if c["pref"]:
        got = [p["colour"] for p in K.pieces(o) if p["colour"] in c["pref"]]
        if got:
            parts.append(f"features your {got[0].lower()}")
    if not accents:
        parts.append("a clean neutral palette")
    elif len(accents) == 1:
        parts.append("a bold print" if accents[0] == "Multi" else f"one pop of {accents[0].lower()}")
    else:
        parts.append("a coordinated " + " and ".join(x.lower() for x in accents[:2]) + " mix")
    if c["mood"]:
        parts.append(f"{c['mood'].lower()} mood")
    parts.append(f"suits a {c['occasion'].lower()} plan")
    s = ", ".join(parts) + "."
    return s[0].upper() + s[1:]


def run_style(req):
    """req is a plain dict (so it can be tested without a web server)."""
    w = req["weather"]
    q = parse_query(req.get("query", ""))
    ev = {"temp": w["temp"], "feels": w.get("feels"), "hi": w.get("hi"), "lo": w.get("lo")}
    temp = feels_temp(WeatherIn(**ev))
    swing = (w["hi"] - w["lo"]) if (w.get("hi") is not None and w.get("lo") is not None) else 0.0
    if q["temp"] is not None:
        temp = q["temp"]
    rain = q["rain"] if q["rain"] is not None else w.get("rain", 0)
    avoid = q["avoid"]
    pref = list(dict.fromkeys([K.colour_name(x) for x in req.get("colors", [])] + q["pref"]))
    pref = [x for x in pref if x not in avoid]

    items = [ItemIn(**i) for i in req["items"]]
    P = []
    for it in items:
        p = to_piece(it)
        if p and p["colour"] not in avoid:
            P.append(p)
    if not P:
        return {"outfits": [], "message": "I could not find wearable clothes in this selection."}

    sims = {}
    if q["clean"] and len(q["clean"]) > 3:
        try:
            te = fclip.text_emb([q["clean"]])[0]
            raw = {}
            for it in items:
                if it.embedding and len(it.embedding) == te.shape[0]:
                    e = np.array(it.embedding, dtype="float32")
                    raw[it.id] = float(te @ (e / (np.linalg.norm(e) + 1e-9)))
            if len(raw) > 2:
                vals = np.array(list(raw.values()))
                mu, sd = vals.mean(), vals.std() + 1e-6
                sims = {k: (v - mu) / sd for k, v in raw.items()}
        except Exception as e:
            print("text similarity skipped:", e)

    seed = int(req.get("seed", 0))
    ctx = {"temp": temp, "rain": rain, "wind": w.get("wind", 0) or 0, "swing": swing,
           "occasion": q["occasion"] or req.get("occasion") or "Casual",
           "mood": q["mood"] or req.get("mood"), "pref": pref, "avoid": avoid,
           "need_outer": any(p["role"] == "outer" for p in P), "relax": False}
    rnd = random.Random(seed)
    CAP = 9

    def build(relax):
        ctx["relax"] = relax

        def pool(role):
            ps = [p for p in P if p["role"] == role and K.piece_ok(p, ctx)]
            keyed = [(K.piece_score(p, ctx) + sims.get(p["id"], 0.0) * 0.15 +
                      (rnd.uniform(0, 0.5) if seed else 0.0), i, p) for i, p in enumerate(ps)]
            keyed.sort(key=lambda x: -x[0])
            return [p for _, _, p in keyed[:CAP]]

        tops, bottoms, dresses, outers, shoes = (pool(r) for r in ("top", "bottom", "dress", "outer", "shoes"))
        cands = []
        for sh in (shoes or [None]):
            for ou in [None] + outers:
                for d in dresses:
                    cands.append({"dress": d, "outer": ou, "shoes": sh})
                for t in tops:
                    for b in bottoms:
                        cands.append({"top": t, "bottom": b, "outer": ou, "shoes": sh})
        cands = [{k: v for k, v in o.items() if v} for o in cands]
        return [o for o in cands if K.hard_ok(o, ctx)]

    valid = build(False)
    relaxed = False
    if not valid:
        valid = build(True)
        relaxed = True
    if not valid:
        return {"outfits": [], "message": explain_empty(P, ctx)}

    X, soft = [], []
    for o in valid:
        f, s = K.evaluate(o, ctx)
        X.append(f)
        soft.append(s)
    X, soft = np.array(X), np.array(soft)
    prob = MODEL.predict_proba(X)[:, 1] if MODEL is not None else soft
    bonus = np.array([0.06 * np.mean([sims.get(p["id"], 0.0) for p in K.pieces(o)]) for o in valid])
    noise = np.random.default_rng(seed).normal(0, 0.02 if seed else 0.0, len(valid))
    final = 0.5 * prob + 0.5 * soft + bonus + noise

    chosen, out = [], []
    for i in np.argsort(-final):
        o = valid[i]
        ids = {p["id"] for p in K.pieces(o)}
        if any(len(ids & s) >= 2 for s in chosen):
            continue
        chosen.append(ids)
        out.append({
            "item_ids": [o[k]["id"] for k in ("outer", "top", "dress", "bottom", "shoes") if o.get(k)],
            "pieces": [{"id": o[k]["id"], "sub": o[k]["sub"], "colour": o[k]["colour"], "role": k}
                       for k in ("outer", "top", "dress", "bottom", "shoes") if o.get(k)],
            "score": float(prob[i]),
            "match": int(round(100 * float(np.clip(0.5 * prob[i] + 0.5 * soft[i], 0, 1)))),
            "why": why(o, ctx),
            "features": [float(v) for v in X[i]],
        })
        if len(out) == 3:
            break
    msg = "Closest wearable match for this weather." if relaxed else ""
    return {"outfits": out, "message": msg, "model_used": MODEL is not None,
            "context": {"temp": round(temp, 1), "rain": rain, "occasion": ctx["occasion"],
                        "mood": ctx["mood"], "avoid": avoid, "prefer": pref}}


def explain_empty(P, ctx):
    roles = {p["role"] for p in P}
    bits = []
    if "shoes" not in roles:
        bits.append("no shoes found")
    if "dress" not in roles and not ({"top", "bottom"} <= roles):
        bits.append("need a top and a bottom (or a dress)")
    if ctx["rain"] >= 60:
        bits.append("rain is likely, so heels, flats and open shoes are skipped")
    if ctx["temp"] <= 10 and ctx["need_outer"]:
        bits.append("it is cold, so a warm jacket or coat is required")
    if ctx["occasion"] in ("Work", "Formal"):
        bits.append(f"{ctx['occasion'].lower()} needs smart pieces (no hoodies, shorts or sports wear)")
    why_txt = "; ".join(bits) if bits else "the pieces do not combine sensibly for this weather and occasion"
    return f"No sensible outfit here: {why_txt}. Try another collection, occasion, or add more clothes."


@app.get("/health")
def health():
    return {"ok": True, "model_loaded": MODEL is not None, "features": K.N_FEATURES}


@app.post("/style")
def style(req: StyleReq):
    d = req.model_dump() if hasattr(req, "model_dump") else req.dict()
    return run_style(d)


@app.post("/feedback")
def feedback(fb: FeedbackReq):
    with open(os.path.join(HERE, "feedback.csv"), "a", newline="") as f:
        csv.writer(f).writerow(fb.features + [1 if fb.liked else 0])
    return {"saved": True}


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8001)

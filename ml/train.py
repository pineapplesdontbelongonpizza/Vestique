"""
train.py - trains the outfit-scoring model and compares it with a baseline.

Honest note for the report:
  * The model is trained on SIMULATED situations (random weather / occasion / mood / outfits) that are
    labelled by the fashion rules in knowledge.py plus random noise. That teaches it the rules.
  * Every thumbs up/down you tap in the app is saved to feedback.csv. Those REAL rows are added here with
    a 5x weight, so the model gradually learns real taste. Run this script again after collecting ratings.
"""
import csv
import json
import os
import random

import joblib
import matplotlib
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.metrics import roc_auc_score, roc_curve

matplotlib.use("Agg")
import matplotlib.pyplot as plt

import knowledge as K

HERE = os.path.dirname(os.path.abspath(__file__))
COLS = [c for c in K.PALETTE for _ in range(3 if K.PALETTE[c][1] else 1)]   # neutrals are more common

W = {r: [] for r in K.DEFAULT_SUB}
for sub in K.SUB_NAMES:
    for col in K.PALETTE:
        W[K.SUBS[sub]["role"]].append(K.make_piece(sub, col))


def rand_ctx(rng):
    return {
        "temp": rng.uniform(0, 42),
        "rain": 0.0 if rng.random() < 0.55 else rng.uniform(30, 100),
        "wind": rng.uniform(0, 35),
        "swing": rng.uniform(2, 16),
        "occasion": rng.choice(K.OCCASIONS),
        "mood": rng.choice(K.MOODS + [None]),
        "pref": [rng.choice(COLS)] if rng.random() < 0.3 else [],
        "avoid": [],
        "need_outer": True,
        "relax": False,
    }


def rand_outfit(rng):
    o = {}
    if rng.random() < 0.25:
        o["dress"] = rng.choice(W["dress"])
    else:
        o["top"] = rng.choice(W["top"])
        o["bottom"] = rng.choice(W["bottom"])
    if rng.random() < 0.5:
        o["outer"] = rng.choice(W["outer"])
    if rng.random() < 0.95:
        o["shoes"] = rng.choice(W["shoes"])
    return o


def sensible_outfit(rng, c, tries=60):
    """Half of the training outfits are searched for until they are legal, so both classes exist."""
    o = rand_outfit(rng)
    for _ in range(tries):
        if K.hard_ok(o, c):
            return o
        o = rand_outfit(rng)
    return o


def make_data(n, seed):
    rng = random.Random(seed)
    nrng = np.random.default_rng(seed)
    X, valid, soft, base = [], [], [], []
    for i in range(n):
        c = rand_ctx(rng)
        o = sensible_outfit(rng, c) if i % 2 == 0 else rand_outfit(rng)
        f, s = K.evaluate(o, c)
        valid.append(K.hard_ok(o, c))
        soft.append(s + nrng.normal(0, 0.05))
        base.append(K.baseline_score(o, c))
        X.append(f)
    return np.array(X), np.array(valid), np.array(soft), np.array(base)


print("Generating training data (about a minute)...")
Xtr, vtr, str_, btr = make_data(20000, 1)
thr = float(np.percentile(str_[vtr], 40))
ytr = (vtr & (str_ >= thr)).astype(int)
Xte, vte, ste, bte = make_data(5000, 2)
yte = (vte & (ste >= thr)).astype(int)
print(f"train rows: {len(ytr)}  positive rate: {ytr.mean():.2f}")

best_t = max(np.linspace(0, 1, 101), key=lambda t: ((btr >= t) == ytr).mean())
weights = np.ones(len(ytr))
fb_path = os.path.join(HERE, "feedback.csv")
n_fb = 0
if os.path.exists(fb_path):
    rows = [r for r in csv.reader(open(fb_path)) if r]
    good = [r for r in rows if len(r) == Xtr.shape[1] + 1]
    if good:
        Xfb = np.array([[float(v) for v in r[:-1]] for r in good])
        yfb = np.array([int(float(r[-1])) for r in good])
        Xtr = np.vstack([Xtr, Xfb])
        ytr = np.concatenate([ytr, yfb])
        weights = np.concatenate([weights, np.full(len(yfb), 5.0)])
        n_fb = len(yfb)
print(f"real feedback rows used: {n_fb}")

clf = HistGradientBoostingClassifier(max_iter=200, learning_rate=0.1, random_state=0)
clf.fit(Xtr, ytr, sample_weight=weights)

p_te = clf.predict_proba(Xte)[:, 1]
acc_model = float(((p_te >= 0.5) == yte).mean())
auc_model = float(roc_auc_score(yte, p_te))
acc_base = float(((bte >= best_t) == yte).mean())
auc_base = float(roc_auc_score(yte, bte))

# precision@3: for 300 situations, rank 40 random outfits and check how many of the top 3 are good
rng = random.Random(3)
nrng = np.random.default_rng(3)
NAMES = ["Baseline (warmth only)", "Trained model", "Hard rules + model"]
p3 = {k: [] for k in NAMES}
for _ in range(300):
    c = rand_ctx(rng)
    outs = [sensible_outfit(rng, c) if j % 2 == 0 else rand_outfit(rng) for j in range(40)]
    ev = [K.evaluate(o, c) for o in outs]
    X = np.array([e[0] for e in ev])
    v = np.array([K.hard_ok(o, c) for o in outs])
    s = np.array([e[1] for e in ev]) + nrng.normal(0, 0.05, 40)
    y = (v & (s >= thr)).astype(int)
    b = np.array([K.baseline_score(o, c) for o in outs])
    pm = clf.predict_proba(X)[:, 1]
    pf = np.where(v, pm, -1)
    for name, sc in zip(NAMES, (b, pm, pf)):
        p3[name].append(y[np.argsort(-sc)[:3]].mean())
p3 = {k: float(np.mean(v)) for k, v in p3.items()}

print("\n===== RESULTS (held-out simulated test set) =====")
print(f"Baseline : accuracy {acc_base:.3f}  AUC {auc_base:.3f}")
print(f"Model    : accuracy {acc_model:.3f}  AUC {auc_model:.3f}")
for k, v in p3.items():
    print(f"precision@3  {k}: {v:.3f}")

joblib.dump({"model": clf, "n_features": Xtr.shape[1]}, os.path.join(HERE, "model.joblib"))
json.dump({"baseline": {"acc": acc_base, "auc": auc_base}, "model": {"acc": acc_model, "auc": auc_model},
           "precision_at_3": p3, "feedback_rows": n_fb, "note": "synthetic labels from knowledge.py + real feedback"},
          open(os.path.join(HERE, "metrics.json"), "w"), indent=2)

fig, ax = plt.subplots(1, 2, figsize=(11, 4))
fb_, tb_, _ = roc_curve(yte, bte)
fm_, tm_, _ = roc_curve(yte, p_te)
ax[0].plot(fb_, tb_, label=f"Baseline (AUC {auc_base:.2f})")
ax[0].plot(fm_, tm_, label=f"Trained model (AUC {auc_model:.2f})")
ax[0].plot([0, 1], [0, 1], "k--", lw=0.8)
ax[0].set_xlabel("False positive rate"); ax[0].set_ylabel("True positive rate"); ax[0].set_title("ROC curve"); ax[0].legend()
ax[1].bar(list(p3.keys()), list(p3.values()), color=["#bbb", "#e07b79", "#171717"])
ax[1].set_ylim(0, 1); ax[1].set_title("Precision@3"); ax[1].tick_params(axis="x", labelrotation=15)
plt.tight_layout()
plt.savefig(os.path.join(HERE, "results.png"), dpi=150)
print("\nSaved model.joblib, metrics.json, results.png")

print("\n===== SANITY CHECKS (knowledge rules) =====")
P = K.make_piece
tee, jeans, hood = P("t-shirt", "White"), P("jeans", "Blue"), P("hoodie", "Grey")
card, blazer, coat = P("cardigan", "Beige"), P("blazer", "Black"), P("coat", "Black")
heels, boots, sneak = P("heels", "Black"), P("boots", "Brown"), P("sneakers", "White")
shorts, sandal, trou = P("shorts", "Beige"), P("sandals", "Tan"), P("trousers", "Black")
wet = {"temp": 16, "rain": 80, "occasion": "Casual"}
mild = {"temp": 20, "rain": 0, "occasion": "Casual"}
hot = {"temp": 34, "rain": 0, "occasion": "Casual"}
cold = {"temp": 3, "rain": 0, "occasion": "Casual"}
work = {"temp": 22, "rain": 0, "occasion": "Work"}
checks = [
    ("heels in the rain", K.hard_ok({"top": tee, "bottom": jeans, "shoes": heels}, wet), False),
    ("boots in the rain", K.hard_ok({"top": tee, "bottom": jeans, "shoes": boots}, wet), True),
    ("cardigan over hoodie", K.hard_ok({"top": hood, "bottom": jeans, "outer": card}, mild), False),
    ("cardigan over t-shirt", K.hard_ok({"top": tee, "bottom": jeans, "outer": card}, mild), True),
    ("shorts + sandals at 34C", K.hard_ok({"top": tee, "bottom": shorts, "shoes": sandal}, hot), True),
    ("hoodie + jeans + boots at 34C", K.hard_ok({"top": hood, "bottom": jeans, "shoes": boots}, hot), False),
    ("shorts at 3C", K.hard_ok({"top": tee, "bottom": shorts, "shoes": sneak}, cold), False),
    ("no coat at 3C", K.hard_ok({"top": hood, "bottom": jeans, "shoes": sneak}, cold), False),
    ("hoodie + coat at 3C", K.hard_ok({"top": hood, "bottom": jeans, "outer": coat, "shoes": boots}, cold), True),
    ("hoodie to the office", K.hard_ok({"top": hood, "bottom": trou, "shoes": sneak}, work), False),
    ("tee + blazer + trousers at work", K.hard_ok({"top": tee, "bottom": trou, "outer": blazer, "shoes": P("loafers", "Brown")}, work), True),
]
for name, got, want in checks:
    print(f"{'OK  ' if got == want else 'FAIL'} {name:34s} -> {got} (expected {want})")

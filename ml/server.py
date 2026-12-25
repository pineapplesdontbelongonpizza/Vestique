import base64
import io

import torch
from fastapi import FastAPI, File, UploadFile
from fastapi.responses import JSONResponse, Response
from PIL import Image
from rembg import new_session, remove
from transformers import CLIPModel, CLIPProcessor

app = FastAPI()
bg_session = new_session()

device = "cuda" if torch.cuda.is_available() else "cpu"
clip = CLIPModel.from_pretrained("patrickjohncyh/fashion-clip").to(device).eval()
proc = CLIPProcessor.from_pretrained("patrickjohncyh/fashion-clip")
print("FashionCLIP running on:", device)

CATEGORY_LABELS = {
    "Tops": ["a t-shirt", "a shirt", "a blouse", "a sleeveless top", "a crop top",
             "a hoodie", "a sweater", "a kurta"],
    "Bottoms": ["jeans", "trousers", "a skirt", "shorts", "leggings"],
    "Dresses": ["a dress", "a long dress", "a jumpsuit"],
    "Outerwear": ["a jacket", "a coat", "a blazer", "a cardigan"],
    "Shoes": ["sneakers", "formal shoes", "boots", "sandals", "heels"],
    "Accessories": ["a handbag", "a watch", "a scarf", "a belt", "a hat", "sunglasses"],
}
CAT_TEXTS, CAT_OF = [], []
for cat, labels in CATEGORY_LABELS.items():
    for label in labels:
        CAT_TEXTS.append(f"a photo of {label}")
        CAT_OF.append(cat)

FORMALITY_TEXTS = ["a photo of casual clothing", "a photo of smart casual clothing", "a photo of formal clothing"]
WARMTH_TEXTS = ["a photo of light summer clothing", "a photo of medium weight clothing", "a photo of warm winter clothing"]
COLOR_NAMES = ["Black", "White", "Grey", "Beige", "Navy", "Brown", "Red", "Pink", "Yellow", "Green", "Blue", "Purple"]
COLOR_TEXTS = [f"a photo of {'navy blue' if c == 'Navy' else c.lower()} clothing" for c in COLOR_NAMES]

ALL_TEXTS = CAT_TEXTS + FORMALITY_TEXTS + WARMTH_TEXTS + COLOR_TEXTS
A = len(CAT_TEXTS)
B = A + len(FORMALITY_TEXTS)
C = B + len(WARMTH_TEXTS)
D = C + len(COLOR_TEXTS)


@torch.no_grad()
def analyze(img: Image.Image) -> dict:
    inputs = proc(text=ALL_TEXTS, images=img.convert("RGB"), return_tensors="pt", padding=True).to(device)
    out = clip(**inputs)
    logits = out.logits_per_image[0]

    cat_p = logits[:A].softmax(dim=0).tolist()
    totals: dict = {}
    for p, cat in zip(cat_p, CAT_OF):
        totals[cat] = totals.get(cat, 0) + p
    category = max(totals, key=totals.get)

    f_p = logits[A:B].softmax(dim=0).tolist()
    w_p = logits[B:C].softmax(dim=0).tolist()
    c_p = logits[C:D].softmax(dim=0).tolist()

    top = sorted(zip(CAT_TEXTS, cat_p), key=lambda x: -x[1])[:3]
    return {
        "category": category,
        "category_conf": round(totals[category], 3),
        "formality": f_p.index(max(f_p)) + 1,
        "warmth": w_p.index(max(w_p)) + 1,
        "color": COLOR_NAMES[c_p.index(max(c_p))],
        "top_labels": [[t.replace("a photo of ", ""), round(p, 3)] for t, p in top],
        "embedding": [round(x, 4) for x in out.image_embeds[0].tolist()],
    }


def cutout(img: Image.Image) -> Image.Image:
    img = img.convert("RGBA")
    img.thumbnail((800, 800))
    return remove(img, session=bg_session)


def on_white(cut: Image.Image) -> Image.Image:
    white = Image.new("RGB", cut.size, (255, 255, 255))
    white.paste(cut, mask=cut.split()[3])
    return white


@app.post("/remove-background")
async def remove_bg(file: UploadFile = File(...)):
    out = cutout(Image.open(io.BytesIO(await file.read())))
    buf = io.BytesIO()
    out.save(buf, "PNG")
    return Response(buf.getvalue(), media_type="image/png")


@app.post("/remove-background-b64")
async def remove_bg_b64(file: UploadFile = File(...)):
    clean = on_white(cutout(Image.open(io.BytesIO(await file.read()))))
    buf = io.BytesIO()
    clean.save(buf, "JPEG", quality=85)
    return JSONResponse({"image_base64": base64.b64encode(buf.getvalue()).decode()})


@app.post("/analyze")
async def analyze_endpoint(file: UploadFile = File(...)):
    return JSONResponse(analyze(Image.open(io.BytesIO(await file.read()))))


@app.post("/process")
async def process(file: UploadFile = File(...)):
    clean = on_white(cutout(Image.open(io.BytesIO(await file.read()))))
    analysis = analyze(clean)
    buf = io.BytesIO()
    clean.save(buf, "JPEG", quality=85)
    return JSONResponse({"image_base64": base64.b64encode(buf.getvalue()).decode(), "analysis": analysis})


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
from PIL import Image
import torch
from transformers import CLIPModel, CLIPProcessor

model = CLIPModel.from_pretrained("patrickjohncyh/fashion-clip")
processor = CLIPProcessor.from_pretrained("patrickjohncyh/fashion-clip")

img = Image.open(r"C:\Users\ishit\Downloads\top.webp").convert("RGB")
labels = ["a t-shirt", "a shirt", "jeans", "trousers", "a dress",
          "a jacket", "a sweater", "sneakers", "formal shoes", "a bag"]

inputs = processor(text=labels, images=img, return_tensors="pt", padding=True)
with torch.no_grad():
    out = model(**inputs)

probs = out.logits_per_image.softmax(dim=1)[0]
for label, p in sorted(zip(labels, probs.tolist()), key=lambda x: -x[1])[:3]:
    print(f"{label}: {p:.2f}")
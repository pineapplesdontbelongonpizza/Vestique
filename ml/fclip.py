import numpy as np
import torch
from transformers import CLIPModel, CLIPProcessor

_NAME = "patrickjohncyh/fashion-clip"
_model = None
_proc = None


def _load():
    global _model, _proc
    if _model is None:
        _proc = CLIPProcessor.from_pretrained(_NAME)
        _model = CLIPModel.from_pretrained(_NAME).eval()


def text_emb(texts):
    _load()
    with torch.no_grad():
        inp = _proc(text=texts, return_tensors="pt", padding=True)
        out = _model.get_text_features(**inp)
    if not torch.is_tensor(out):
        out = out.pooler_output if getattr(out, "pooler_output", None) is not None else out[0]
    arr = out.cpu().numpy().astype("float32")
    arr /= np.linalg.norm(arr, axis=1, keepdims=True) + 1e-9
    return arr

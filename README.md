# Vestique

An AI wardrobe and outfit-planner mobile app. Photograph your clothes, and Vestique suggests wearable outfits from **your own wardrobe** based on the weather, occasion, mood and your favourite colours.


## Features

- Sign up, login, forgot password and persistent sessions
- Wardrobe: upload clothes, with automatic background removal and AI tagging (category, colour, formality, warmth)
- Home: live weather for your location and a daily pick
- **Style Me**: choose a location, occasion, mood and colours (or type a plan such as "rainy lunch, no black") and get 3 explained outfits
- Start from your whole wardrobe or only from chosen collections
- Thumbs up/down feedback that the model learns from the next time it is trained

## How the AI works

1. **Tagging:** [rembg](https://github.com/danielgatis/rembg) removes the background and [FashionCLIP](https://huggingface.co/patrickjohncyh/fashion-clip) produces an image embedding and tags for each item.
2. **Knowledge base** (`ml/knowledge.py`): 47 garment types and 23 colours with warmth, formality, layer thickness, breathability, rain suitability and coverage. Hard rules reject impossible outfits (for example heels in rain, shorts in the cold, a cardigan over a hoodie, a hoodie to the office).
3. **Trained scorer** (`ml/train.py`): a gradient-boosted classifier (scikit-learn) ranks the legal outfits. Inputs: temperature, rain, wind, occasion, mood and outfit features such as warmth fit, formality fit and colour harmony.
4. **Search:** free-text plans are matched to your clothes with FashionCLIP text-to-image similarity.
5. **Feedback loop:** thumbs up/down are saved to `ml/feedback.csv` and added to the next training run.

### Results

Held-out simulated test set (re-run `python train.py` to reproduce; numbers are written to `ml/metrics.json`):

| Method | Accuracy | AUC | Precision@3 |
|---|---|---|---|
| Baseline (warmth only) | 0.74 | 0.82 | 0.61 |
| Trained model | 0.91 | 0.97 | 0.93 |
| Hard rules + model | n/a | n/a | 0.96 |


**Honest note:** training labels come from the fashion rules plus random noise, so these scores show that the model learns the knowledge base and beats a simple baseline. They do not prove that real people prefer its outfits. Real taste is measured through the in-app feedback.

FashionCLIP and rembg are pretrained models used as-is. The stylist service, knowledge base, training data and scorer are original work.

## Tech stack

React Native · Expo Router (SDK 54) · TypeScript · Supabase (Auth, Postgres with RLS, private Storage) · Open-Meteo · Python · FastAPI · PyTorch · scikit-learn

## Project structure

```
src/app/        app screens (tabs: Home, Wardrobe, Style Me, Saved)
src/lib/        Supabase, weather, items, collections, rule-based recommender (baseline)
ml/             stylist.py, knowledge.py, train.py, fclip.py, server.py
vestique-bg-remover/   background-removal prototype
```

## Run it

### 1. App

```bash
npm install
npx expo start -c
```


### 2. Python services

```bash
cd ml
pip install fastapi uvicorn pydantic numpy scikit-learn joblib matplotlib torch transformers pillow rembg onnxruntime

python train.py        # trains the scorer, writes model.joblib, metrics.json, results.png
python server.py       # background removal and tagging service (port 8000)
python stylist.py      # outfit stylist service (port 8001)
```


The services run on your laptop. Find its IP with `ipconfig`, put it in the `STYLE_API` line of `src/app/(tabs)/style.tsx` and in the background-removal address in `wardrobe.tsx`, and keep the phone on the same network. If the phone cannot connect, allow the ports through the Windows firewall.

## Credits

- Weather data by [Open-Meteo.com](https://open-meteo.com)
- FashionCLIP: Chia et al., 2022
- rembg / U2-Net: Qin et al., 2020
- CLIP: Radford et al., 2021

## License

See (LICENSE).

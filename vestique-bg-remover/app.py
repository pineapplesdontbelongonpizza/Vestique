
from io import BytesIO

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import Response
from PIL import Image, UnidentifiedImageError
from rembg import new_session, remove

app = FastAPI(title="VESTIQUE Background Remover")

# Load the model once when the server starts.
session = new_session("u2netp")


@app.get("/")
def home():
    return {"message": "VESTIQUE background remover is running"}


@app.post("/remove-background")
async def remove_background(file: UploadFile = File(...)):
    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="Please upload an image.")

    try:
        image_bytes = await file.read()

        if len(image_bytes) > 10 * 1024 * 1024:
            raise HTTPException(
                status_code=413,
                detail="Image must be smaller than 10 MB."
            )

        image = Image.open(BytesIO(image_bytes)).convert("RGBA")
        image.thumbnail((1200, 1200))

        result = remove(image, session=session)

        output = BytesIO()
        result.save(output, format="PNG")

        return Response(
            content=output.getvalue(),
            media_type="image/png"
        )

    except UnidentifiedImageError:
        raise HTTPException(status_code=400, detail="Invalid image file.")

    finally:
        await file.close()

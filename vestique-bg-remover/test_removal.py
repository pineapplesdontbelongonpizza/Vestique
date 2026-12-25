
from pathlib import Path
from PIL import Image
from rembg import remove

# Ask for the clothing photo
photo_path = input("Enter the full path of your clothing photo: ").strip().strip('"')

photo = Path(photo_path)

if not photo.is_file():
    print("Photo not found. Please check the file path.")
else:
    image = Image.open(photo).convert("RGBA")

    print("Removing background... please wait!")

    result = remove(image)

    output_path = photo.with_name(photo.stem + "_no_background.png")
    result.save(output_path, "PNG")

    print("Background removed successfully!")
    print(f"Your image is saved at: {output_path}")

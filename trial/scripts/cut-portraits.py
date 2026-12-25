#!/usr/bin/env python3
"""Cuts character portraits out of photographs of the owner's sketchbook.

    python3 scripts/cut-portraits.py <folder of photos> [output folder]

Each entry in CUTS names a photo, how far to turn it so that the drawing stands
upright, the box to cut (in the turned photo's pixels), and the character the
drawing is cast as. An id that begins "face_" is not a character: it is a head
the player may choose as their own protagonist's face. The paper is brought to one cream tone so that pages
photographed under different lamps sit together on the game's sheet.

The photographs and the cut portraits are the owner's own drawings and are kept
out of the public repository (see portraits/README.md). Without them the game
draws every head by code.
"""
import sys
from pathlib import Path

from PIL import Image, ImageOps

# photo stem, quarter-turns anticlockwise, (left, top, right, bottom), character id
CUTS = [
    ("f0189bd9", 0, (330, 760, 900, 1520), "k"),
    ("f0189bd9", 0, (250, 720, 920, 1960), "k_figure"),
    ("7da4a0a2", 0, (230, 450, 1190, 1730), "huld"),
    ("d47ff394", 0, (240, 560, 920, 1467), "inspector"),
    ("bd55adf1", 0, (380, 620, 1120, 1607), "franz"),
    ("c9798bde", 1, (400, 470, 1020, 1297), "willem"),
    ("c9798bde", 1, (1142, 361, 1932, 1414), "whipper"),
    ("bc8fadd0", 0, (110, 310, 1050, 1563), "chaplain"),
    ("58c65141", 1, (176, 252, 949, 1283), "titorelli"),
    ("58c65141", 1, (949, 118, 1739, 1171), "magistrate"),
    ("77d58b14", 1, (328, 440, 916, 1224), "leni"),
    ("77d58b14", 1, (1075, 140, 1806, 1115), "uncle"),
    # Heads a player may take as their own protagonist's face (ids face_01 and up).
    ("2a182485", 0, (10, 770, 670, 1650), "face_01"),
    ("2a182485", 0, (725, 745, 1415, 1665), "face_02"),
    ("c6e69824", 0, (140, 440, 790, 1307), "face_03"),
    ("c6e69824", 0, (790, 440, 1380, 1227), "face_04"),
    ("5cfa91a5", 0, (180, 560, 660, 1200), "face_05"),
    ("5cfa91a5", 0, (830, 500, 1370, 1220), "face_06"),
    ("15cfbfbb", 0, (200, 500, 740, 1220), "face_07"),
    ("15cfbfbb", 0, (790, 445, 1450, 1325), "face_08"),
    ("8e88dd75", 0, (150, 535, 740, 1322), "face_09"),
    ("8e88dd75", 0, (780, 545, 1330, 1278), "face_10"),
    ("6af0cb68", 0, (165, 345, 740, 1112), "face_11"),
    ("6af0cb68", 0, (775, 455, 1315, 1175), "face_12"),
    ("018fc0a4", 0, (20, 410, 740, 1370), "face_13"),
    ("018fc0a4", 0, (830, 560, 1512, 1469), "face_14"),
    ("1a118b26", 0, (180, 470, 780, 1270), "face_15"),
    ("1a118b26", 0, (810, 445, 1440, 1285), "face_16"),
    ("5022a820", 0, (45, 440, 660, 1260), "face_17"),
    ("5022a820", 0, (720, 480, 1290, 1240), "face_18"),
    ("a6587eea", 0, (170, 350, 770, 1150), "face_19"),
    ("a6587eea", 0, (780, 480, 1290, 1160), "face_20"),
    ("8ee0bf5e", 0, (175, 470, 775, 1270), "face_21"),
    ("8ee0bf5e", 0, (820, 425, 1240, 985), "face_22"),
    ("8eecf7d0", 0, (770, 370, 1430, 1250), "face_23"),
    ("137e7dea", 0, (265, 600, 595, 1040), "face_24"),
    ("137e7dea", 0, (760, 520, 1460, 1453), "face_25"),
    ("2cd9cb07", 0, (135, 500, 700, 1253), "face_26"),
    ("a79e3cf6", 0, (125, 530, 755, 1370), "face_27"),
    ("8be6e1bf", 0, (290, 500, 960, 1393), "face_28"),
    # The head that was cast as Josef K. while he was the one played: now a face like the others.
    ("f0189bd9", 0, (330, 760, 900, 1520), "face_29"),
]

PAPER = (233, 225, 207)  # the game's paper colour
WIDTH = 480


def even_the_paper(image: Image.Image) -> Image.Image:
    """Scales each colour channel so that the page comes out the game's cream."""
    small = list(image.resize((64, 64)).get_flattened_data())
    # Paper is bright and nearly colourless. Pages covered edge to edge in red
    # or violet have little of it showing: those are left as photographed.
    paper_pixels = [p for p in small if min(p) > 120 and max(p) - min(p) < 46]
    if len(paper_pixels) < len(small) * 0.08:
        return image
    paper = [sum(p[c] for p in paper_pixels) / len(paper_pixels) for c in range(3)]
    gains = [min(1.5, max(0.8, PAPER[c] / max(1.0, paper[c]))) for c in range(3)]
    channels = [band.point(lambda v, g=g: min(255, int(v * g))) for band, g in zip(image.split(), gains)]
    return Image.merge("RGB", channels)


def main() -> None:
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    source = Path(sys.argv[1])
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).resolve().parent.parent / "portraits"
    out.mkdir(parents=True, exist_ok=True)
    for stem, turns, box, who in CUTS:
        matches = sorted(source.glob(stem + "*"))
        if not matches:
            print(f"missing photo {stem}: skipped {who}")
            continue
        image = ImageOps.exif_transpose(Image.open(matches[0])).convert("RGB")
        if turns:
            image = image.rotate(90 * turns, expand=True)
        cut = even_the_paper(image.crop(box))
        height = round(WIDTH * cut.height / cut.width)
        cut = cut.resize((WIDTH, height), Image.LANCZOS)
        cut.save(out / f"{who}.jpg", quality=80, optimize=True, progressive=True)
        print(f"{who:12s} {WIDTH}x{height}  {(out / (who + '.jpg')).stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Cuts character portraits out of photographs of the owner's sketchbook.

    python3 scripts/cut-portraits.py <folder of photos> [output folder]

Each entry in CUTS names a photo, how far to turn it so that the drawing stands
upright, the box to cut (in the turned photo's pixels), and the character the
drawing is cast as. The paper is brought to one cream tone so that pages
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

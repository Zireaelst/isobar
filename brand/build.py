"""Build brand-kit.html from brand-kit.src.html and export the Isobar logo files.

Logo: three irregular isobar rings rasterised onto a 32x32 pixel grid as stepped
1-cell outlines, plus a 2x2 consensus square in the centre. Colour runs from ink
white on the left to signal blue on the upper right, stronger on the outer rings.
The hero animation in brand-kit.src.html uses the same ring math in JavaScript.

Run: python3 brand/build.py
"""
import base64
import math
from pathlib import Path

HERE = Path(__file__).parent

GRID = 32
INK = (236, 238, 240)      # --ink    #ECEEF0
SIGNAL = (76, 125, 255)    # --signal #4C7DFF
VOID = "#050607"

# (level radius in cells, centre x, centre y, blue strength)
RINGS = [
    (12.4, 16.0, 16.0, 1.00),
    (8.6, 15.4, 16.4, 0.70),
    (5.2, 14.9, 16.8, 0.40),
]
CORE = [(14, 16), (15, 16), (14, 17), (15, 17)]


def radius_scale(theta: float) -> float:
    """Irregular outline: real isobars are not circles."""
    return 1 + 0.10 * math.sin(2 * theta + 0.6) + 0.07 * math.sin(3 * theta + 2.1) + 0.035 * math.sin(5 * theta + 0.3)


def inside(i: int, j: int, level: float, cx: float, cy: float) -> bool:
    x, y = i + 0.5 - cx, j + 0.5 - cy
    return math.hypot(x, y) < level * radius_scale(math.atan2(y, x))


def mix(a, b, t):
    return "#%02X%02X%02X" % tuple(round(a[k] + (b[k] - a[k]) * t) for k in range(3))


def cells():
    """Yield (i, j, hex colour) for every lit cell of the mark."""
    taken = set()
    for level, cx, cy, strength in RINGS:
        for i in range(GRID):
            for j in range(GRID):
                if (i, j) in taken or not inside(i, j, level, cx, cy):
                    continue
                edge = any(not inside(i + di, j + dj, level, cx, cy) for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)))
                if not edge:
                    continue
                theta = math.atan2(j + 0.5 - cy, i + 0.5 - cx)
                # blue peaks toward the upper right (-35 degrees in screen space)
                t = max(0.0, math.cos(theta + math.radians(35))) ** 1.4 * strength
                taken.add((i, j))
                yield i, j, mix(INK, SIGNAL, min(1.0, t))
    for i, j in CORE:
        yield i, j, mix(SIGNAL, SIGNAL, 0)


def mark_rects(color_override: str | None = None) -> str:
    return "".join(
        f'<rect x="{i}" y="{j}" width="1.02" height="1.02" fill="{color_override or c}"/>' for i, j, c in cells()
    )


def mark_svg(bg: str | None = VOID, mono: str | None = None, size: int = 512) -> str:
    rect = f'<rect width="{GRID}" height="{GRID}" fill="{bg}"/>' if bg else ""
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {GRID} {GRID}" width="{size}" height="{size}" '
        f'shape-rendering="crispEdges">{rect}{mark_rects(mono)}</svg>'
    )


def main() -> None:
    src = (HERE / "brand-kit.src.html").read_text()
    symbol = f'<symbol id="mark-isobar" viewBox="0 0 {GRID} {GRID}">{mark_rects()}</symbol>'
    symbol_mono = f'<symbol id="mark-isobar-mono" viewBox="0 0 {GRID} {GRID}">{mark_rects("currentColor")}</symbol>'
    src = src.replace(
        "__SYMBOLS__",
        f'<svg width="0" height="0" style="position:absolute" aria-hidden="true" shape-rendering="crispEdges"><defs>{symbol}{symbol_mono}</defs></svg>',
    )
    for key, fname in [("SQUARE", "Square"), ("CIRCLE", "Circle"), ("GRID", "Grid"), ("LINE", "Line")]:
        data = base64.b64encode((HERE / "fonts" / f"GeistPixel-{fname}.woff2").read_bytes()).decode()
        src = src.replace(f"__{key}__", data)
    (HERE / "brand-kit.html").write_text(src)

    out = HERE / "logos"
    out.mkdir(exist_ok=True)
    for old in out.glob("*.svg"):
        old.unlink()
    (out / "isobar-mark.svg").write_text(mark_svg())
    (out / "isobar-mark-transparent.svg").write_text(mark_svg(bg=None))
    (out / "isobar-mark-mono-white.svg").write_text(mark_svg(bg=None, mono="#ECEEF0"))
    (out / "isobar-mark-mono-black.svg").write_text(mark_svg(bg=None, mono="#050607"))
    print("built brand-kit.html and logos/*.svg")


if __name__ == "__main__":
    main()

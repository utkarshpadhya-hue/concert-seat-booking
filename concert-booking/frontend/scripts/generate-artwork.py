"""
Generates the placeholder concert artwork served from frontend/public/images.

The seed data stores banner paths such as /images/banners/midnight-ragas.jpg but the repository
shipped no image files. These abstract, procedurally drawn images fill those exact paths so no
database change is needed. Replace them with licensed photography whenever you have it: the
file names are the only contract.

Usage (Pillow + NumPy required):  python3 frontend/scripts/generate-artwork.py
"""
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parent.parent / "public" / "images"
RNG = np.random.default_rng(7)


def hexrgb(h):
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], dtype=np.float32) / 255.0


class Canvas:
    def __init__(self, w, h, top, bottom):
        self.w, self.h = w, h
        self.yy, self.xx = np.mgrid[0:h, 0:w].astype(np.float32)
        t = (self.yy / h)[..., None]
        self.img = hexrgb(top) * (1 - t) + hexrgb(bottom) * t

    def glow(self, cx, cy, radius, color, strength=1.0):
        d2 = (self.xx - cx) ** 2 + (self.yy - cy) ** 2
        self.img += np.exp(-d2 / (2 * radius**2))[..., None] * hexrgb(color) * strength

    def beam(self, sx, sy, angle_deg, spread_deg, length, color, strength=1.0):
        """Soft cone of light from (sx, sy) pointing at angle_deg (0 = right, 90 = down)."""
        dx, dy = self.xx - sx, self.yy - sy
        dist = np.sqrt(dx**2 + dy**2) + 1e-3
        ang = np.degrees(np.arctan2(dy, dx))
        diff = (ang - angle_deg + 180) % 360 - 180
        cone = np.exp(-(diff / spread_deg) ** 2)
        fall = np.exp(-dist / length)
        self.img += (cone * fall)[..., None] * hexrgb(color) * strength

    def ring(self, cx, cy, r, thickness, color, strength=1.0):
        d = np.sqrt((self.xx - cx) ** 2 + (self.yy - cy) ** 2)
        self.img += np.exp(-((d - r) / thickness) ** 2)[..., None] * hexrgb(color) * strength

    def line_glow(self, xs, ys, thickness, color, strength=1.0):
        """Glowing polyline, drawn on a mask and blurred."""
        mask = Image.new("L", (self.w, self.h), 0)
        ImageDraw.Draw(mask).line(list(zip(xs, ys)), fill=255, width=max(1, int(thickness)))
        m = np.asarray(mask.filter(ImageFilter.GaussianBlur(thickness * 0.8)), dtype=np.float32) / 255.0
        self.img += m[..., None] * hexrgb(color) * strength

    def overlay(self, painter, blur=0.0, color="#000000", opacity=1.0):
        """Paint white-on-black mask shapes with `painter(draw)`, then composite `color` over the image."""
        mask = Image.new("L", (self.w, self.h), 0)
        painter(ImageDraw.Draw(mask))
        if blur:
            mask = mask.filter(ImageFilter.GaussianBlur(blur))
        m = (np.asarray(mask, dtype=np.float32) / 255.0 * opacity)[..., None]
        self.img = self.img * (1 - m) + hexrgb(color) * m

    def finish(self, path, vignette=0.55, grain=0.018):
        v = np.sqrt(((self.xx - self.w / 2) / (self.w / 2)) ** 2 + ((self.yy - self.h / 2) / (self.h / 2)) ** 2)
        self.img *= (1 - vignette * np.clip(v - 0.35, 0, 1) ** 1.6)[..., None]
        self.img += RNG.normal(0, grain, self.img.shape).astype(np.float32)
        arr = (np.clip(self.img, 0, 1) ** 0.95 * 255).astype(np.uint8)
        path.parent.mkdir(parents=True, exist_ok=True)
        Image.fromarray(arr).save(path, "JPEG", quality=80, optimize=True, progressive=True)
        print("wrote", path.relative_to(OUT.parent.parent), f"{path.stat().st_size // 1024} KB")


def crowd(c, base_y, scale, density, opacity=1.0, seed=0):
    rng = np.random.default_rng(seed)

    def paint(d):
        for row in range(3):
            y = base_y + row * scale * 0.9
            x = -scale
            while x < c.w + scale:
                s = scale * rng.uniform(0.8, 1.15)
                cy = y + rng.uniform(-scale * 0.2, scale * 0.2)
                d.ellipse([x - s * 0.5, cy - s * 0.55, x + s * 0.5, cy + s * 0.55], fill=255)
                d.ellipse([x - s * 1.25, cy + s * 0.55, x + s * 1.25, cy + s * 3.2], fill=255)
                if rng.random() < 0.09:  # a raised arm
                    d.line([x + s * 0.7, cy + s, x + s * 1.1, cy - s * 1.8], fill=255, width=int(s * 0.32))
                x += s * density * rng.uniform(0.9, 1.2)

    c.overlay(paint, blur=1.2, color="#050507", opacity=opacity)


# ---------------------------------------------------------------- banners (1600x900)
W, H = 1600, 900


def midnight_ragas():
    c = Canvas(W, H, "#0c0a1f", "#1b1038")
    c.glow(W * 0.62, H * 0.45, 330, "#6d4aff", 0.55)
    c.glow(W * 0.62, H * 0.45, 120, "#ffb86b", 0.35)
    for i, r in enumerate(range(90, 760, 62)):
        c.ring(W * 0.62, H * 0.45, r, 2.4 + i * 0.25, "#a58bff" if i % 2 else "#ffcf9e", 0.34 - i * 0.02)
    for x, y, r in [(260, 640, 70), (180, 330, 46), (420, 180, 36), (1450, 700, 60)]:
        c.glow(x, y, r, "#ffb86b", 0.25)
    crowd(c, H - 70, 46, 1.55, seed=1)
    c.finish(OUT / "banners" / "midnight-ragas.jpg")


def rainfall_tour():
    c = Canvas(W, H, "#06101f", "#0e1c3a")
    c.beam(W * 0.3, -40, 78, 9, 900, "#4d8dff", 0.55)
    c.beam(W * 0.7, -40, 102, 9, 900, "#7a5cff", 0.5)
    c.glow(W * 0.5, H * 0.72, 380, "#3b6cff", 0.4)

    def rain(d):
        for _ in range(520):
            x, y = RNG.uniform(-100, W), RNG.uniform(-100, H)
            ln = RNG.uniform(50, 150)
            d.line([x, y, x - ln * 0.28, y + ln], fill=int(RNG.uniform(70, 200)), width=int(RNG.uniform(1, 3)))

    c.overlay(rain, blur=0.9, color="#bcd2ff", opacity=0.55)
    crowd(c, H - 80, 52, 1.5, seed=2)
    c.finish(OUT / "banners" / "rainfall-tour.jpg")


def electric_strings():
    c = Canvas(W, H, "#080814", "#120b2a")
    c.glow(W * 0.5, H * 0.5, 460, "#4a3cff", 0.35)
    for i in range(11):
        xs = np.linspace(-20, W + 20, 220)
        phase = i * 0.45
        amp = 36 + i * 11
        ys = H * 0.5 + (i - 5) * 24 + np.sin(xs / 190 + phase) * amp * np.exp(-((xs - W * 0.5) / 900) ** 2)
        c.line_glow(xs, ys, 3, "#59a6ff" if i % 2 else "#a47bff", 0.55)
    for _ in range(70):
        c.glow(RNG.uniform(0, W), RNG.uniform(0, H), RNG.uniform(5, 14), "#9ec5ff", 0.5)
    crowd(c, H - 60, 44, 1.6, seed=3)
    c.finish(OUT / "banners" / "electric-strings.jpg")


def carnatic_jazz():
    c = Canvas(W, H, "#0a0c18", "#16162c")
    c.beam(W * 0.5, -60, 90, 11, 1100, "#ffd9a0", 0.8)
    c.glow(W * 0.5, H * 0.82, 260, "#ffb868", 0.4)
    for i, r in enumerate(range(160, 760, 90)):
        c.ring(W * 0.5, H * 0.86, r, 2.2, "#8d9bff", 0.30 - i * 0.03)

    def stage(d):
        d.ellipse([W * 0.22, H * 0.84, W * 0.78, H * 1.0], fill=255)
        for k, x in enumerate([0.36, 0.45, 0.55, 0.64]):  # four seated players
            cx, cy = W * x, H * 0.76
            d.ellipse([cx - 22, cy - 30, cx + 22, cy + 14], fill=255)
            d.rounded_rectangle([cx - 38, cy + 16, cx + 38, cy + 110], 18, fill=255)

    c.overlay(stage, blur=1.0, color="#06060c", opacity=0.96)
    c.finish(OUT / "banners" / "carnatic-jazz.jpg")


def skyline_electronic():
    c = Canvas(W, H, "#0a0618", "#20093a")
    palette = ["#ff3fd0", "#6c5cff", "#33c6ff", "#ff3fd0", "#6c5cff", "#33c6ff", "#a97bff"]
    for i, col in enumerate(palette):
        c.beam(W * 0.5, H * 1.02, -90 + (i - 3) * 17, 2.4, 1500, col, 1.35)
    c.glow(W * 0.5, H * 0.95, 340, "#8a4dff", 0.55)

    def skyline(d):
        x = -20
        while x < W + 20:
            bw, bh = RNG.uniform(40, 120), RNG.uniform(80, 360)
            d.rectangle([x, H - bh, x + bw, H], fill=255)
            x += bw + RNG.uniform(2, 14)

    c.overlay(skyline, blur=0.8, color="#06040f", opacity=0.97)
    c.finish(OUT / "banners" / "skyline-electronic.jpg")


def folk_roots():
    c = Canvas(W, H, "#1a0f2e", "#3a1b2f")
    c.glow(W * 0.5, H * 0.95, 560, "#ff9a56", 0.45)
    for row, (sag, y0) in enumerate([(120, 150), (150, 260), (110, 90)]):
        xs = np.linspace(-20, W + 20, 40)
        ys = y0 + sag * (1 - ((xs - W / 2) / (W / 2)) ** 2) * (0.7 + 0.3 * row / 2)
        c.line_glow(xs, ys, 2, "#ffd29a", 0.18)
        for x, y in zip(xs[::2], ys[::2]):
            c.glow(x, y + 8, 22, "#ffbd6e", 0.55)
            c.glow(x, y + 8, 6, "#fff0d0", 0.7)
    crowd(c, H - 64, 50, 1.45, seed=6)
    c.finish(OUT / "banners" / "folk-roots.jpg")


def hero():
    w, h = 2000, 1125
    c = Canvas(w, h, "#07070b", "#12101f")
    c.beam(w * 0.62, -50, 98, 7, 1500, "#7b5cff", 0.85)
    c.beam(w * 0.80, -50, 112, 7, 1500, "#3d7bff", 0.8)
    c.beam(w * 0.46, -50, 84, 7, 1500, "#3d7bff", 0.6)
    c.beam(w * 0.93, -50, 124, 6, 1400, "#7b5cff", 0.55)
    c.glow(w * 0.72, h * 0.7, 520, "#5a45ff", 0.45)
    c.glow(w * 0.72, h * 0.55, 160, "#6fa0ff", 0.28)
    for _ in range(90):
        c.glow(RNG.uniform(w * 0.3, w), RNG.uniform(0, h * 0.8), RNG.uniform(2, 6), "#cfe0ff", 0.5)
    crowd(c, h - 110, 70, 1.5, seed=9)
    c.finish(OUT / "hero-stage.jpg", vignette=0.5)


if __name__ == "__main__":
    for fn in (midnight_ragas, rainfall_tour, electric_strings, carnatic_jazz, skyline_electronic, folk_roots, hero):
        fn()

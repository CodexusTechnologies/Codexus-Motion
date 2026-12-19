"""Generate every app icon and splash screen from the master Codexus Motion icon.

Usage: python3 scripts/gen-brand-assets.py
Input:  assets/brand/codexus-motion-icon-256.png (replace with a 1024 px master for sharper store icons)
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "assets/brand/codexus-motion-icon-256.png"
BG = (13, 15, 28, 255)          # #0d0f1c app background
TILE = (31, 34, 56, 255)        # icon tile colour used where corners must be opaque

icon = Image.open(SRC).convert("RGBA")

def sized(px):
    return icon if px == icon.width else icon.resize((px, px), Image.LANCZOS)

def save(img, rel):
    p = ROOT / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    img.save(p)

def opaque(px):
    """Square icon without transparency (iOS and HarmonyOS add their own mask)."""
    base = Image.new("RGBA", (px, px), TILE)
    inner = sized(int(px * 1.08))
    off = (px - inner.width) // 2
    base.alpha_composite(inner, (off, off))
    return base.convert("RGB")

def splash(w, h, scale=0.28):
    s = Image.new("RGBA", (w, h), BG)
    ic = sized(int(min(w, h) * scale))
    s.alpha_composite(ic, ((w - ic.width) // 2, (h - ic.height) // 2))
    return s.convert("RGB")

# Android launcher icons
dens = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
for d, k in dens.items():
    save(sized(int(48 * k)), f"mobile/android/res/mipmap-{d}/ic_launcher.png")
    save(sized(int(48 * k)), f"mobile/android/res/mipmap-{d}/ic_launcher_round.png")
    fg = Image.new("RGBA", (int(108 * k), int(108 * k)), (0, 0, 0, 0))
    ic = sized(int(76 * k))
    fg.alpha_composite(ic, ((fg.width - ic.width) // 2, (fg.height - ic.height) // 2))
    save(fg, f"mobile/android/res/mipmap-{d}/ic_launcher_foreground.png")
for name, (w, h) in {
    "drawable": (480, 320), "drawable-port-mdpi": (320, 480), "drawable-port-hdpi": (480, 800),
    "drawable-port-xhdpi": (720, 1280), "drawable-port-xxhdpi": (960, 1600), "drawable-port-xxxhdpi": (1280, 1920),
    "drawable-land-mdpi": (480, 320), "drawable-land-hdpi": (800, 480), "drawable-land-xhdpi": (1280, 720),
    "drawable-land-xxhdpi": (1600, 960), "drawable-land-xxxhdpi": (1920, 1280),
}.items():
    save(splash(w, h), f"mobile/android/res/{name}/splash.png")
(ROOT / "mobile/android/res/values").mkdir(parents=True, exist_ok=True)
(ROOT / "mobile/android/res/values/ic_launcher_background.xml").write_text(
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#1F2238</color>\n</resources>\n')

# iOS app icon (single 1024 universal icon) and splash
save(opaque(1024), "mobile/ios/AppIcon.appiconset/AppIcon-512@2x.png")
for n in ("splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png"):
    save(splash(2732, 2732, 0.18), f"mobile/ios/Splash.imageset/{n}")

# HarmonyOS
save(opaque(1024), "harmonyos/AppScope/resources/base/media/app_icon.png")
save(opaque(1024), "harmonyos/entry/src/main/resources/base/media/icon.png")
save(sized(512), "harmonyos/entry/src/main/resources/base/media/startIcon.png")
fgh = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0)); ich = sized(700)
fgh.alpha_composite(ich, (162, 162))
save(fgh, "harmonyos/entry/src/main/resources/base/media/foreground.png")
save(Image.new("RGB", (1024, 1024), TILE[:3]), "harmonyos/entry/src/main/resources/base/media/background.png")
print("brand assets generated")

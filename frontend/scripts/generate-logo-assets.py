#!/usr/bin/env python3
"""Regenerate FixHub logo PNG assets from public/favicon.svg.

Renders the SVG mark once at 1024px with headless Chromium (exact
same artwork as the in-app FixHubLogo component), then derives:
PWA icons, Android launcher/foreground/round mipmaps, iOS AppIcon,
and Android splash screens (navy gradient + centered mark).

Usage: python3 scripts/generate-logo-assets.py
Requires: Pillow, and a Chromium/Chrome binary (CHROME env override).
"""
import glob
import os
import subprocess
import sys
import tempfile

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SVG = os.path.join(ROOT, "public", "favicon.svg")


def find_chrome():
    candidates = [
        os.environ.get("CHROME", ""),
        *sorted(glob.glob(os.path.expanduser(
            "~/.cache/ms-playwright/chromium_headless_shell-*/"
            "chrome-headless-shell-linux64/chrome-headless-shell"))),
        "chromium", "chromium-browser", "google-chrome", "google-chrome-stable",
    ]
    for candidate in candidates:
        if candidate and (os.path.exists(candidate) or _which(candidate)):
            return candidate
    return None


def _which(name):
    return any(os.access(os.path.join(p, name), os.X_OK)
               for p in os.environ.get("PATH", "").split(os.pathsep))


def render_master(chrome, workdir):
    html = os.path.join(workdir, "tile.html")
    with open(SVG, encoding="utf-8") as fh:
        svg = fh.read()
    with open(html, "w", encoding="utf-8") as fh:
        fh.write("<!doctype html><style>*{margin:0}body{background:transparent}"
                 "svg{display:block;width:1024px;height:1024px}</style>" + svg)
    out = os.path.join(workdir, "tile-1024.png")
    subprocess.run(
        [chrome, "--no-sandbox", "--disable-gpu", "--hide-scrollbars",
         "--default-background-color=00000000", "--window-size=1024,1024",
         f"--screenshot={out}", f"file://{html}"],
        check=True, capture_output=True, timeout=120)
    return Image.open(out).convert("RGBA")


def gradient(size, top=(56, 189, 248), mid=(29, 78, 216), bottom=(10, 26, 56)):
    """Diagonal navy gradient matching the logo tile."""
    w, h = size
    base = Image.new("RGB", (256, 256))
    px = base.load()
    for y in range(256):
        for x in range(256):
            t = (x + y) / 510
            if t < 0.55:
                a, b, u = top, mid, t / 0.55
            else:
                a, b, u = mid, bottom, (t - 0.55) / 0.45
            px[x, y] = tuple(round(a[i] + (b[i] - a[i]) * u) for i in range(3))
    return base.resize((w, h), Image.BILINEAR).convert("RGBA")


def save(img, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path)
    print("wrote", os.path.relpath(path, ROOT), img.size)


def main():
    chrome = find_chrome()
    if not chrome:
        sys.exit("No Chromium/Chrome found; set CHROME=/path/to/chrome")
    with tempfile.TemporaryDirectory() as workdir:
        master = render_master(chrome, workdir)

    # PWA icons (maskable-safe: full-bleed gradient, mark in safe zone)
    for size in (192, 512):
        icon = gradient((size, size))
        mark = master.resize((round(size * 0.84),) * 2, Image.LANCZOS)
        icon.alpha_composite(mark, ((size - mark.width) // 2,) * 2)
        save(icon, os.path.join(ROOT, "public/branding", f"pwa-icon-{size}.png"))
    save(master, os.path.join(ROOT, "public/branding/logo-1024.png"))

    # iOS AppIcon: opaque, full bleed
    ios = gradient((1024, 1024))
    ios.alpha_composite(master, (0, 0))
    save(ios.convert("RGB"), os.path.join(
        ROOT, "ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png"))

    # Android mipmaps
    densities = {"mdpi": (48, 108), "hdpi": (72, 162), "xhdpi": (96, 216),
                 "xxhdpi": (144, 324), "xxxhdpi": (192, 432)}
    for density, (launcher, foreground) in densities.items():
        folder = os.path.join(ROOT, "android/app/src/main/res", f"mipmap-{density}")
        save(master.resize((launcher, launcher), Image.LANCZOS),
             os.path.join(folder, "ic_launcher.png"))
        # round: circular mask over full-bleed gradient + mark
        round_icon = gradient((launcher, launcher))
        mark = master.resize((round(launcher * 0.92),) * 2, Image.LANCZOS)
        round_icon.alpha_composite(
            mark, ((launcher - mark.width) // 2,) * 2)
        mask = Image.new("L", (launcher * 4, launcher * 4), 0)
        ImageDraw.Draw(mask).ellipse((0, 0, launcher * 4, launcher * 4), fill=255)
        round_icon.putalpha(mask.resize((launcher, launcher), Image.LANCZOS))
        save(round_icon, os.path.join(folder, "ic_launcher_round.png"))
        # adaptive foreground: transparent, mark inside the safe zone
        fg = Image.new("RGBA", (foreground, foreground), (0, 0, 0, 0))
        mark = master.resize((round(foreground * 0.68),) * 2, Image.LANCZOS)
        fg.alpha_composite(mark, ((foreground - mark.width) // 2,) * 2)
        save(fg, os.path.join(folder, "ic_launcher_foreground.png"))

    # Android splash screens: navy gradient + centered mark
    splashes = {
        "drawable/splash.png": (480, 320),
        "drawable-land-mdpi/splash.png": (480, 320),
        "drawable-land-hdpi/splash.png": (800, 480),
        "drawable-land-xhdpi/splash.png": (1280, 720),
        "drawable-land-xxhdpi/splash.png": (1600, 960),
        "drawable-land-xxxhdpi/splash.png": (1920, 1280),
        "drawable-port-mdpi/splash.png": (320, 480),
        "drawable-port-hdpi/splash.png": (480, 800),
        "drawable-port-xhdpi/splash.png": (720, 1280),
        "drawable-port-xxhdpi/splash.png": (960, 1600),
        "drawable-port-xxxhdpi/splash.png": (1280, 1920),
    }
    for rel, (w, h) in splashes.items():
        splash = gradient((w, h), top=(13, 20, 32), mid=(11, 15, 23), bottom=(10, 17, 32))
        mark_size = round(min(w, h) * 0.42)
        mark = master.resize((mark_size, mark_size), Image.LANCZOS)
        splash.alpha_composite(mark, ((w - mark_size) // 2, (h - mark_size) // 2))
        save(splash.convert("RGB"),
             os.path.join(ROOT, "android/app/src/main/res", rel))


if __name__ == "__main__":
    main()

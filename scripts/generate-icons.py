"""Rebuild desktop icons from the title bar mark with Pillow and rsvg-convert."""

from io import BytesIO
from pathlib import Path
from subprocess import check_output

from PIL import Image

root = Path(__file__).resolve().parents[1]
build = root / "build"
build.mkdir(exist_ok=True)
mark = (root / "src/assets/castrum.svg").read_text()
tile = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <rect width="128" height="128" rx="28" fill="#211e1b"/>
  <g transform="translate(8 8) scale(.875)">
{mark.strip()}
  </g>
</svg>
"""
(build / "icon.svg").write_text(tile)
png = check_output(["rsvg-convert", "-w", "1024", "-h", "1024"], input=tile.encode())
icon = Image.open(BytesIO(png))
icon.save(build / "icon.png")
icon.save(build / "icon.ico", sizes=[(s, s) for s in (16, 24, 32, 48, 64, 128, 256)])
icon.save(build / "icon.icns")

# AppImageLauncher installs each PNG under its native hicolor size.
# KDE's hicolor theme does not index the 1024px source icon.
linux_icons = build / "icons"
linux_icons.mkdir(exist_ok=True)
for size in (16, 24, 32, 48, 64, 128, 256, 512):
    icon.resize((size, size), Image.Resampling.LANCZOS).save(
        linux_icons / f"{size}x{size}.png"
    )

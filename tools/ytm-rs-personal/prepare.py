"""Check out the pinned ytm-rs source and apply the personal changes."""

import argparse
import hashlib
import subprocess
from urllib.request import urlopen
from pathlib import Path

UPSTREAM = "https://github.com/grapedjuice/ytm-rs.git"
REVISION = "55d2bb2422b820e4654994f9e94fb0c9e856f2cd"


# Keep the original licensed full Simplified Chinese variable font out of the text patch.
FONT_SOURCE = "https://raw.githubusercontent.com/notofonts/noto-cjk/523d033d6cb47f4a80c58a35753646f5c3608a78/"
FONT_FILES = {
    "NotoSansSC-VF.ttf": (
        "Sans/Variable/TTF/Subset/NotoSansSC-VF.ttf",
        17773132,
        "d68bafcb48a2707749396aa12bbbd833cb70401f3a9a689fd2902c7e0d295964",
    ),
    "NotoSansSC-OFL.txt": (
        "LICENSE",
        4301,
        "6a73f9541c2de74158c0e7cf6b0a58ef774f5a780bf191f2d7ec9cc53efe2bf2",
    ),
}


def add_font(destination, git):
    fonts = destination / "assets" / "fonts"
    for filename, (source, size, digest) in FONT_FILES.items():
        with urlopen(FONT_SOURCE + source, timeout=45) as response:
            data = response.read(size + 1)
        if len(data) != size or hashlib.sha256(data).hexdigest() != digest:
            raise SystemExit(f"Unexpected Noto Sans SC asset: {filename}")
        (fonts / filename).write_bytes(data)
    subprocess.run([*git, "add", "--", *(f"assets/fonts/{name}" for name in FONT_FILES)], check=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("destination", type=Path, help="New directory for the patched source")
    args = parser.parse_args()
    destination = args.destination.resolve()
    destination.mkdir(parents=True)
    git = ["git", "-C", str(destination), "-c", "core.autocrlf=false"]
    subprocess.run([*git, "init", "--quiet"], check=True)
    subprocess.run([*git, "fetch", "--depth=1", UPSTREAM, REVISION], check=True)
    revision = subprocess.check_output([*git, "rev-parse", "FETCH_HEAD"], text=True).strip()
    if revision != REVISION:
        raise SystemExit(f"Expected {REVISION}, got {revision}")
    subprocess.run([*git, "checkout", "--quiet", "--detach", revision], check=True)
    patch = Path(__file__).with_name("personal.patch").read_bytes().replace(b"\r\n", b"\n")
    subprocess.run([*git, "apply", "--index", "-"], input=patch, check=True)
    add_font(destination, git)


if __name__ == "__main__":
    main()

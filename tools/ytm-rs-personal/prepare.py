"""Check out the pinned ytm-rs source and apply the personal changes."""

import argparse
import hashlib
import subprocess
from pathlib import Path
from urllib.request import urlopen

UPSTREAM = "https://github.com/grapedjuice/ytm-rs.git"
REVISION = "55d2bb2422b820e4654994f9e94fb0c9e856f2cd"


# Pin the original font files and notices without adding binaries to the source patch.
NOTO_SANS = "https://raw.githubusercontent.com/notofonts/noto-cjk/523d033d6cb47f4a80c58a35753646f5c3608a78/"
NOTO_SERIF = "https://raw.githubusercontent.com/notofonts/noto-cjk/9b0f1436e455d902de067a2501422e5dc71ad16b/"
WENKAI = "https://github.com/lxgw/LxgwWenKai-Lite/releases/download/v1.530/"
FONT_FILES = {
    "NotoSansSC-VF.ttf": (
        NOTO_SANS + "Sans/Variable/TTF/Subset/NotoSansSC-VF.ttf",
        17773132,
        "d68bafcb48a2707749396aa12bbbd833cb70401f3a9a689fd2902c7e0d295964",
    ),
    "NotoSansSC-OFL.txt": (
        NOTO_SANS + "LICENSE",
        4301,
        "6a73f9541c2de74158c0e7cf6b0a58ef774f5a780bf191f2d7ec9cc53efe2bf2",
    ),
    "NotoSerifSC-VF.ttf": (
        NOTO_SERIF + "Serif/Variable/TTF/Subset/NotoSerifSC-VF.ttf",
        25125232,
        "5326cfb097e3ab26fcb39329752b5c0a439bf8d5c4649520e4b492939c352a09",
    ),
    "NotoSerifSC-OFL.txt": (
        NOTO_SERIF + "Serif/LICENSE",
        4301,
        "6a73f9541c2de74158c0e7cf6b0a58ef774f5a780bf191f2d7ec9cc53efe2bf2",
    ),
    "LXGWWenKaiLite-Regular.ttf": (
        WENKAI + "LXGWWenKaiLite-Regular.ttf",
        13949472,
        "f799a538a3355877e597a0ae04050e897932c9ae7689eb9227c2953c5dd549ea",
    ),
    "LXGWWenKaiLite-Medium.ttf": (
        WENKAI + "LXGWWenKaiLite-Medium.ttf",
        13801408,
        "9282063131640c9558a102560cf6d6f8ecc4bb441e74f2bcff032ce4786238d0",
    ),
    "LXGWWenKaiLite-OFL.txt": (
        "https://raw.githubusercontent.com/lxgw/LxgwWenKai-Lite/b712c83d98acf977bacfb7fb010207802808bda9/OFL.txt",
        5176,
        "0333a85fe077b6849f8e417acc44e8bd879442ceb681e271acf93e2d57fd4e2e",
    ),
}


def add_fonts(destination, git):
    fonts = destination / "assets" / "fonts"
    for filename, (source, size, digest) in FONT_FILES.items():
        with urlopen(source, timeout=45) as response:
            data = response.read(size + 1)
        if len(data) != size or hashlib.sha256(data).hexdigest() != digest:
            raise SystemExit(f"Unexpected font asset: {filename}")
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
    add_fonts(destination, git)


if __name__ == "__main__":
    main()

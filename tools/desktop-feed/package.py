"""Create the DesktopFeed release assets and the Windows dependency notices."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tomllib
import zipfile

ROOT = Path(__file__).resolve().parent
TARGET = os.environ.get("DESKTOPFEED_TARGET", "x86_64-pc-windows-msvc")


def cargo(*args):
    return subprocess.check_output(["cargo", "+1.100.1", *args], cwd=ROOT, text=True, encoding="utf-8")


def main():
    executable, destination = map(Path, sys.argv[1:])
    destination.mkdir(parents=True, exist_ok=True)
    exe = destination / "DesktopFeed.exe"
    shutil.copyfile(executable, exe)
    if exe.open("rb").read(2) != b"MZ":
        raise SystemExit("Invalid Windows executable")
    project = tomllib.loads((ROOT / "Cargo.toml").read_text(encoding="utf-8"))["package"]
    graph = json.loads(cargo("metadata", "--locked", "--filter-platform", TARGET, "--format-version", "1"))
    tree = set(re.findall(r"^([^\s]+) v([^\s]+)", cargo(
        "tree", "--locked", "--target", TARGET, "--edges", "normal,build", "--prefix", "none"
    ), re.M))
    notice = [f"DesktopFeed {project['version']} — Windows dependency notices\n"]
    for package in sorted(graph["packages"], key=lambda p: (p["name"], p["version"])):
        if (package["name"], package["version"]) not in tree or package["source"] is None:
            continue
        folder = Path(package["manifest_path"]).parent
        paths = {p for p in folder.iterdir() if p.is_file() and re.match(
            r"^(license|copying|notice|copyright|unlicense|ofl)", p.name, re.I
        )}
        if package.get("license_file"):
            paths.add(folder / package["license_file"])
        if package["name"] in {"ring", "epaint_default_fonts", "ab_glyph"}:
            paths.update(p for p in folder.rglob("*") if p.is_file()
                         and re.search(r"license|copyright|ofl|ufl", p.name, re.I))
        notice.append(f"\n{'=' * 68}\n{package['name']} {package['version']} — {package['license']}\n"
                      f"{package['repository'] or 'https://crates.io/crates/' + package['name']}\n")
        for path in sorted(paths):
            if path.is_file() and path.stat().st_size < 100_000:
                notice.append(f"\n{path.relative_to(folder)}\n{path.read_text(encoding='utf-8', errors='replace')}\n")

    portable = destination / "DesktopFeed-Windows-x64.zip"
    with zipfile.ZipFile(portable, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.write(exe, "DesktopFeed/DesktopFeed.exe")
        archive.write(ROOT / "README.md", "DesktopFeed/README.md")
        archive.writestr("DesktopFeed/THIRD-PARTY-NOTICES.txt", "".join(notice))
    source = destination / "DesktopFeed-Source.zip"
    with zipfile.ZipFile(source, "w", zipfile.ZIP_DEFLATED) as archive:
        paths = [ROOT / n for n in ("Cargo.toml", "Cargo.lock", "README.md", "deny.toml", "package.py", "smoke-update.ps1")]
        for file in [*paths, *sorted((ROOT / "src").rglob("*.rs"))]:
            archive.write(file, (Path("DesktopFeed-source") / file.relative_to(ROOT)).as_posix())
    (destination / "SHA256SUMS.txt").write_text("".join(
        f"{hashlib.sha256(path.read_bytes()).hexdigest()}  {path.name}\n" for path in (exe, portable, source)
    ), encoding="ascii", newline="\n")


if __name__ == "__main__":
    main()

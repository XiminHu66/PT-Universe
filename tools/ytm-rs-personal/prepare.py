"""Check out the pinned ytm-rs source and apply the personal changes."""

import argparse
import subprocess
from pathlib import Path

UPSTREAM = "https://github.com/grapedjuice/ytm-rs.git"
REVISION = "55d2bb2422b820e4654994f9e94fb0c9e856f2cd"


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


if __name__ == "__main__":
    main()

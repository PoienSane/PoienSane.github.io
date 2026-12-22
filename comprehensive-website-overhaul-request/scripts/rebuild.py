"""Rebuild the pinned-source integration package into public/.

Only consume the archive named in DEPLOY.md. All application builds happen in a
fresh temporary tree before public outputs are replaced, so a failed build keeps
previously usable assets intact.
"""
from __future__ import annotations

from pathlib import Path, PurePosixPath
import argparse
import hashlib
import json
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile

BASE = Path(__file__).resolve().parent.parent
PUBLIC = BASE / "public"
BANK = BASE / "bank"
PIN = "ff3c650490fd5e3b0ba921957320b42a7a517abc"
ARCHIVE_SHA256 = "b234c139c74e85c932f7c6ced364931539c6e3dd5de6761081409941f6b05a53"
ROOT_NAME = f"PoienSane.github.io-{PIN}"
MAX_ARCHIVE_BYTES = 8 * 1024**3
MAX_ARCHIVE_FILES = 150_000


def run(directory: Path, *args: str) -> None:
    print(f"[rebuild] ({directory.relative_to(BASE) if directory.is_relative_to(BASE) else directory}) {' '.join(args)}", flush=True)
    subprocess.run(args, cwd=directory, check=True)


def extract_pinned(archive_path: Path, destination: Path) -> Path:
    root = destination / ROOT_NAME
    with zipfile.ZipFile(archive_path) as archive:
        infos = archive.infolist()
        if len(infos) > MAX_ARCHIVE_FILES:
            raise ValueError(f"archive contains too many entries: {len(infos)}")
        total = sum(info.file_size for info in infos)
        if total > MAX_ARCHIVE_BYTES:
            raise ValueError(f"archive expands beyond the {MAX_ARCHIVE_BYTES // 1024**3} GiB safety limit")
        for info in infos:
            relative = PurePosixPath(info.filename)
            if relative.is_absolute() or ".." in relative.parts or not relative.parts or relative.parts[0] != ROOT_NAME:
                raise ValueError(f"unsafe or unexpected archive path: {info.filename!r}")
            mode = info.external_attr >> 16
            if mode & 0o170000 == 0o120000:
                raise ValueError(f"symbolic links are not accepted in source archive: {info.filename!r}")
            target = destination.joinpath(*relative.parts)
            if info.is_dir():
                target.mkdir(parents=True, exist_ok=True)
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            with archive.open(info) as src, target.open("wb") as dst:
                shutil.copyfileobj(src, dst)
    if not root.is_dir():
        raise FileNotFoundError(f"expected pinned source directory {ROOT_NAME}")
    return root


def build(root: Path, staging: Path) -> Path:
    patch = PUBLIC / "source.patch"
    run(root, "git", "apply", "--check", str(patch))
    run(root, "git", "apply", str(patch))
    optimization_patch = PUBLIC / "source-optimizations.patch"
    run(root, "git", "apply", "--check", str(optimization_patch))
    run(root, "git", "apply", str(optimization_patch))

    markdown = staging / "markdown"
    shutil.copytree(root / "markdown", markdown)

    targets = {"apps/chess": "chess", "apps/ocr": "ocr", "lexis-product-engineering-plan": "lexis", "build-supabase-cloud-drive": "pan"}
    for source, target in targets.items():
        app = root / source
        run(app, "npm", "ci")
        run(app, "npm", "run", "build")
        shutil.copytree(app / "dist", staging / target)

    app = root / "apps/physic"
    run(app, "npm", "ci")
    run(app, "npm", "run", "prepare:crawler")
    # Generate the review workbook, but never auto-apply heuristic labels to the question bank.
    run(BASE, sys.executable, str(BASE / "scripts/review.py"), str(root))

    data = app / "public/data"
    manifest_path = data / "questions-manifest.json"
    manifest = json.loads(manifest_path.read_text())
    version = manifest["version"]
    index_path = data / f"questions-index-{version}.json"
    ids = [question["id"] for question in json.loads(index_path.read_text())]
    if len(ids) != 30_005 or len(set(ids)) != len(ids):
        raise ValueError(f"expected 30,005 unique question IDs, got {len(ids)}")

    bank_stage = staging / "bank"
    bank_stage.mkdir()
    (bank_stage / "ids.txt").write_text("\n".join(ids), encoding="utf-8")
    # Preserve the pinned index version and detail links: recommendations are emitted
    # to review.txt for people to assess, not silently written back to production data.

    image_dir = app / "public/img"
    offsets: dict[str, list[int]] = {}
    packs = {}
    try:
        for image in sorted(image_dir.iterdir(), key=lambda item: item.name):
            if not image.is_file():
                continue
            if not re.fullmatch(r"[0-9a-f]{64}\.(?:png|gif|jpe?g|bmp|webp)", image.name):
                raise ValueError(f"unexpected image name in crawler image directory: {image.name}")
            key = image.name[0]
            if key not in packs:
                packs[key] = (bank_stage / f"{key}.dat").open("wb")
            pack = packs[key]
            payload = image.read_bytes()
            offsets[image.name] = [pack.tell(), len(payload)]
            pack.write(payload)
    finally:
        for pack in packs.values():
            pack.close()

    (bank_stage / "offsets.json").write_text(json.dumps(offsets, separators=(",", ":")), encoding="utf-8")
    shutil.rmtree(image_dir)
    shutil.move(data, staging / "physic-data")
    run(app, "npx", "next", "build", "--webpack")
    shutil.copytree(app / "out", staging / "physic")
    shutil.copytree(staging / "physic-data", staging / "physic" / "data")
    shutil.rmtree(staging / "physic-data")
    return staging


def publish(staging: Path) -> None:
    BANK.mkdir(exist_ok=True)
    for name in ("chess", "ocr", "lexis", "pan", "markdown", "physic"):
        destination = PUBLIC / name
        replacement = staging / name
        backup = staging / f"old-{name}"
        if destination.exists():
            destination.rename(backup)
        try:
            shutil.move(str(replacement), str(destination))
        except Exception:
            if backup.exists() and not destination.exists():
                backup.rename(destination)
            raise
        if backup.exists():
            shutil.rmtree(backup)
    for path in BANK.iterdir():
        if path.is_file():
            path.unlink()
    for item in (staging / "bank").iterdir():
        shutil.move(str(item), str(BANK / item.name))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="ZIP of the pinned source commit listed in DEPLOY.md")
    parser.add_argument("--publish", action="store_true", help="replace public app outputs and bank files after all builds pass")
    args = parser.parse_args()
    archive_path = args.archive.resolve()
    if not archive_path.is_file():
        raise FileNotFoundError(archive_path)
    digest_builder = hashlib.sha256()
    with archive_path.open('rb') as source_archive:
        for chunk in iter(lambda: source_archive.read(4 * 1024 * 1024), b''):
            digest_builder.update(chunk)
    digest = digest_builder.hexdigest()
    if digest != ARCHIVE_SHA256:
        raise ValueError(f"pinned source archive SHA-256 mismatch: {digest}")
    with tempfile.TemporaryDirectory(prefix=".poiensane-build-", dir=BASE) as tmp:
        temp = Path(tmp)
        source = extract_pinned(archive_path, temp)
        staging = temp / "staged-public"
        staging.mkdir()
        build(source, staging)
        if args.publish:
            publish(staging)
            print("[rebuild] integration assets and question image bank published", flush=True)
        else:
            print("[rebuild] all builds passed; outputs left staged only (pass --publish to deploy)", flush=True)


if __name__ == "__main__":
    main()

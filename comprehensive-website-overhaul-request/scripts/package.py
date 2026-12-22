"""Create a self-contained, reproducibly ordered deployment/source package."""
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "public/upgrade.zip"
EXCLUDED_PARTS = {"node_modules", ".next", "out", "coverage", "__pycache__", ".pytest_cache", ".git"}
EXCLUDED_FILES = {"upgrade.zip"}


def files_to_package():
    for path in ROOT.rglob("*"):
        if not path.is_file() or EXCLUDED_PARTS.intersection(path.parts) or path.name in EXCLUDED_FILES:
            continue
        if path.name.endswith(".tsbuildinfo") or path.name.startswith(".env") and path.name != ".env.example":
            continue
        if path.is_relative_to(OUTPUT):
            continue
        yield path


def main():
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(OUTPUT, "w", compression=ZIP_DEFLATED, compresslevel=9) as archive:
        for path in sorted(files_to_package(), key=lambda item: item.relative_to(ROOT).as_posix()):
            archive.write(path, path.relative_to(ROOT).as_posix())
    print(f"Created {OUTPUT.relative_to(ROOT)} ({OUTPUT.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()

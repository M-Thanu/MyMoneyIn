"""Validate the operator-supplied artifacts and print reproducibility metadata."""

import argparse
import json
import sys
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))


def main():
    from app.config import ARTIFACT_DIR, DATA_DIR
    from app.services.data_service import DataService
    from app.services.model_service import ModelService, fingerprint

    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--check-archive",
        action="store_true",
        help="Require the original archive and verify exact member bytes",
    )
    args = parser.parse_args()
    if args.check_archive:
        archives = list(ROOT.glob("mymoneyin_artifacts*.zip"))
        if len(archives) != 1:
            parser.error("expected one local model archive")
        with ZipFile(archives[0]) as archive:
            for name in (
                "models.joblib",
                "metadata.json",
                "metrics.csv",
                "requirements.txt",
            ):
                if archive.read(name) != (ARTIFACT_DIR / name).read_bytes():
                    parser.error(f"archive mismatch: {name}")
    expected = json.loads((ARTIFACT_DIR / "SHA256.json").read_text(encoding="utf-8"))
    for name in ("models.joblib", "metadata.json", "metrics.csv", "requirements.txt"):
        if fingerprint(ARTIFACT_DIR / name) != expected.get(name):
            parser.error(f"SHA-256 mismatch: {name}")
    model = ModelService(ARTIFACT_DIR)
    data = DataService(DATA_DIR)
    row = data.eligible.tail(1)
    if row.empty:
        parser.error("no eligible fund observations")
    print(
        json.dumps(
            {
                "sha256": model.hashes,
                "metadata": model.metadata,
                "sample": {
                    task: float(model.evaluate(row, task)[0][0])
                    for task in ("regression", "classification")
                },
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()

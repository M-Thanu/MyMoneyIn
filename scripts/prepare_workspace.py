"""Copy only named archive members, verifying any existing destination."""

from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
DATA_FILES = {
    "processed": "integrated_fund_panel.csv macroeconomic_indicators.csv market_benchmarks.csv",
    "documentation": "data_dictionary.csv macro_data_dictionary.csv source_manifest.csv",
    "research": (
        "README.md FINAL_README.md build.py fund_performance.csv "
        "InvestSense_ML_Dataset.csv training_table.csv model_features.csv "
        "prototype_training.csv fund_features_and_targets.csv"
    ),
}


def copy_once(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        with path.open("xb") as stream:
            stream.write(content)
    except FileExistsError:
        if path.read_bytes() != content:
            raise ValueError(f"Existing file differs: {path.name}") from None


def prepare():
    archives = sorted(ROOT.glob("mymoneyin_artifacts*.zip"))
    if len(archives) != 1:
        raise ValueError("Expected one local model archive")
    with ZipFile(archives[0]) as archive:
        for name in (
            "models.joblib",
            "metadata.json",
            "metrics.csv",
            "requirements.txt",
        ):
            copy_once(ROOT / "artifacts" / name, archive.read(name))
    with ZipFile(ROOT / "InvestSense_Final_Integrated_Package.zip") as archive:
        for folder, names in DATA_FILES.items():
            for name in names.split():
                copy_once(ROOT / "data" / folder / name, archive.read(name))
    name = "MyMoneyIn_ML_Research.ipynb"
    copy_once(ROOT / "notebooks" / name, (ROOT / name).read_bytes())


if __name__ == "__main__":
    prepare()

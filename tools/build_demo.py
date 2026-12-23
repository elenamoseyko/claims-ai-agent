"""Synchronize the published PDF assets after reconciling both projects."""

import argparse
import hashlib
import json
import shutil
from pathlib import Path

import pandas as pd

from src.data_loader import load_claims_data

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "Company_ABC_2018_Claims_and_Enrollment_Data.xlsx"


def verify(layout):
    expected = load_claims_data(SOURCE).set_index(["lob", "month", "provider"])
    count = 0
    for page in layout["pages"]:
        for row in page["rows"]:
            for j, provider in enumerate("ABC"):
                month = pd.to_datetime(row[0], format="%b %Y")
                record = expected.loc[(page["plan"], month, "Provider " + provider)]
                if (
                    record.members != int(row[1].replace(",", ""))
                    or round(record.paid_claims, 2) != float(row[2 + 2 * j].replace(",", ""))
                    or abs(record.pmpm - float(row[3 + 2 * j])) > 0.000050001
                ):
                    raise ValueError("PDF extraction differs from the published aggregate sample")
                count += 1
    if count != 144 or len(expected) != count:
        raise ValueError("Incomplete sample")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--source", type=Path, default=ROOT.parent / "claims-document-ai-pdf-extract" / "docs"
    )
    source = parser.parse_args().source
    verify(json.loads((source / "extracted.json").read_text(encoding="utf-8")))
    target = ROOT / "docs/source"
    target.mkdir(parents=True, exist_ok=True)
    scored = json.loads((source / "quality.json").read_text(encoding="utf-8"))
    expected = json.loads((source / "extracted.json").read_text(encoding="utf-8"))
    if scored["truth"] != expected["pages"][1]["rows"]:
        raise ValueError("Reference fields differ from the verified PPO sample")
    files = ["company-abc.pdf", "ledger.pdf", "matrix.pdf", "scan.pdf", "fax.pdf"]
    if [s["file"] for s in scored["samples"]] != files:
        raise ValueError("Unknown benchmark files")
    for entry in scored["samples"]:
        if hashlib.sha256((source / entry["file"]).read_bytes()).hexdigest() != entry["sha256"]:
            raise ValueError("PDF differs from scored version")
    for name in ["reader.mjs", "extracted.json", "quality.mjs", "quality.json", *files]:
        shutil.copyfile(source / name, target / name)

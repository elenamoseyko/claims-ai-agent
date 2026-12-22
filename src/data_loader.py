"""
src/data_loader.py
==================
Flexible data loader for claims + enrollment files.

Supports two schemas:
  A) LONG format  — one row per (month, lob, provider)
     columns: month | lob | provider | members | paid_claims
  B) WIDE format  — the Company ABC exhibit layout
     parsed from multi-level headers (HMO/POS / PPO / Medicaid / Medicare)

Auto-detects which format is present and normalises to LONG format.
"""

from pathlib import Path

import numpy as np
import pandas as pd

LOB_ALIASES = {
    "hmo": "HMO/POS",
    "hmo/pos": "HMO/POS",
    "hmopos": "HMO/POS",
    "ppo": "PPO",
    "medicaid": "Medicaid",
    "mcd": "Medicaid",
    "medicare": "Medicare",
    "mcr": "Medicare",
}

PROVIDER_ALIASES = {
    "a": "Provider A",
    "provider a": "Provider A",
    "prov a": "Provider A",
    "b": "Provider B",
    "provider b": "Provider B",
    "prov b": "Provider B",
    "c": "Provider C",
    "provider c": "Provider C",
    "prov c": "Provider C",
}


def load_claims_data(file_path: str) -> pd.DataFrame:
    """
    Main entry point.  Returns a normalised LONG-format DataFrame:
        month (datetime) | lob | provider | members | pmpm | paid_claims
    """
    path = Path(file_path)
    if not path.exists():
        raise FileNotFoundError(f"File not found: {file_path}")

    if path.suffix.lower() in (".xlsx", ".xls"):
        return _load_excel(path)
    elif path.suffix.lower() == ".csv":
        return _load_csv(path)
    else:
        raise ValueError(f"Unsupported file type: {path.suffix}")


# ── Excel loader ───────────────────────────────────────────────────────────────
def _load_excel(path: Path) -> pd.DataFrame:
    with pd.ExcelFile(path) as xl:
        sheet_name = _pick_sheet(xl.sheet_names)
        raw = pd.read_excel(xl, sheet_name=sheet_name, header=None)
        if _is_wide_exhibit(raw):
            return _normalise_long(_parse_wide_exhibit(raw))
        return _normalise_long(pd.read_excel(xl, sheet_name=sheet_name))


def _pick_sheet(sheets: list[str]) -> str:
    for s in sheets:
        if "detail" in s.lower():
            return s
    return sheets[0]


def _is_wide_exhibit(raw: pd.DataFrame) -> bool:
    """Detect the multi-level exhibit header pattern."""
    return (
        raw.shape[0] >= 20
        and raw.shape[1] >= 21
        and str(raw.iat[7, 0]).strip().lower() == "month"
        and all(str(raw.iat[7, c]).strip().lower() == "members" for c in (2, 7, 12, 17))
    )


def _parse_wide_exhibit(raw: pd.DataFrame) -> pd.DataFrame:
    """Parse the Company ABC multi-LOB wide exhibit layout."""
    # Column offsets discovered from the actual file:
    # month=col0 | HMO/POS: 2,3,4,5 | PPO: 7,8,9,10 | Medicaid: 12,13,14,15 | Medicare: 17,18,19,20
    OFFSETS = {
        "HMO/POS": 2,
        "PPO": 7,
        "Medicaid": 12,
        "Medicare": 17,
    }
    PROVIDERS = ["Provider A", "Provider B", "Provider C"]

    records = []
    for _, row in raw.iloc[8:20].iterrows():
        raw_month = row.iloc[0]
        if pd.isna(raw_month):
            continue
        month = pd.to_datetime(raw_month)
        for lob, col in OFFSETS.items():
            members = _to_float(row.iloc[col])
            for i, provider in enumerate(PROVIDERS):
                pmpm = _to_float(row.iloc[col + 1 + i])
                records.append(
                    {
                        "month": month,
                        "lob": lob,
                        "provider": provider,
                        "members": members,
                        "pmpm": pmpm,
                    }
                )

    return pd.DataFrame(records)


# ── CSV loader ─────────────────────────────────────────────────────────────────
def _load_csv(path: Path) -> pd.DataFrame:
    df = pd.read_csv(path)
    return _normalise_long(df)


# ── Long-format normaliser ─────────────────────────────────────────────────────
def _normalise_long(df: pd.DataFrame) -> pd.DataFrame:
    """
    Normalise a long-format DataFrame to standard schema.
    Accepts flexible column names (month/date/period, lob/line_of_business, etc.)
    """
    df.columns = [str(c).strip().lower().replace(" ", "_") for c in df.columns]

    # Map common synonyms
    renames = {}
    for col in df.columns:
        if col in ("date", "period", "service_month", "incurred_month"):
            renames[col] = "month"
        elif col in ("line_of_business", "line", "coverage"):
            renames[col] = "lob"
        elif col in ("prov", "prov_name", "provider_name"):
            renames[col] = "provider"
        elif col in ("enrollment", "member_months", "covered_lives"):
            renames[col] = "members"
        elif col in ("claims", "total_claims", "incurred_claims"):
            renames[col] = "paid_claims"
    df = df.rename(columns=renames)

    required = {"month", "lob", "provider", "members"}
    missing = required - set(df.columns)
    if missing:
        raise ValueError(f"Missing columns: {', '.join(sorted(missing))}")
    if not df.columns.is_unique or df.empty:
        raise ValueError("Expected claims records with unique column headers")
    if not {"pmpm", "paid_claims"}.intersection(df.columns):
        raise ValueError("Provide paid_claims or pmpm")

    df["month"] = pd.to_datetime(df["month"], errors="coerce").dt.to_period("M").dt.to_timestamp()
    for col in ("lob", "provider"):
        df[col] = df[col].astype("string").str.strip().replace("", pd.NA)
    if df[list(required)].isna().any().any():
        raise ValueError("Each record needs a valid month, LOB, provider and enrollment")
    df["lob"] = df["lob"].map(_canonicalise_lob)
    df["provider"] = df["provider"].map(_canonicalise_provider)
    if df.duplicated(["month", "lob", "provider"]).any():
        raise ValueError("Expected one record per month, LOB and provider")

    for col in ("members", "paid_claims", "pmpm"):
        if col not in df:
            df[col] = np.nan
        values = pd.to_numeric(df[col], errors="raise").astype(float)
        if np.isinf(values).any():
            raise ValueError(f"Invalid value in {col}")
        df[col] = values
    members = df["members"]
    if members.isna().any() or (members < 0).any() or (members % 1 != 0).any():
        raise ValueError("Enrollment must be a non-negative integer")
    if (df.groupby(["month", "lob"])["members"].nunique() > 1).any():
        raise ValueError("Expected shared enrollment across providers for each month and LOB")
    df["pmpm"] = df["pmpm"].fillna(df["paid_claims"] / members.where(members > 0))
    df["paid_claims"] = df["paid_claims"].fillna(members * df["pmpm"])
    if df["pmpm"].isna().all():
        raise ValueError("No PMPM values provided or calculable")
    return df


# ── Helpers ────────────────────────────────────────────────────────────────────
def _to_float(val) -> float | None:
    try:
        f = float(val)
        return None if pd.isna(f) else f
    except (TypeError, ValueError):
        return None


def _canonicalise_lob(val: str) -> str:
    key = str(val).strip().lower()
    return LOB_ALIASES.get(key, val)


def _canonicalise_provider(val: str) -> str:
    key = str(val).strip().lower()
    return PROVIDER_ALIASES.get(key, val)

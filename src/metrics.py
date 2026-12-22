"""
src/metrics.py
==============
All actuarial / statistical calculations.

Functions:
  calculate_pmpm()        → monthly PMPM per provider across all LOBs
  calculate_summary()     → PMPM by LOB + provider
  membership_by_lob()     → monthly membership by LOB
  detect_anomalies()      → list of dicts describing detected anomalies
"""

import numpy as np
import pandas as pd


# ── Core metrics ───────────────────────────────────────────────────────────────
def _weighted_summary(df: pd.DataFrame, keys: list[str]) -> pd.DataFrame:
    """Use observed PMPMs in the denominator. A reported zero is valid."""
    weight = df["members"].where(df["pmpm"].notna())
    amounts = df.assign(
        weighted=df["pmpm"] * weight,
        weight=weight,
        paid_claims=df.get("paid_claims", df["pmpm"] * weight),
    )
    totals = amounts.groupby(keys)[["weighted", "weight", "members", "paid_claims"]].sum(min_count=1)
    totals["pmpm"] = totals["weighted"] / totals["weight"].where(totals["weight"] > 0)
    return totals.reset_index()


def calculate_pmpm(df: pd.DataFrame) -> pd.DataFrame:
    """Monthly provider PMPM weighted across lines of business."""
    monthly = _weighted_summary(df, ["month", "provider"])
    monthly["month_label"] = monthly["month"].dt.strftime("%b %Y")
    return monthly[["month", "provider", "pmpm", "members", "month_label"]]


def provider_averages(df: pd.DataFrame) -> pd.Series:
    """Weight each provider's observations by member-months over the full period."""
    return _weighted_summary(df, ["provider"]).set_index("provider")["pmpm"]


def calculate_summary(df: pd.DataFrame) -> pd.DataFrame:
    """Period PMPM, member-months and total paid by LOB and provider."""
    summary = _weighted_summary(df, ["lob", "provider"])
    return summary[["lob", "provider", "pmpm", "members", "paid_claims"]].rename(
        columns={"pmpm": "avg_pmpm", "members": "total_members", "paid_claims": "total_paid"}
    )


def membership_by_lob(df: pd.DataFrame) -> pd.DataFrame:
    """Provider rows share a single monthly enrollment count per line of business."""
    groups = df.groupby(["month", "lob"])["members"]
    if groups.nunique().gt(1).any():
        raise ValueError("Conflicting enrollment for a month and line of business")
    result = groups.first().reset_index()
    result["month_label"] = result["month"].dt.strftime("%b %Y")
    return result


def _consecutive_months(group, i):
    return group.loc[i - 1, "month"] + pd.offsets.MonthBegin(1) == group.loc[i, "month"]


# ── Anomaly detection ──────────────────────────────────────────────────────────
def detect_anomalies(
    df: pd.DataFrame, spike_std_thresh: float = 2.0, mom_drop_thresh: float = 0.25
) -> list[dict]:
    """
    Detect anomalies in claims data.  Returns a list of anomaly dicts, each with:
        type, description, month, provider, lob (where applicable), severity
    """
    anomalies = []
    pmpm_df = calculate_pmpm(df)

    for provider, grp in pmpm_df.groupby("provider"):
        grp = grp.sort_values("month").reset_index(drop=True)
        pmpm_vals = grp["pmpm"].values

        # 1. Statistical spike / trough detection (z-score)
        if grp["pmpm"].isna().all():
            continue
        mean, std = np.nanmean(pmpm_vals), np.nanstd(pmpm_vals)
        for i, (_, row) in enumerate(grp.iterrows()):
            z = (row["pmpm"] - mean) / std if std > 0 else 0
            if abs(z) > spike_std_thresh:
                anomalies.append(
                    {
                        "type": "spike" if z > 0 else "trough",
                        "provider": provider,
                        "month": str(row["month"])[:7],
                        "pmpm": round(row["pmpm"], 2),
                        "z_score": round(z, 2),
                        "description": (
                            f"{provider} PMPM of ${row['pmpm']:.2f} in "
                            f"{row['month_label']} is {abs(z):.1f} std devs "
                            f"{'above' if z > 0 else 'below'} the unweighted monthly mean "
                            f"(${mean:.2f})."
                        ),
                        "severity": "high" if abs(z) > 3 else "medium",
                    }
                )

        # 2. Month-over-month drops > threshold
        for i in range(1, len(pmpm_vals)):
            prev, curr = pmpm_vals[i - 1], pmpm_vals[i]
            if prev > 0 and _consecutive_months(grp, i):
                change = (curr - prev) / prev
                if change < -mom_drop_thresh:
                    prev_label = grp.loc[i - 1, "month_label"]
                    curr_label = grp.loc[i, "month_label"]
                    anomalies.append(
                        {
                            "type": "mom_drop",
                            "provider": provider,
                            "month": str(grp.loc[i, "month"])[:7],
                            "pmpm": round(curr, 2),
                            "pct_change": round(change * 100, 1),
                            "description": (
                                f"{provider} PMPM dropped {abs(change) * 100:.1f}% "
                                f"from {prev_label} (${prev:.2f}) to "
                                f"{curr_label} (${curr:.2f})."
                            ),
                            "severity": "high" if abs(change) > 0.4 else "medium",
                        }
                    )

    # 3. December seasonality check (cross-provider)
    dec = pmpm_df[pmpm_df["month"].astype(str).str[5:7] == "12"]
    non_dec = pmpm_df[pmpm_df["month"].astype(str).str[5:7] != "12"]
    if not dec.empty and not non_dec.empty:
        dec_avg = dec["pmpm"].mean()
        non_dec_avg = non_dec["pmpm"].mean()
        if non_dec_avg > 0 and dec_avg < non_dec_avg * 0.8:
            anomalies.append(
                {
                    "type": "december_seasonality",
                    "provider": "ALL",
                    "month": "December",
                    "pmpm": round(dec_avg, 2),
                    "description": (
                        f"Average provider PMPM in December (${dec_avg:.2f}) is "
                        f"{(1 - dec_avg / non_dec_avg) * 100:.1f}% below the "
                        f"non-December average (${non_dec_avg:.2f}). Check payment timing "
                        "and data completeness before drawing conclusions."
                    ),
                    "severity": "high",
                }
            )

    # 4. LOB membership changes > 10%
    membership_df = membership_by_lob(df)
    for lob, grp in membership_df.groupby("lob"):
        grp = grp.sort_values("month").reset_index(drop=True)
        for i in range(1, len(grp)):
            prev, curr = grp.loc[i - 1, "members"], grp.loc[i, "members"]
            if prev > 0 and _consecutive_months(grp, i):
                chg = (curr - prev) / prev
                if abs(chg) > 0.10:
                    anomalies.append(
                        {
                            "type": "membership_shift",
                            "lob": lob,
                            "month": str(grp.loc[i, "month"])[:7],
                            "members": int(curr),
                            "pct_change": round(chg * 100, 1),
                            "description": (
                                f"{lob} membership changed {chg * 100:+.1f}% "
                                f"({int(prev):,} → {int(curr):,}) in "
                                f"{grp.loc[i, 'month_label']}."
                            ),
                            "severity": "medium",
                        }
                    )

    # De-duplicate and sort by severity
    seen = set()
    unique = []
    for a in anomalies:
        key = (a["type"], a.get("provider"), a.get("lob"), a.get("month"))
        if key not in seen:
            seen.add(key)
            unique.append(a)

    severity_order = {"high": 0, "medium": 1, "low": 2}
    return sorted(unique, key=lambda x: severity_order.get(x["severity"], 99))


def portfolio_trend(df: pd.DataFrame) -> pd.DataFrame:
    """Reconcile monthly paid claims for providers sharing enrollment within a plan.

    Only compare consecutive, complete months in a stable provider/plan panel.
    The PMPM component includes any change in mix. These are accounting identities,
    not estimates of avoided cost.
    """
    if df.empty or df.duplicated(["month", "lob", "provider"]).any():
        raise ValueError("Expected unique monthly provider and plan records")
    exposure = membership_by_lob(df).groupby("month")["members"].sum(min_count=1)
    expected = len(df[["lob", "provider"]].drop_duplicates())
    paid = df.groupby("month")["paid_claims"].sum(min_count=expected)
    out = pd.DataFrame({"members": exposure, "paid_claims": paid}).sort_index()
    out["pmpm"] = paid / exposure.where(exposure > 0)
    complete = out["pmpm"].notna()
    gap = out.index.to_period("M").asi8
    adjacent = pd.Series(gap, index=out.index).diff().eq(1)
    compare = adjacent & complete & complete.shift(fill_value=False)
    out["paid_change"] = out.paid_claims.diff().where(compare)
    out["enrollment_effect"] = (out.members.diff() * out.pmpm.shift()).where(compare)
    out["pmpm_effect"] = (out.pmpm.diff() * out.members).where(compare)
    return out.reset_index()

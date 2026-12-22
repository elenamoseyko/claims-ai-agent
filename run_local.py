"""Generate an Excel exhibit and a data-driven Markdown report without an API key."""

import argparse
from pathlib import Path

import pandas as pd
from src.data_loader import load_claims_data
from src.metrics import (
    calculate_pmpm,
    calculate_summary,
    detect_anomalies,
    membership_by_lob,
    provider_averages,
)
from src.report_exporter import export_excel_exhibit


def _money(value):
    return f"${value:,.2f}" if pd.notna(value) else "N/A"


def build_narrative(df, pmpm_df, summary_df, anomalies) -> str:
    monthly = membership_by_lob(df).groupby("month")["members"].sum()
    lines = [
        "# Medical claims and enrollment",
        "",
        f"From {monthly.index.min():%B %Y} to {monthly.index.max():%B %Y}, "
        f"monthly enrollment averaged **{monthly.mean():,.0f}** members "
        f"across {len(monthly)} reported months. It ranged from {monthly.min():,.0f} "
        f"to {monthly.max():,.0f}. Each line of business contributes one count per month.",
        "",
        "## Spending per member per month (PMPM)",
        "",
        "Period averages are weighted by member-months with reported spending. "
        "Missing values are excluded. A reported zero counts toward the average.",
        "",
        "| Provider | Weighted PMPM | Monthly low | Monthly high |",
        "| --- | ---: | ---: | ---: |",
    ]
    for provider, avg in provider_averages(df).items():
        series = pmpm_df.loc[pmpm_df["provider"] == provider, "pmpm"]
        lines.append(f"| {provider} | {_money(avg)} | {_money(series.min())} | {_money(series.max())} |")
    lines += [
        "",
        "## Spending by line of business",
        "",
        "| Line of business | Provider | Weighted PMPM |",
        "| --- | --- | ---: |",
    ]
    for row in summary_df.itertuples():
        lines.append(f"| {row.lob} | {row.provider} | {_money(row.avg_pmpm)} |")
    lines += ["", "## Items to review", ""]
    if anomalies:
        lines += [f"- **{a['severity'].title()}** — {a['description']}" for a in anomalies]
        lines += [
            "",
            "These flags identify changes for review. The data alone cannot establish their causes.",
        ]
    else:
        lines.append("No changes met the review thresholds.")
    return "\n".join(lines) + "\n"


def main():
    parser = argparse.ArgumentParser(description="Agentic Claims Analyst (local mode)")
    parser.add_argument("--input", required=True, help="Path to Excel or CSV claims file")
    parser.add_argument("--output", default="output/exhibit_output.xlsx")
    args = parser.parse_args()

    if (
        Path(args.output).suffix.lower() != ".xlsx"
        or Path(args.input).resolve() == Path(args.output).resolve()
    ):
        parser.error("Choose an .xlsx output separate from the input file")

    print(f"\n📂 Loading data from: {args.input}")
    df = load_claims_data(args.input)
    print(
        f"   ✓ Loaded {len(df)} records | {df['month'].nunique()} months | "
        f"{df['lob'].nunique()} LOBs | {df['provider'].nunique()} providers"
    )

    print("\n📊 Computing PMPM metrics...")
    pmpm_df = calculate_pmpm(df)
    summary_df = calculate_summary(df)
    print(f"   ✓ Metrics computed for {len(pmpm_df)} provider-month combinations")

    print("\n🔍 Detecting anomalies...")
    anomalies = detect_anomalies(df)
    print(
        f"   ✓ Detected {len(anomalies)} anomalies "
        f"({sum(1 for a in anomalies if a['severity'] == 'high')} high severity)"
    )
    for a in anomalies:
        icon = "🔴" if a["severity"] == "high" else "🟡"
        print(f"   {icon} {a['description']}")

    print(f"\n📁 Exporting Excel exhibit to: {args.output}")
    export_excel_exhibit(df, args.output)
    print("   ✓ Excel workbook saved")

    print("\n✍️  Generating narrative report...")
    narrative = build_narrative(df, pmpm_df, summary_df, anomalies)
    report_path = Path(args.output).with_suffix(".md")
    report_path.write_text(narrative, encoding="utf-8")
    print(f"   ✓ Narrative report saved → {report_path}")

    print("\n" + "=" * 60)
    print(narrative)
    print("=" * 60 + "\n")


if __name__ == "__main__":
    main()

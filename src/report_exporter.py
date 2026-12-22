"""
src/report_exporter.py
======================
Generates the final Excel exhibit workbook with:
  - Exhibit 1 – Summary tab (PMPM trend + membership)
  - Exhibit 2 – Detail tab (monthly breakdown by LOB + provider)
  - Embedded charts in each tab
"""

from pathlib import Path

import openpyxl
import pandas as pd
from openpyxl.chart import BarChart, LineChart, Reference
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from .metrics import (
    calculate_pmpm,
    calculate_summary,
    membership_by_lob,
    provider_averages,
)

# ── Colour palette ─────────────────────────────────────────────────────────────
NAVY = "1F3864"
BLUE = "2E75B6"
GREY = "D6E4F0"
WHITE = "FFFFFF"


def export_excel_exhibit(df: pd.DataFrame, output_path: str) -> str:
    """
    Build and save the full Excel exhibit workbook.
    Returns the resolved output path.
    """
    pmpm_df = calculate_pmpm(df)
    summary_df = calculate_summary(df)

    wb = openpyxl.Workbook()

    _build_summary_tab(wb, pmpm_df, df)
    _build_detail_tab(wb, df, summary_df)

    # Remove default empty sheet
    if "Sheet" in wb.sheetnames:
        del wb["Sheet"]

    path = str(Path(output_path).resolve())
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    wb.save(path)
    return path


# ── Exhibit 1 – Summary ────────────────────────────────────────────────────────
def _build_summary_tab(wb, pmpm_df: pd.DataFrame, raw_df: pd.DataFrame):
    ws = wb.create_sheet("Exhibit 1 - Summary")

    providers = sorted(raw_df["provider"].unique())
    # Title block
    _write_title_block(
        ws,
        "Historical Monthly Claims Trend Summary",
        "Monthly enrollment and per-member per-month spending (USD)",
    )

    # ── PMPM table ────────────────────────────────────────────────────────────
    start_row = 6
    headers = ["Month"] + providers
    _write_header_row(ws, start_row, 1, headers, NAVY)

    months_sorted = sorted(pmpm_df["month"].unique())
    for r, month in enumerate(months_sorted, start=start_row + 1):
        label = pd.Timestamp(month).strftime("%b %Y")
        ws.cell(r, 1, label).alignment = Alignment(horizontal="center")
        for c, provider in enumerate(providers, 2):
            val = pmpm_df.loc[(pmpm_df["month"] == month) & (pmpm_df["provider"] == provider), "pmpm"]
            cell = ws.cell(r, c, float(val.iloc[0]) if not val.empty and pd.notna(val.iloc[0]) else None)
            cell.number_format = '"$"#,##0.00'
            cell.alignment = Alignment(horizontal="right")

    # Totals row
    total_row = start_row + len(months_sorted) + 1
    ws.cell(total_row, 1, "Weighted avg").font = Font(bold=True)
    averages = provider_averages(raw_df)
    for c, provider in enumerate(providers, 2):
        avg = averages[provider]
        cell = ws.cell(total_row, c, float(avg) if pd.notna(avg) else None)
        cell.number_format = '"$"#,##0.00'
        cell.font = Font(bold=True)

    _add_table_borders(ws, start_row, 1, total_row, len(headers))

    # ── PMPM line chart ───────────────────────────────────────────────────────
    chart = LineChart()
    chart.title = "Medical PMPM by Provider – All Lines of Business"
    chart.style = 10
    chart.y_axis.title = "PMPM ($)"
    chart.x_axis.title = "Month"
    chart.height = 12
    chart.width = 22

    # Add all provider series at once
    data = Reference(ws, min_col=2, max_col=1 + len(providers), min_row=start_row, max_row=total_row - 1)
    chart.add_data(data, titles_from_data=True)
    cats = Reference(ws, min_col=1, max_col=1, min_row=start_row + 1, max_row=total_row - 1)
    chart.set_categories(cats)

    # ── Membership table ──────────────────────────────────────────────────────
    mbr_start = total_row + 3
    mbr_df = membership_by_lob(raw_df)
    months_sorted2 = sorted(mbr_df["month"].unique())
    lobs = mbr_df["lob"].unique().tolist()

    _write_header_row(ws, mbr_start, 1, ["Month"] + lobs, NAVY)
    for r, month in enumerate(months_sorted2, start=mbr_start + 1):
        label = pd.Timestamp(month).strftime("%b %Y")
        ws.cell(r, 1, label).alignment = Alignment(horizontal="center")
        for c, lob in enumerate(lobs, 2):
            val = mbr_df.loc[(mbr_df["month"] == month) & (mbr_df["lob"] == lob), "members"]
            cell = ws.cell(r, c, int(val.values[0]) if not val.empty else None)
            cell.number_format = "#,##0"
            cell.alignment = Alignment(horizontal="right")

    width = max(len(providers), len(lobs)) + 1
    _set_col_widths(ws, {i: 17 for i in range(1, width + 1)})
    ws.add_chart(chart, f"{get_column_letter(width + 1)}{start_row}")


# ── Exhibit 2 – Detail ─────────────────────────────────────────────────────────
def _build_detail_tab(wb, df: pd.DataFrame, summary_df: pd.DataFrame):
    ws = wb.create_sheet("Exhibit 2 - Detail")

    _write_title_block(
        ws,
        "Detailed Historical Experience Summary by Line of Business",
        "Monthly enrollment and per-member per-month spending (USD)",
    )

    start_row = 6
    providers = sorted(df["provider"].unique())
    lobs = df["lob"].unique().tolist()

    # Sub-headers for each LOB block
    col = 2
    ws.cell(start_row, 1, "Month").font = Font(bold=True, color=WHITE)
    ws.cell(start_row, 1).fill = PatternFill("solid", fgColor=NAVY)

    for lob in lobs:
        ws.merge_cells(
            start_row=start_row, start_column=col, end_row=start_row, end_column=col + len(providers)
        )
        cell = ws.cell(start_row, col, lob)
        cell.font = Font(bold=True, color=WHITE)
        cell.fill = PatternFill("solid", fgColor=BLUE)
        cell.alignment = Alignment(horizontal="center")
        for offset, label in enumerate(["Members"] + providers, 0):
            ws.cell(start_row + 1, col + offset, label).font = Font(bold=True)
            ws.cell(start_row + 1, col + offset).fill = PatternFill("solid", fgColor=GREY)
        col += 1 + len(providers)

    members = membership_by_lob(df).set_index(["month", "lob"])["members"]
    months_sorted = sorted(df["month"].unique())
    for r, month in enumerate(months_sorted, start=start_row + 2):
        label = pd.Timestamp(month).strftime("%b %Y")
        ws.cell(r, 1, label).alignment = Alignment(horizontal="center")
        col = 2
        for lob in lobs:
            sub = df[(df["month"] == month) & (df["lob"] == lob)]
            mbr = members.get((month, lob))
            ws.cell(r, col, int(mbr) if pd.notna(mbr) else None).number_format = "#,##0"
            for offset, provider in enumerate(providers, 1):
                val = sub.loc[sub["provider"] == provider, "pmpm"]
                cell = ws.cell(
                    r,
                    col + offset,
                    float(val.iloc[0]) if not val.empty and pd.notna(val.iloc[0]) else None,
                )
                cell.number_format = '"$"#,##0.00'
            col += 1 + len(providers)

    _set_col_widths(ws, {i: 17 for i in range(1, 2 + (len(providers) + 1) * len(lobs))})

    avg_row = start_row + 2 + len(months_sorted)
    ws.cell(avg_row, 1, "Weighted avg").font = Font(bold=True)
    for i, lob in enumerate(lobs):
        first = 3 + i * (len(providers) + 1)
        avgs = summary_df[summary_df["lob"] == lob].set_index("provider")["avg_pmpm"]
        for c, provider in enumerate(providers, first):
            value = avgs.get(provider)
            if pd.notna(value):
                ws.cell(avg_row, c, float(value)).number_format = '"$"#,##0.00'
        if avgs.dropna().empty:
            continue
        chart = BarChart()
        chart.title = f"{lob} – Weighted PMPM"
        chart.y_axis.title = "PMPM ($)"
        chart.height, chart.width = 9, 13
        chart.legend = None
        last = first + len(providers) - 1
        chart.add_data(Reference(ws, min_col=first, max_col=last, min_row=avg_row), from_rows=True)
        chart.set_categories(Reference(ws, min_col=first, max_col=last, min_row=start_row + 1))
        ws.add_chart(chart, f"{get_column_letter(1 + i * 5)}{avg_row + 2}")


# ── Utility helpers ────────────────────────────────────────────────────────────
def _write_title_block(ws, title: str, subtitle: str):
    ws.merge_cells("A1:H1")
    c = ws["A1"]
    c.value = "Medical Claims Analysis"
    c.font = Font(bold=True, size=14, color=WHITE)
    c.fill = PatternFill("solid", fgColor=NAVY)
    c.alignment = Alignment(horizontal="center")

    ws.merge_cells("A2:H2")
    c = ws["A2"]
    c.value = title
    c.font = Font(bold=True, size=12, color=WHITE)
    c.fill = PatternFill("solid", fgColor=BLUE)
    c.alignment = Alignment(horizontal="center")

    ws.merge_cells("A3:H3")
    c = ws["A3"]
    c.value = subtitle
    c.font = Font(italic=True, size=10)
    c.alignment = Alignment(horizontal="center")

    ws.row_dimensions[1].height = 22
    ws.row_dimensions[2].height = 20


def _write_header_row(ws, row: int, start_col: int, headers: list, bg: str):
    for c, h in enumerate(headers, start_col):
        cell = ws.cell(row, c, h)
        cell.font = Font(bold=True, color=WHITE)
        cell.fill = PatternFill("solid", fgColor=bg)
        cell.alignment = Alignment(horizontal="center")


def _add_table_borders(ws, min_row, min_col, max_row, num_cols):
    thin = Side(style="thin")
    for r in range(min_row, max_row + 1):
        for c in range(min_col, min_col + num_cols):
            ws.cell(r, c).border = Border(left=thin, right=thin, top=thin, bottom=thin)


def _set_col_widths(ws, widths: dict):
    for col_idx, width in widths.items():
        ws.column_dimensions[get_column_letter(col_idx)].width = width

"""Regression tests for reporting and the real LangGraph tool loop."""

import json
import os
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock, patch

import pandas as pd
from openpyxl import load_workbook
from run_local import build_narrative
from src.data_loader import load_claims_data
from src.metrics import (
    calculate_pmpm,
    calculate_summary,
    detect_anomalies,
    membership_by_lob,
    provider_averages,
)
from src.report_exporter import export_excel_exhibit

SAMPLE = Path(__file__).resolve().parents[1] / "Company_ABC_2018_Claims_and_Enrollment_Data.xlsx"


class ClaimsTest(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        self.output = self.folder / "results" / "report.xlsx"

    def test_sample_counts_enrollment_once_and_preserves_zero(self):
        df = load_claims_data(SAMPLE)
        enrollment = membership_by_lob(df)
        self.assertEqual(len(df), 144)
        self.assertEqual(len(enrollment), 48)
        self.assertEqual(enrollment.members.sum(), 1171448)
        self.assertEqual(enrollment.groupby("month").members.sum().iloc[0], 99097)
        self.assertEqual(df.paid_claims.eq(0).sum(), 9)
        self.assertAlmostEqual(provider_averages(df)["Provider A"], 22.5370769)
        text = build_narrative(df, calculate_pmpm(df), calculate_summary(df), detect_anomalies(df))
        self.assertIn("97,621", text)
        export_excel_exhibit(df, self.output)
        wb = load_workbook(self.output)
        self.assertEqual(wb.worksheets[1]["B8"].value, 47226)
        self.assertEqual(wb.worksheets[1]["Q8"].value, 0)
        self.assertAlmostEqual(wb.worksheets[0]["B19"].value, 22.5370769)
        self.assertEqual(len(wb.worksheets[1]._charts), 4)
        self.assertTrue(all(chart.series for chart in wb.worksheets[1]._charts))
        wb.close()

    def test_custom_csv_uses_weighted_period_average_and_dynamic_labels(self):
        path = self.folder / "input.csv"
        path.write_text(
            "date,line,provider,enrollment,claims\n"
            "2025-01-01,PPO,North,10,0\n"
            "2025-02-01,PPO,North,30,120\n",
            encoding="utf-8",
        )
        df = load_claims_data(path)
        self.assertEqual(provider_averages(df)["North"], 3)
        report = build_narrative(df, calculate_pmpm(df), calculate_summary(df), [])
        self.assertIn("North", report)
        self.assertNotIn("Provider A", report)
        export_excel_exhibit(df, self.output)
        wb = load_workbook(self.output)
        self.assertEqual(wb.active["B6"].value, "North")
        self.assertEqual(wb.active["B7"].value, 0)
        self.assertEqual(wb.active["B9"].value, 3)
        wb.close()

    def test_long_excel_is_not_mistaken_for_wide_exhibit(self):
        path = self.folder / "long.xlsx"
        pd.DataFrame(
            {
                "month": ["2025-01-01"] * 3,
                "lob": ["HMO", "PPO", "Medicaid"],
                "provider": ["Network"] * 3,
                "members": [10, 90, 30],
                "pmpm": [4, None, 0],
            }
        ).to_excel(path, index=False)
        df = load_claims_data(path)
        self.assertEqual(calculate_pmpm(df).pmpm.iloc[0], 1.0)
        self.assertEqual(df.paid_claims.iloc[-1], 0)

    def test_rejects_ambiguous_enrollment_and_duplicates(self):
        path = self.folder / "bad.csv"
        for provider in ["A", "B"]:
            path.write_text(
                "month,lob,provider,members,pmpm\n"
                "2025-01-01,PPO,A,10,1\n"
                f"2025-01-01,PPO,{provider},20,2\n",
                encoding="utf-8",
            )
            with self.assertRaises(ValueError):
                load_claims_data(path)

    def test_langgraph_keeps_history_and_writes_both_files(self):
        from langchain_core.messages import AIMessage
        from src.agent import run_agent

        model = Mock()
        invoke = model.bind_tools.return_value.invoke
        invoke.side_effect = [
            AIMessage(content="", tool_calls=[{"name": "compute_pmpm_metrics", "args": {}, "id": "m"}]),
            AIMessage(
                content="", tool_calls=[{"name": "detect_spending_anomalies", "args": {}, "id": "a"}]
            ),
            AIMessage(content=[{"type": "text", "text": "Summary from the tool results."}]),
        ]
        with patch.dict(
            os.environ, {"ANTHROPIC_API_KEY": "offline-test", "ANTHROPIC_MODEL": "test-model"}
        ):
            with patch("src.agent.ChatAnthropic", return_value=model) as factory:
                result = run_agent(str(SAMPLE), str(self.output))
                self.assertEqual(factory.call_args.kwargs["model"], "test-model")
        messages = invoke.call_args.args[0]
        self.assertEqual([m.type for m in messages], ["system", "human", "ai", "tool", "ai", "tool"])
        metrics = json.loads(messages[3].content)
        self.assertEqual(metrics["period_averages"]["Provider A"], 22.54)
        self.assertEqual(metrics["member_months"], 1171448)
        self.assertEqual(result, "Summary from the tool results.")
        self.assertIn(result, self.output.with_suffix(".md").read_text(encoding="utf-8"))
        self.assertTrue(self.output.exists())

    def test_no_report_without_tool_results(self):
        from langchain_core.messages import AIMessage
        from src.agent import run_agent

        model = Mock()
        model.bind_tools.return_value.invoke.return_value = AIMessage(content="No analysis")
        with self.assertRaisesRegex(ValueError, "data checks"):
            run_agent(str(SAMPLE), str(self.output), model=model)
        self.assertFalse(self.output.exists())

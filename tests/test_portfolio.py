"""Reconcile the demo with the published workbook and the Python tools."""

import json
import unittest

from src.data_loader import load_claims_data
from src.metrics import detect_anomalies, portfolio_trend
from tools.build_demo import ROOT, SOURCE, verify


class PortfolioTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = load_claims_data(SOURCE)

    def test_verified_pdf_and_monthly_totals(self):
        verify(json.loads((ROOT / "docs/source/extracted.json").read_text()))
        t = portfolio_trend(self.data)
        self.assertEqual(t.members.sum(), 1171448)
        self.assertAlmostEqual(t.paid_claims.sum(), 29658906.52, 4)
        self.assertAlmostEqual(t.pmpm.iloc[-1], 1356032.39 / 95077)
        self.assertAlmostEqual(t.paid_change.iloc[-1], -792542.96, 3)
        self.assertLess((t.paid_change - t.enrollment_effect - t.pmpm_effect).abs().max(), 1e-6)
        self.assertEqual(len(detect_anomalies(self.data)), 9)

    def test_no_bridge_for_gaps_or_incomplete_provider_data(self):
        without_december_row = portfolio_trend(self.data.iloc[:-1])
        self.assertTrue(without_december_row.pmpm.isna().iloc[-1])
        self.assertTrue(without_december_row.paid_change.isna().iloc[-1])
        missing_month = portfolio_trend(self.data[self.data.month.dt.month != 11])
        self.assertTrue(missing_month.enrollment_effect.isna().iloc[-1])

    def test_one_provider_matches_the_agent(self):
        t = portfolio_trend(self.data[self.data.provider == "Provider B"])
        self.assertAlmostEqual(t.pmpm.iloc[-1] / t.pmpm.iloc[-2] - 1, -0.49581217)
        self.assertEqual(t.members.sum(), 1171448)

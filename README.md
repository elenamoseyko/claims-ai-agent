# Claims AI Agent

**[Open Healthcare Claims Intelligence](https://elenamoseyko.github.io/claims-ai-agent/)** · [Investigate December](https://elenamoseyko.github.io/claims-ai-agent/#anomalies) · [Start with the PDF](https://elenamoseyko.github.io/claims-ai-agent/#document)

**Did medical spending fall, or is the December payment file incomplete?** This project helps an analyst test the evidence before reporting savings. The [Document AI repository](https://github.com/elenamoseyko/claims-document-ai-pdf-extract) supplies a synthetic PDF, an independent extraction and a browser reader. This repository hosts the shared application and implements the actuarial calculations, exception rules and optional LangGraph analyst.

## The December investigation

For the 2018 Company ABC example, average provider PMPM in December was **45.7% lower** than in January–November. Here PMPM means paid claims per member per month. The comparison first weights each provider's monthly rate by enrollment across plans, then gives each provider-month equal weight. The 33 earlier observations average $8.76. December's three average $4.75.

| Question | Calculation | Finding |
| --- | --- | ---: |
| How much did the average provider rate change? | December vs. January–November | −45.7% |
| How much did portfolio PMPM change? | December vs. November, with enrollment counted once per plan | −36.5% |
| What was the change in paid claims? | December minus November | −$792,542.96 |
| How much reflects enrollment? | Change in members × November PMPM | −$13,049.85 |
| How much reflects PMPM, including mix? | December members × change in PMPM | −$779,493.11 |

All expected rows are present. Payment cutoffs, claims run-out and later adjustments are unknown. Ask for a paid-through date and a refreshed extract before treating the decline as savings. Neither the flags nor the spending breakdown establish the cause.

## Try the six-step demo

No setup, API key, login or document upload is required.

| Section | What to do |
| --- | --- |
| [Document Processing](https://elenamoseyko.github.io/claims-ai-agent/#document) | Open the four-page PDF and match a printed row to the three provider observations. |
| [Data Validation](https://elenamoseyko.github.io/claims-ai-agent/#validation) | Correct a decimal shift, a missing count and a transposition. The last error is small enough to pass a 5% check. |
| [Claims Dashboard](https://elenamoseyko.github.io/claims-ai-agent/#dashboard) | Filter by plan or provider. Select a month to separate payment changes into enrollment and rate effects. |
| [Anomaly Detection](https://elenamoseyko.github.io/claims-ai-agent/#anomalies) | Change thresholds, inspect the rule behind each flag and choose a follow-up for the payment cutoff. |
| [AI Insights](https://elenamoseyko.github.io/claims-ai-agent/#insights) | Compare executive and actuarial drafts and open the supporting evidence. |
| [Export](https://elenamoseyko.github.io/claims-ai-agent/#export) | Download the selected scope as a six-sheet Excel workbook or structured JSON, including thresholds and review history. |

The application starts with the verified reference. Opening validation creates a draft with three deliberate errors. While review is pending, the dashboard shows the verified reference and downloads are paused. Confirmed corrections must match the original PDF. Refreshing the page clears the exercise.

The browser computes metrics locally and combines them with prewritten analysis. It makes no live model calls. In the optional Python workflow, Claude uses two read-only tools. Python checks that both tools ran before releasing a draft for human review.

[Read the offline report](output/exhibit_output.md) · [Download the original Excel exhibit](output/exhibit_output.xlsx) · [Inspect the calculations](src/metrics.py)

## Run the Python report

Use Python 3.11 or newer in a virtual environment. The sample runs without an API key.

```bash
git clone https://github.com/elenamoseyko/claims-ai-agent.git
cd claims-ai-agent
python -m pip install -r requirements-local.txt
python run_local.py --input Company_ABC_2018_Claims_and_Enrollment_Data.xlsx
```

The demo writes `output/exhibit_output.xlsx` and `output/exhibit_output.md`. The Company ABC workbook contains 12 months, four lines of business and three providers. The 144 spending observations represent 48 monthly enrollment counts. Average monthly enrollment is **97,621**.

## How the numbers work

The loader accepts the included wide Excel layout or a long CSV or Excel table. Supply one row per month, line of business and provider, with either `paid_claims` or `pmpm`.

```csv
month,lob,provider,members,paid_claims
2025-01-01,PPO,Provider A,100,250
2025-01-01,PPO,Provider B,100,0
```

- Each provider uses the same enrollment for a given month and line of business. The example above counts 100 members. Conflicting enrollment or duplicate keys stop the analysis.
- PMPM is paid claims divided by enrollment. Period averages use member-month weights. A zero counts as observed spending. Missing PMPM values carry no weight.
- Review flags include spending outliers, monthly PMPM declines over 25% and enrollment changes over 10%. A flag alone cannot explain the cause.

## Optional LangGraph analysis

Set `ANTHROPIC_API_KEY` in your environment. Set `ANTHROPIC_MODEL` to override the default `claude-sonnet-5-5`. This mode sends aggregate metrics, labels and anomaly results to Anthropic and can incur charges. Use approved demo data only.

```bash
python -m pip install -r requirements.txt
python -m src.agent --input Company_ABC_2018_Claims_and_Enrollment_Data.xlsx --output output/agent.xlsx
```

The model can call two read-only tools for metrics and anomalies. The application controls the input file and writes the workbook and Markdown report after both tools succeed.

## Tests

Install the full requirements above, then run the offline suite. Tests exercise the LangGraph tool loop with simulated model responses.

```bash
python -m unittest discover -s tests -v
```

## Verify the browser experience

Run `node --test tests/demo.mjs` with Node 20+ to check all 20 plan/provider combinations, the December comparison, threshold changes and the export gate. To serve locally, run `python -m http.server 8000 --directory docs --bind 127.0.0.1` and open [localhost](http://127.0.0.1:8000).

The deployment includes a versioned copy of the three [source assets](docs/source/) so the demo works without cross-site dependencies. When refreshing them, check out [Claims Document AI](https://github.com/elenamoseyko/claims-document-ai-pdf-extract) next to this project and run `python -m tools.build_demo`. The script reconciles every printed payment and member count against the local sample before copying the PDF, reader and table snapshot.

The dataset is illustrative. The analysis assumes additive provider payments within the same plan enrollment. A real deployment would need source access controls, checks for late payments and independent review of the draft.

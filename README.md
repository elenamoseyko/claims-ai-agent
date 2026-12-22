# Claims AI Agent

Review medical spending and enrollment by provider and line of business. Python calculates per-member per-month (PMPM) costs, flags unusual changes and builds the Excel workbook. An optional LangGraph agent uses those results to draft a narrative for analyst review.

[Read the sample report](output/exhibit_output.md) · [Download the Excel exhibit](output/exhibit_output.xlsx)

## Run the local demo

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

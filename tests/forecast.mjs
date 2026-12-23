import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { toRecords, plans, providers } from "../docs/source/reader.mjs"
import { analyze } from "../docs/model.mjs"
import { simulate, backtest, syntheticHistory, initialForecast } from "../docs/forecast.mjs"
import { planning } from "../docs/planning.mjs"
import { report, workbook } from "../docs/export.mjs"

const rows = toRecords(
  JSON.parse(readFileSync(new URL("../docs/source/extracted.json", import.meta.url))).pages,
)
const all = analyze(rows)
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-5, a + " ≠ " + b)
test("Reference uses prior payments and exposure only. Cash rolls forward once.", () => {
  const p = simulate(all.series)
  near(p.observed, 1356032.39)
  near(p.benchmark, 2337450.3345817)
  near(p.implied, 0.419866865217)
  near(p.adjusted, 1695040.4875)
  near(p.adjustedRate, p.adjusted / 95077)
  near(p.q1Cash, p.recurring + p.delayed)
  near(p.months[0].cash, p.months[0].recurring + p.delayed)
  const q = simulate(all.series, { lag: 0, growth: 0, enrollment: 0 })
  near(q.q1Cash, 3 * p.benchmark)
  near(q.difference, -981417.9445817)
  assert.equal(all.series[11].paid, p.observed)
})
test("Scenario scope, exports, unknown payment tails and invalid inputs", () => {
  for (const plan of ["All", ...plans])
    for (const provider of ["All", ...providers]) {
      const d = analyze(rows, plan, provider)
      const s = { queue: [], forecast: { lag: 60, growth: 20, enrollment: -10 }, plan, provider }
      const out = report(d, s)
      assert.equal(out.scenario.inputs.lag, 60)
      assert.equal(out.backtest.points.length, 24)
      assert.ok(workbook(out).length > 1000)
      assert.doesNotMatch(planning(s, d), /NaN|undefined|Infinity/)
      if (!d.series.at(-1).paid) assert.equal(out.scenario.q1Cash, null)
    }
  for (const lag of [-1, Infinity, NaN, 61, 100])
    assert.throws(() => simulate(all.series, { ...initialForecast, lag }))
  assert.throws(() => simulate(all.series.slice(1)))
})
test("Each one-month forecast excludes the target and all future observations", () => {
  const h = syntheticHistory(),
    b = backtest()
  assert.equal(h.length, 60)
  assert.ok(b.seasonal.mae > 0)
  assert.ok(b.seasonal.mae < b.trailing.mae)
  for (let i = 0; i < 24; i++) {
    const alt = h.map((r, k) => (k < i + 36 ? r : { ...r, paid: r.paid * 2 }))
    const y = backtest(alt).points[i]
    assert.equal(y.seasonal, b.points[i].seasonal)
    assert.equal(y.trailing, b.points[i].trailing)
    assert.notEqual(y.actual, b.points[i].actual)
  }
})

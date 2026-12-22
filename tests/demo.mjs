import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { readSample, toRecords, plans, providers } from "../docs/source/reader.mjs"
import { analyze, bridge, defaults, reviewCases, reconcile, reviewedRecords } from "../docs/model.mjs"
import { workbook, report } from "../docs/export.mjs"
import { documentPage, validation, downloadPage } from "../docs/review.mjs"
import { dashboard, insights, anomalies } from "../docs/ui.mjs"
const read = (n) => readFileSync(new URL("../docs/source/" + n, import.meta.url))
const pages = readSample(read("company-abc.pdf"), JSON.parse(read("extracted.json")))
const rows = toRecords(pages),
  d = analyze(rows)
const config = {
  queue: [],
  technical: false,
  timing: "Timing unverified",
  plan: "All",
  provider: "All",
  month: 11,
  page: 0,
  metric: "pmpm",
  item: 0,
  breakdown: "plan",
}
const near = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 0.000001, actual + " != " + expected)

test("Matches the Python report and distinguishes provider mean from portfolio PMPM", () => {
  assert.equal(d.rows.length, 144)
  assert.equal(d.paid, 29658906.52)
  assert.equal(d.members, 1171448)
  near(d.pmpm, 25.3181588257)
  near(d.december, 4.754155018213308)
  near(d.prior, 8.760904375354517)
  near(d.gap, -0.45734426327)
  assert.equal(d.flags.length, 9)
  assert.equal(d.flags.filter((f) => f.severity === "High").length, 3)
  near(bridge(d.series, 11).delta, -0.365012317489)
  assert.equal(d.series[11].members, 95077)
  assert.equal(d.series[11].paid, 1356032.39)
})
test("All provider and plan filters reconcile, including reported zeros", () => {
  for (const plan of ["All", ...plans])
    for (const provider of ["All", ...providers]) {
      const out = analyze(rows, plan, provider)
      assert.equal(out.members, analyze(rows, plan).members)
      near(
        out.paid,
        out.series.reduce((sum, m) => sum + m.paid, 0),
      )
      assert.equal(bridge(out.series, 0), null)
      for (let i = 1; i < 12; i++) {
        const b = bridge(out.series, i)
        near(b.paid, b.enrollment + b.rate)
      }
      const detail = report(out, config)
      assert.equal(detail.records.length, out.rows.length)
      assert.equal(detail.flags.length, out.flags.length)
      assert.ok(!JSON.stringify(detail).includes("NaN"))
    }
  assert.equal(analyze(rows, "Medicare", "Provider C").series[11].pmpm, 0)
  assert.throws(() => analyze(rows.slice(1)))
  const copy = structuredClone(rows)
  copy[1].members++
  assert.throws(() => analyze(copy), /Conflicting/)
})
test("Raising thresholds removes alerts without changing underlying totals", () => {
  const strict = analyze(rows, "All", "All", { drop: 80, z: 3.5, gap: 80 })
  assert.equal(strict.flags.length, 2)
  assert.ok(strict.flags.every((f) => f.kind === "Enrollment shift"))
  assert.equal(strict.paid, d.paid)
  const relaxed = analyze(rows, "All", "All", { ...defaults, drop: 5 })
  assert.ok(relaxed.flags.length > d.flags.length)
})
test("Draft is blocked until all seeded faults are corrected, then audit the changes", () => {
  const q = reviewCases(pages),
    s = { ...config, queue: q }
  for (const it of q) {
    for (const bad of [it.wrong, "", "26,627.681", "abc", "Infinity", "1e5"])
      assert.equal(reconcile(it, bad), false)
    assert.throws(() => report(d, s))
    assert.throws(() => reviewedRecords(pages, q))
    assert.ok(reconcile(it, it.source))
    it.value = it.source.replaceAll(",", "")
    it.fixed = true
  }
  assert.deepEqual(reviewedRecords(pages, q), rows)
  const result = report(d, s)
  assert.equal(result.review.fields.length, 3)
  assert.equal(result.review.fields[0].confirmed, 26627.68)
  assert.equal(result.review.fields[1].draft, null)
  assert.equal(result.review.fields[2].confirmed, 8732.67)
  assert.deepEqual([...workbook(result).slice(0, 4)], [80, 75, 3, 4])
})
test("All six sections render from each of the 20 possible filter combinations", () => {
  for (const plan of ["All", ...plans])
    for (const provider of ["All", ...providers]) {
      const s = { ...config, plan, provider, queue: reviewCases(pages) }
      const out = analyze(rows, plan, provider)
      for (const view of [documentPage, validation, dashboard, insights, anomalies, downloadPage]) {
        const html = view(s, out, pages)
        assert.match(html, /<h1/)
        assert.doesNotMatch(html, /undefined|NaN|Infinity|\$\{/)
      }
    }
})

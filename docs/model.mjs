import { months, plans, providers, number, toRecords } from "./source/reader.mjs"

export const cash = (x, d = 2) =>
  x == null
    ? "—"
    : new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        minimumFractionDigits: d,
        maximumFractionDigits: d,
      }).format(x)
export const count = (x) => x.toLocaleString("en-US", { maximumFractionDigits: 0 })
export const percent = (x) => (x == null ? "—" : (100 * x).toFixed(1) + "%")
export const signed = (x) => (x == null ? "—" : (x > 0 ? "+" : "") + percent(x))
export const change = (now, prev) => (prev > 0 ? now / prev - 1 : null)
export const defaults = { drop: 25, z: 2, gap: 20 }
export const scenarios = [
  {
    p: 1,
    m: 11,
    c: 4,
    wrong: "266276.80",
    title: "Decimal shifted",
    label: "Provider B paid",
    note: "Reconcile the payment with enrollment × printed PMPM.",
  },
  {
    p: 2,
    m: 9,
    c: 1,
    wrong: "",
    title: "Enrollment missing",
    label: "Members",
    note: "One count supplies the denominator for all three providers.",
  },
  {
    p: 3,
    m: 10,
    c: 2,
    wrong: "8372.67",
    title: "Digits transposed",
    label: "Provider A paid",
    note: "The difference is below 5%. Comparing with the printed cell still catches it.",
  },
]
export function reviewCases(pages) {
  return scenarios.map((issue) => ({
    ...issue,
    source: pages[issue.p].rows[issue.m][issue.c],
    fixed: false,
  }))
}
export function reconcile(issue, raw) {
  const input = String(raw).trim()
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(input)) return false
  if (issue.c === 1 && !Number.isInteger(number(input))) return false
  return number(input) === number(issue.source)
}
export function reviewedRecords(pages, log) {
  const copy = structuredClone(pages)
  for (const item of log) {
    if (!item.fixed || !reconcile(item, item.value)) throw Error("Pending review")
    copy[item.p].rows[item.m][item.c] = number(item.value).toFixed(item.c === 1 ? 0 : 2)
  }
  return toRecords(copy)
}
const sum = (rows, fn) => rows.reduce((s, r) => s + fn(r), 0)
const avg = (values) => values.reduce((s, x) => s + x, 0) / values.length
function aggregate(rows) {
  const exposure = new Map(),
    keys = new Set()
  for (const r of rows) {
    const id = r.month + "|" + r.lob
    if (exposure.has(id) && exposure.get(id) !== r.members) throw Error("Conflicting enrollment")
    const k = id + "|" + r.provider
    if (keys.has(k)) throw Error("Duplicate payment")
    if (!(r.members > 0) || !Number.isSafeInteger(r.paidCents)) throw Error("Incomplete row")
    keys.add(k)
    exposure.set(id, r.members)
  }
  const members = sum([...exposure.values()], (v) => v)
  const paid = sum(rows, (r) => r.paidCents) / 100
  return { members, paid, pmpm: members ? paid / members : null }
}
function monthly(rows) {
  return months.map((name, i) => {
    const month = "2018-" + String(i + 1).padStart(2, "0")
    const values = aggregate(rows.filter((r) => r.month === month))
    if (!values.members) throw Error("Incomplete monthly series")
    return { month, name, ...values }
  })
}
export function bridge(series, i) {
  const current = series[i],
    prev = series[i - 1]
  if (!prev) return null
  const enrollment = (current.members - prev.members) * prev.pmpm
  const rate = (current.pmpm - prev.pmpm) * current.members
  return { enrollment, rate, paid: current.paid - prev.paid, delta: change(current.pmpm, prev.pmpm) }
}
export function analyze(all, plan = "All", provider = "All", limits = defaults) {
  const selectedPlans = plan === "All" ? plans : [plan],
    selectedProviders = provider === "All" ? providers : [provider]
  const rows = all.filter((r) => selectedPlans.includes(r.lob) && selectedProviders.includes(r.provider))
  if (rows.length !== selectedPlans.length * selectedProviders.length * 12)
    throw Error("Missing observations")
  if (Object.keys(defaults).some((k) => !Number.isFinite(limits[k]) || limits[k] < 0))
    throw Error("Invalid threshold")
  const series = monthly(rows)
  const flags = []
  function add(kind, group, idx, high, metric, detail, action) {
    flags.push({
      kind,
      group,
      idx,
      month: series[idx].month,
      severity: high ? "High" : "Medium",
      metric,
      detail,
      action,
    })
  }
  const byProvider = selectedProviders.map((name) => {
    const subset = rows.filter((r) => r.provider === name)
    const points = monthly(subset)
    const values = points.map((v) => v.pmpm)
    const mean = avg(values),
      std = Math.sqrt(avg(values.map((x) => (x - mean) ** 2)))
    values.forEach((v, i) => {
      const z = std > 0 ? (v - mean) / std : 0
      if (Math.abs(z) > limits.z)
        add(
          z > 0 ? "PMPM spike" : "PMPM trough",
          name,
          i,
          Math.abs(z) > 3,
          z.toFixed(2) + " σ",
          `${cash(v)} versus a monthly mean of ${cash(mean)}. The population standard deviation is ${cash(std)}.`,
          "Compare billing volume, mix and adjustment timing with other months.",
        )
      const delta = change(v, values[i - 1])
      if (delta != null && delta < -limits.drop / 100)
        add(
          "Monthly drop",
          name,
          i,
          delta < -0.4,
          signed(delta),
          `PMPM fell from ${cash(values[i - 1])} in ${months[i - 1]} to ${cash(v)} in ${months[i]}.`,
          "Check payment batches and missing submissions before reporting a cost reduction.",
        )
    })
    return { name, points, ...aggregate(subset) }
  })
  const december = avg(byProvider.map((d) => d.points[11].pmpm))
  const prior = avg(byProvider.flatMap((d) => d.points.slice(0, 11).map((r) => r.pmpm)))
  const gap = change(december, prior)
  if (gap != null && gap < -limits.gap / 100)
    add(
      "December comparison",
      provider === "All" ? "All providers" : provider,
      11,
      true,
      signed(gap),
      `Average provider PMPM was ${cash(december)} in December and ${cash(prior)} in January–November. Each provider-month carries equal weight.`,
      "Verify expected rows and request the paid-through date and subsequent payment batches.",
    )
  const byPlan = selectedPlans.map((name) => {
    const subset = rows.filter((r) => r.lob === name)
    const points = monthly(subset)
    points.forEach(({ members }, i) => {
      if (!i) return
      const previous = points[i - 1].members
      const delta = change(members, previous)
      if (Math.abs(delta) > 0.1)
        add(
          "Enrollment shift",
          name,
          i,
          false,
          signed(delta),
          `Enrollment changed from ${count(previous)} to ${count(members)} in ${months[i]}.`,
          "Reconcile eligibility additions and terminations to the roster.",
        )
    })
    return { name, points, ...aggregate(subset) }
  })
  flags.sort(
    (a, b) =>
      Number(b.severity === "High") - Number(a.severity === "High") ||
      Number(b.kind === "December comparison") - Number(a.kind === "December comparison") ||
      b.idx - a.idx,
  )
  return {
    rows,
    plan,
    provider,
    limits: { ...limits },
    series,
    byProvider,
    byPlan,
    flags,
    december,
    prior,
    gap,
    ...aggregate(rows),
  }
}

export function brief(d, technical = false) {
  const b = bridge(d.series, 11),
    dec = d.series[11]
  const findings = [
    `The selected book recorded ${cash(d.paid)} in paid claims across ${count(d.members)} member-months, or ${cash(d.pmpm)} per member per month.`,
    d.gap == null
      ? "The January–November baseline is zero, so a percentage change is undefined."
      : `Average provider PMPM in December was ${cash(d.december)}, ${signed(d.gap)} versus ${cash(d.prior)} in January–November. ${d.flags.length} review flags met the current rules.`,
    `December payments changed by ${cash(b.paid)} from November. At November’s PMPM, the enrollment change accounts for ${cash(b.enrollment)}. The remaining ${cash(b.rate)} reflects the PMPM change, including mix.`,
  ]
  if (technical)
    findings.push(
      `The December portfolio rate is ${cash(dec.paid)} divided by ${count(dec.members)} members, or ${cash(dec.pmpm)}. The December comparison instead averages monthly provider rates equally. Its baseline contains ${d.byProvider.length * 11} observations.`,
      `The sample contains ${d.rows.length} spending rows and ${d.byPlan.length * 12} distinct enrollment counts in this view. ${d.rows.filter((r) => r.paidCents === 0).length} zero payments were retained.${d.flags.length ? " Highest review priority is " + d.flags[0].kind.toLowerCase() + " (" + d.flags[0].group + ")." : ""}`,
    )
  findings.push(
    "The report has no payment cutoff or subsequent adjustments. Ask for the final payment batch and a refreshed extract before attributing changes to lower utilization or savings.",
  )
  return findings
}

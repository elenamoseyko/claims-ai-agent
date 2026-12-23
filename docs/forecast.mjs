export const initialForecast = Object.freeze({ lag: 20, growth: 4, enrollment: 0 })
const total = (series, field) => series.reduce((s, x) => s + x[field], 0)
const rate = (series) => total(series, "paid") / total(series, "members")

// Keep the observed cash ledger separate from a hypothetical payment tail.
export function simulate(series, inputs = initialForecast) {
  const { lag, growth, enrollment } = inputs
  for (const [x, min, max] of [
    [lag, 0, 60],
    [growth, -10, 20],
    [enrollment, -10, 10],
  ]) {
    if (!Number.isFinite(x) || x < min || x > max) throw RangeError("Invalid scenario")
  }
  if (
    series.length !== 12 ||
    series.some(
      (r, i) =>
        r.month !== "2018-" + String(i + 1).padStart(2, "0") ||
        !(r.members > 0 && r.paid >= 0 && Number.isFinite(r.paid) && Number.isFinite(r.members)),
    )
  )
    throw Error("Expected the complete 2018 series")
  const dec = series.at(-1)
  const benchmarkRate = rate(series.slice(8, 11))
  const benchmark = benchmarkRate * dec.members
  const adjusted = dec.paid > 0 ? dec.paid / (1 - lag / 100) : null
  const delayed = adjusted == null ? null : adjusted - dec.paid
  const implied = benchmark > 0 && dec.paid > 0 && dec.paid <= benchmark ? 1 - dec.paid / benchmark : null
  const members = Math.round(dec.members * (1 + enrollment / 100))
  const months = ["Jan", "Feb", "Mar"].map((label, i) => {
    const pmpm = benchmarkRate * (1 + growth / 100) ** ((i + 1) / 12)
    const recurring = pmpm * members
    const carry = i === 0 ? delayed : 0
    return {
      month: label + " 2019",
      members,
      pmpm,
      recurring,
      carry,
      cash: carry == null ? null : recurring + carry,
    }
  })
  return {
    inputs: { ...inputs },
    basis: "Sep–Nov paid / member-months. All assumed late payments settle in January. Illustrative only.",
    observed: dec.paid,
    observedRate: dec.paid / dec.members,
    benchmark,
    benchmarkRate,
    implied,
    adjusted,
    adjustedRate: adjusted == null ? null : adjusted / dec.members,
    delayed,
    difference: adjusted == null ? null : adjusted - benchmark,
    months,
    recurring: total(months, "recurring"),
    q1Cash: delayed == null ? null : total(months, "cash"),
  }
}

// Separate fictional portfolio with a fixed seed, annual seasonality and noise.
// No dates or values are appended to the source report.
export function syntheticHistory(seed = 201812) {
  const draw = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296 - 0.5
  return Array.from({ length: 60 }, (_, i) => {
    const month = 2014 + Math.floor(i / 12) + "-" + String((i % 12) + 1).padStart(2, "0")
    const members = Math.round(90000 + 85 * i + draw() * 4600)
    const pmpm =
      23 *
      1.045 ** (i / 12) *
      (1 +
        0.105 * Math.cos((2 * Math.PI * (i - 1)) / 12) +
        0.045 * Math.sin((4 * Math.PI * i) / 12) +
        draw() * 0.11)
    return { month, members, paid: Math.round(pmpm * members * 100) / 100 }
  })
}

export function backtest(rows = syntheticHistory()) {
  if (rows.length <= 36) throw Error("Need more than 36 months")
  const points = rows.slice(36).map((r, k) => {
    const prior = rows.slice(0, k + 36)
    const factor = rate(prior.slice(-12)) / rate(prior.slice(-24, -12))
    const seasonal = rate([prior.at(-12)]) * factor
    return { month: r.month, actual: rate([r]), trailing: rate(prior.slice(-3)), seasonal }
  })
  function metrics(key) {
    const error = points.reduce((s, r) => s + Math.abs(r[key] - r.actual), 0)
    return { mae: error / points.length, wape: error / total(points, "actual") }
  }
  return {
    scope: "Separate synthetic portfolio. 36 initial months, expanding one-month forecasts.",
    points,
    trailing: metrics("trailing"),
    seasonal: metrics("seasonal"),
  }
}

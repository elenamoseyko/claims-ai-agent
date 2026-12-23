import { cash, count, percent } from "./model.mjs"
import { heading, filters, btn, stats } from "./ui.mjs"
import { simulate, backtest, initialForecast } from "./forecast.mjs"

const inputs = [
  ["lag", "December payments delayed", 0, 60],
  ["growth", "Annual PMPM trend", -10, 20],
  ["enrollment", "Q1 enrollment change", -10, 10],
]
const value = (v) => cash(v, 0)
export function scenarioResults(s, d) {
  const a = simulate(d.series, s.forecast)
  const bars = [
    ["Reported", a.observed, "reported"],
    ["Adjusted", a.adjusted, "adjusted"],
    ["Reference", a.benchmark, "reference"],
  ]
  const largest = Math.max(1, a.adjusted ?? 0, a.benchmark, a.observed)
  return (
    stats([
      ["pmpm", "Adjusted Dec PMPM", cash(a.adjustedRate), cash(a.observedRate) + " reported"],
      ["paid", "Paid later", value(a.delayed), "Assumed January catch-up"],
      ["flag", "Gap to reference", value(a.difference), value(a.benchmark) + " reference"],
      ["forecast", "Q1 cash needs", value(a.q1Cash), "Includes catch-up once"],
    ]) +
    `<div class="split"><section class="card section">
 <h2>December payments</h2>
 ${bars.map(([name, v, cls]) => `<div class="amount-line"><div class="spread"><span>${name}</span><strong>${value(v)}</strong></div><svg aria-hidden="true" width="100%" height="11"><rect width="100%" height="11" rx="3" fill="#edf2f5"/><rect width="${(100 * (v ?? 0)) / largest}%" height="11" rx="3" class="${cls}"/></svg></div>`).join("")}
 <p class="note">Reference PMPM of ${cash(a.benchmarkRate)} uses total payments divided by member-months from September through November, applied to ${count(d.series[11].members)} December members.</p></section>
 <section class="card section"><div class="eyebrow">Timing hypothesis</div><h2>${a.implied === null ? "Check source records" : percent(a.implied) + " would close the gap"}</h2>
 <p class="paragraph">${a.adjusted == null ? "Zero paid. A percentage cannot identify a missing amount. Check remittances before estimating a payment tail." : a.implied == null ? "Reported payments already exceed the reference. A delay would increase the difference." : "That is the delayed share needed to reach the reference. Confirm the cutoff and later remittances before attributing the gap to timing."}</p>
 <p class="note">Adjusted amount = reported payments ÷ (1 − delayed share). The original ledger stays unchanged.</p>
 </section></div>
 <section class="card section"><div class="spread"><h2>Cash forecast · Q1 2019</h2><span class="badge demo">Planning scenario</span></div>
 <div class="scroll"><table><thead><tr><th>Period</th><th>Members</th><th>PMPM</th><th>Recurring</th><th>Catch-up</th><th>Cash required</th></tr></thead>
 <tbody>${a.months.map((m) => `<tr><th>${m.month}</th><td>${count(m.members)}</td><td>${cash(m.pmpm)}</td><td>${cash(m.recurring)}</td><td>${cash(m.carry)}</td><td>${cash(m.cash)}</td></tr>`).join("")}
 <tr class="total"><th>Quarter</th><td></td><td></td><td>${cash(a.recurring)}</td><td>${cash(a.delayed)}</td><td>${cash(a.q1Cash)}</td></tr></tbody></table></div>
 <p class="note">Recurring payments start from the reference PMPM, compounded monthly at the selected annual rate from December. Q1 membership changes once from December. All late cash settles in January. The dash marks an unknown amount.</p></section>`
  )
}
function validation() {
  const b = backtest()
  const series = [
    ["trailing", "Trailing 3 months"],
    ["seasonal", "Prior year + trend"],
  ]
  const peak = Math.max(...b.points.flatMap((p) => [p.actual, p.seasonal, p.trailing]))
  const path = (key) => b.points.map((p, i) => [5 + 30 * i, 178 - (p[key] * 164) / peak].join(",")).join(" ")
  return `<section class="card section tests"><div class="spread"><h2>Does seasonality help?</h2><span class="badge">Separate synthetic portfolio</span></div>
 <p class="paragraph">Five years of simulated monthly data include a seasonal pattern. Starting with 36 months, each model predicts the next month's PMPM using only the past. The comparison covers 24 successive months.</p>
 <div class="split"><div><div class="spread"><b>Monthly PMPM · USD</b><span class="note">0 to ${cash(peak)}</span></div>
 <svg class="projection" viewBox="0 0 700 180" role="img" aria-label="Monthly actual and predicted PMPM, January 2017 through December 2018. Detailed values below.">
 ${[0, 1, 2, 3].map((i) => `<path d="M5 ${178 - i * 54.67} h690" stroke="#dce5eb"/>`).join("")}
 ${[
   ["actual", "#102a3d", ""],
   ["trailing", "#aa4a1f", "9 6"],
   ["seasonal", "#008573", "3 4"],
 ]
   .map(
     ([k, c, dash]) =>
       `<polyline points="${path(k)}" fill="none" stroke="${c}" stroke-width="2.5" stroke-dasharray="${dash || "none"}" vector-effect="non-scaling-stroke"/>`,
   )
   .join("")}</svg>
 <div class="spread note"><span>Jan 2017</span><span>Jan 2018</span><span>Dec 2018</span></div></div>
 <div class="scroll"><table><thead><tr><th>Series</th><th>MAE</th><th>WAPE</th></tr></thead>
 <tbody><tr><th><i class="key actual"></i>Observed</th><td>—</td><td>—</td></tr>${series.map(([k, l]) => `<tr><th><i class="key ${k}"></i>${l}</th><td>${cash(b[k].mae)}</td><td>${percent(b[k].wape)}</td></tr>`).join("")}</tbody></table></div></div>
 <p class="note">The seasonal estimate uses the same month last year scaled by growth between the two preceding 12-month windows. MAE averages absolute PMPM errors. WAPE divides total absolute error by total observed PMPM. This exercise is independent of your filters. One year of Company ABC data cannot validate seasonality.</p>
 <details><summary>Inspect 24 one-month forecasts</summary><div class="scroll"><table><thead><tr><th>Month</th><th>Observed</th><th>Trailing</th><th>Seasonal</th></tr></thead><tbody>${b.points.map((p) => `<tr><th>${p.month}</th><td>${cash(p.actual)}</td><td>${cash(p.trailing)}</td><td>${cash(p.seasonal)}</td></tr>`).join("")}</tbody></table></div></details></section>`
}
export function planning(s, d) {
  const x = s.forecast ?? initialForecast
  return (
    heading(
      "Payment lag simulator",
      "How much cash would you need if part of December's bill arrived in January?",
      filters(s),
    ) +
    `<section class="card section"><div class="spread"><h2>Forecast assumptions</h2><button class="link" data-action="resetForecast">Reset assumptions</button></div>
 <div class="sliders">${inputs.map(([k, l, min, max]) => `<div><div class="spread"><label for="${k}">${l}</label><output id="v-${k}" for="${k}">${x[k]}%</output></div><input type="range" id="${k}" min="${min}" max="${max}" data-planning="${k}" step="1" value="${x[k]}"></div>`).join("")}</div>
 <p class="note">The delayed share is a percentage of the estimated full December amount. Try 0% for a closed month or 42% for the full portfolio's approximate break-even point.</p></section>
 <div id="forecastResults" aria-live="polite">${scenarioResults(s, d)}</div>
 ${validation()}<div class="actions">${btn("export", "Export scenario") + btn("anomalies", "Review anomalies", "secondary")}</div>`
  )
}

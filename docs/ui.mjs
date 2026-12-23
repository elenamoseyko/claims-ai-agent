import { plans, providers, months } from "./source/reader.mjs"
import { cash, count, signed, percent, bridge, brief } from "./model.mjs"

const icons = {
  forecast: "M3 3v18h18 M6 16l5-7 4 3 6-9 M16 3h5v5",
  quality: "M9 3a6 6 0 1 0 .01 0 M14 14l7 7 M6 9l2 2 4-4",
  document: "M6 3h8l5 5v13H6z M14 3v6h5 M9 13h7 M9 17h5",
  validation: "M12 2l8 3v6q0 7-8 11-8-4-8-11V5z M8 12l3 3 5-6",
  dashboard: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  anomalies: "M2 12h5l3-9 4 18 3-9h5",
  insights: "M10 4l2.5 6L19 13l-6.5 2L10 22l-2-7-6-2 6-3z M19 2v6 M16 5h6",
  export: "M12 2v13 M7 10l5 5 5-5 M4 15v6h16v-6",
  paid: "M3 6h18v13H3z M3 10h18 M6 15h5",
  pmpm: "M4 20V9 M12 20V4 M20 20V13",
  members: "M15 20v-2a6 5 0 0 0-12 0v2 M12 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M16 4q6 3 0 6 M18 13q4 1 4 6",
  flag: "M5 22V3 M5 4q4-2 8 0t7 0v10q-4 2-7 0t-8 0",
  right: "M4 12h16 M14 6l6 6-6 6",
}
export const icon = (k) =>
  `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[k]}"/></svg>`
export const sections = {
  document: "Document Processing",
  quality: "Extraction Quality",
  validation: "Data Validation",
  dashboard: "Claims Dashboard",
  anomalies: "Anomaly Detection",
  forecast: "Forecast & Lag",
  insights: "AI Insights",
  export: "Export",
}
export const pending = (s) => s.queue.filter((c) => !c.fixed).length
export function nav(s, d) {
  return Object.entries(sections)
    .map(([k, title]) => {
      const n = k === "validation" ? pending(s) : k === "anomalies" ? d.flags.length : 0
      return `<a href="#${k}" ${s.route === k ? 'aria-current="page"' : ""}>${icon(k)}${title}${n ? `<b>${n}</b>` : ""}</a>`
    })
    .join("")
}
export const btn = (href, text, kind = "primary") =>
  `<a class="btn ${kind}" href="#${href}">${text}${icon("right")}</a>`
export const tab = (action, id, text, selected) =>
  `<button data-action="${action}" data-value="${id}" aria-pressed="${selected}">${text}</button>`
export const select = (label, key, values, value) =>
  `<label>${label}<select data-change="${key}">${values.map(([id, title]) => `<option value="${id}" ${String(value) === String(id) ? "selected" : ""}>${title}</option>`).join("")}</select></label>`
export const heading = (title, subtitle, tools = "") =>
  `<div class="heading"><div><h1 tabindex="-1">${title}</h1><p>${subtitle}</p></div>${tools}</div>`
export const filters = (s) =>
  `<div class="filters">${select("Line of business", "plan", [["All", "All plans"], ...plans.map((p) => [p, p])], s.plan)}${select("Provider", "provider", [["All", "All providers"], ...providers.map((p) => [p, p])], s.provider)}</div>`
export const period = (m) => m.name + " 2018"
export const fmt = (x, key) => (key === "members" ? count(x) : cash(x, key === "paid" ? 0 : 2))
const shortCash = (x) => (x >= 1e6 ? `$${(x / 1e6).toFixed(2)}M` : cash(x, 0))
export const stats = (items) =>
  `<div class="stats">${items.map(([key, label, value, note]) => `<div class="card kpi"><div>${icon(key)}${label}</div><strong>${value}</strong><p>${note}</p></div>`).join("")}</div>`
const metrics = { pmpm: "PMPM", paid: "Paid claims", members: "Enrollment" }
const compact = (x, k) =>
  k === "pmpm"
    ? cash(x, x < 1 ? 2 : 1)
    : (k === "paid" ? "$" : "") +
      (x >= 1e6 ? (x / 1e6).toFixed(1) + "m" : x >= 1000 ? (x / 1000).toFixed(1) + "k" : count(x))
function chart(s, d) {
  const k = s.metric
  const values = d.series.map((r) => r[k])
  const max = Math.max(...values) * 1.09 || 1
  const min = k === "members" ? Math.min(...values) * 0.96 : 0
  const x = (i) => 22 + i * 52,
    y = (v) => 18 + (163 * (max - v)) / (max - min)
  const pts = values.map((v, i) => x(i) + "," + y(v)).join(" ")
  return `<div class="card trend">
  <div class="spread"><h2>Monthly trend</h2><div class="tabs">${Object.entries(metrics)
    .map(([id, n]) => tab("metric", id, n, id === k))
    .join("")}</div></div>
  <div class="plot">
    <div class="ticks">${[1, 0.75, 0.5, 0.25, 0].map((t) => `<span>${compact(min + t * (max - min), k)}</span>`).join("")}</div>
    <div class="series">
      <svg viewBox="0 0 616 200" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#18a18f" stop-opacity=".23"/><stop offset="1" stop-color="#18a18f" stop-opacity=".01"/></linearGradient></defs>
        ${[0, 0.25, 0.5, 0.75, 1].map((t) => `<path d="M0 ${18 + 163 * t}h616" stroke="#dbe5ea" stroke-dasharray="4 4"/>`).join("")}
        <polygon points="22,181 ${pts} 594,181" fill="url(#fill)"/>
        <polyline points="${pts}" fill="none" stroke="#008575" stroke-width="2.8" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
        <path d="M${x(s.month)} 10V185" stroke="#607c88" stroke-dasharray="4 3"/>
        ${values.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="${s.month === i ? 6 : 3.6}" stroke="white" stroke-width="2" fill="${i === 11 ? "#c05824" : "#007d70"}"/>`).join("")}
      </svg>
      <div class="points">${values.map((v, i) => `<button data-action="month" data-value="${i}" aria-pressed="${i === s.month}" aria-label="${months[i]} ${metrics[k]} ${fmt(v, k)}" title="${months[i]} · ${fmt(v, k)}">${months[i]}</button>`).join("")}</div>
    </div>
  </div>
  <div class="spread caption"><span>Choose a month to inspect it</span><b>${period(d.series[s.month])} · ${fmt(values[s.month], k)}</b></div></div>`
}
export function gapText(d) {
  return d.gap == null
    ? "No baseline"
    : d.gap === 0
      ? "No change"
      : percent(Math.abs(d.gap)) + (d.gap < 0 ? " lower" : " higher")
}
export function comparison(d, link = true) {
  return `<div class="card compare">
    <div class="eyebrow">${icon("anomalies")} December review</div>
    <strong>${gapText(d)}</strong>
    <p>Mean provider PMPM in December compared with January–November.</p>
    <dl><div><dt>Jan–Nov mean</dt><dd>${cash(d.prior)}</dd></div><div><dt>December</dt><dd>${cash(d.december)}</dd></div></dl>
    ${link ? btn("anomalies", "Investigate change", "dark") : "<p>Each provider-month has equal weight. A lower payment rate alone cannot establish savings.</p>"}
  </div>`
}
function detail(s, d) {
  const i = s.month,
    m = d.series[i],
    b = bridge(d.series, i)
  const groups = s.breakdown === "provider" ? d.byProvider : d.byPlan
  return `<div class="card section">
    <div class="spread"><h2>${period(m)} · Payment change</h2>${select(
      "Month",
      "month",
      months.map((n, i) => [i, n]),
      i,
    )}</div>
    ${
      b
        ? `<div class="bridge">
      <div><small>Change from ${months[i - 1]}</small><strong>${cash(b.paid)}</strong></div>
      <div><small>Enrollment effect</small><strong>${cash(b.enrollment)}</strong></div>
      <div><small>PMPM effect incl. mix</small><strong>${cash(b.rate)}</strong></div>
      <div><small>PMPM change</small><strong>${signed(b.delta)}</strong></div>
    </div><p class="note">Enrollment effect uses last month’s PMPM. The remaining change reflects this month’s rate and mix. Amounts are rounded independently.</p>`
        : "<p>January is the first month in this report. No prior month is available.</p>"
    }
    <div class="spread tableHead"><h3>${months[i]} breakdown</h3><div class="tabs">${tab("breakdown", "provider", "Provider", s.breakdown === "provider")}${tab("breakdown", "plan", "Plan", s.breakdown === "plan")}</div></div>
    <div class="scroll"><table><thead><tr><th>Group</th><th>Enrollment</th><th>Paid claims</th><th>PMPM</th><th>vs prior PMPM</th></tr></thead><tbody>
      ${groups
        .map((g) => {
          const v = g.points[i],
            t = bridge(g.points, i)
          return `<tr><th>${g.name}</th><td>${count(v.members)}</td><td>${cash(v.paid)}</td><td>${cash(v.pmpm)}</td><td>${signed(t?.delta)}</td></tr>`
        })
        .join("")}
      <tr class="total"><th>Selected total</th><td>${count(m.members)}</td><td>${cash(m.paid)}</td><td>${cash(m.pmpm)}</td><td>${signed(b?.delta)}</td></tr>
    </tbody></table></div>
    <p class="note">Provider rows share enrollment within each plan. The total counts each plan once. A dash indicates no valid comparison.</p>
  </div>`
}
export function dashboard(s, d) {
  return (
    heading("Claims dashboard", "Explore monthly spending, enrollment and review flags.", filters(s)) +
    stats([
      ["paid", "Paid claims", shortCash(d.paid), cash(d.paid) + " for 2018"],
      ["pmpm", "Portfolio PMPM", cash(d.pmpm), "Paid per member-month"],
      ["members", "Avg. enrollment", count(d.members / 12), count(d.members) + " member-months"],
      [
        "flag",
        "Review flags",
        count(d.flags.length),
        d.flags.filter((f) => f.severity === "High").length + " high priority",
      ],
    ]) +
    `<div class="split">${chart(s, d)}${comparison(d)}</div>` +
    detail(s, d) +
    `<div class="actions">${btn("forecast", "Simulate payment delays")}${btn("document", "Explore the PDF", "secondary")}</div>`
  )
}

const ruleInfo = [
  ["drop", "Monthly drop", 5, 80, 5, "%"],
  ["z", "Outlier threshold", 1, 3.5, 0.1, " σ"],
  ["gap", "December gap", 5, 80, 5, "%"],
]
export function anomalies(s, d) {
  return (
    heading("Anomaly detection", "Test review thresholds and investigate the December change.", filters(s)) +
    `
  <section class="card section">
    <div class="spread"><h2>Review sensitivity</h2><button class="link" data-action="limits">Reset thresholds</button></div>
    <div class="sliders">${ruleInfo.map(([k, label, min, max, step, u]) => `<div><div class="spread"><label for="${k}">${label}</label><output id="out-${k}" for="${k}">${d.limits[k]}${u}</output></div><input id="${k}" type="range" data-limit="${k}" min="${min}" max="${max}" step="${step}" value="${d.limits[k]}"></div>`).join("")}</div>
    <p class="note">Lower thresholds flag more changes. Enrollment shifts over 10% stay in scope. More than one rule can flag the same month.</p>
  </section>
  <section id="results">${flags(s, d)}</section>
  <div class="split"> <div class="card section investigation">
    <div class="spread"><h2>December investigation</h2><span class="badge amber">Open question</span></div>
    <h3>1 · Check completeness</h3>
    <p>${d.rows.length} of ${d.byProvider.length * d.byPlan.length * 12} expected rows are present in this view. All 12 months are represented. A complete table may still omit unpaid claims.</p>
    <h3>2 · Check payment timing</h3>
    <p>Paid-through dates and later adjustments are missing. Select a follow-up for the analyst brief. Nothing is sent.</p>
    ${select(
      "Investigation status",
      "timing",
      timings.map((v) => [v, v]),
      s.timing,
    )}
    <div class="actions">${btn("forecast", "Simulate payment delays")}${btn("insights", "View analyst brief", "secondary")}${btn("document", "Inspect PDF", "secondary")}</div>
  </div>${comparison(d, false)}</div>`
  )
}
export const timings = [
  "Timing unverified",
  "Request paid-through dates",
  "Request a refreshed extract",
  "Escalate for payment reconciliation",
]
export function flags(s, d) {
  return `<div class="card section"><div class="spread"><h2 aria-live="polite">${d.flags.length} review flags</h2><span class="badge amber">${d.flags.filter((f) => f.severity === "High").length} high priority</span></div>
  ${
    d.flags.length
      ? d.flags
          .map(
            (f, i) => `<details class="flag" ${i === 0 ? "open" : ""}>
    <summary><span class="badge ${f.severity === "High" ? "amber" : ""}">${f.severity}</span><b>${f.kind}</b><span>${f.group} · ${months[f.idx]}</span><strong>${f.metric}</strong></summary>
    <p>${f.detail}</p><p><b>Next check</b> · ${f.action}</p>
    <button class="link" data-action="drill" data-value="${i}">Inspect ${months[f.idx]} in dashboard →</button>
  </details>`,
          )
          .join("")
      : '<p class="note">No observations exceed these thresholds. Review the December comparison before closing the investigation.</p>'
  }</div>`
}

export function insights(s, d) {
  const standard = d.plan === "All" && d.provider === "All"
  return (
    heading("AI insights", "Review the evidence behind a draft briefing.", filters(s)) +
    `<div class="split"><section class="card section">
    <div class="spread"><h2>Analyst brief</h2><div class="tabs">${tab("brief", "executive", "Executive", !s.technical)}${tab("brief", "actuarial", "Actuarial", s.technical)}</div></div>
    <div class="callout"><h3>${standard ? "Check the payment cutoff before reporting savings" : "Validate the selected segment"}</h3>
    <p>${standard ? "All three providers show a December decline. A shared timing issue is one possible explanation. Verify the last payment batch before treating this as a sustained change." : "Compare the selected series with the full portfolio, then verify remittance timing before interpreting the change."}</p></div>
    ${brief(d, s.technical)
      .map(
        (text, i) =>
          `<p class="paragraph">${text} <a class="link" href="#${[1, brief(d, s.technical).length - 1].includes(i) ? "anomalies" : "dashboard"}">View evidence →</a></p>`,
      )
      .join("")}
    <p class="note">The demo combines a prewritten interpretation with calculations from your current view. The optional LangGraph and Claude workflow runs separately in Python.</p>
  </section><div>
    <section class="card section"><h2>Evidence checks</h2>
    <ol class="list"><li><b>Read the PDF</b><p>4 pages · 144 spending records</p></li><li><b>Calculate PMPM</b><p>${cash(d.paid)} / ${count(d.members)} member-months</p></li><li><b>Apply review rules</b><p>${d.flags.length} flags · ${d.limits.drop}% drop · ${d.limits.z} σ · ${d.limits.gap}% gap</p></li><li><b>Human follow-up</b><p>${s.timing}</p></li></ol>
    ${btn("export", "Prepare export")}</section>
    <div class="card section"><h3>How the agent works</h3><p class="paragraph">Python computes the numbers. The optional model calls both analysis tools before writing a draft for human review.</p>
    <a href="https://github.com/elenamoseyko/claims-ai-agent/blob/main/src/agent.py" target="_blank" rel="noopener" class="link">Read the agent code ↗</a></div>
  </div></div>`
  )
}

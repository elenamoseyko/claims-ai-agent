import { heading, stats, select, btn } from "./ui.mjs"
import { percent } from "./model.mjs"
import { qualityReport, reviewCsv, verifyQuality } from "./source/quality.mjs"
const escape = (x) =>
  String(x).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;")
const $ = (id) => document.getElementById(id)
export const newReview = () => ({ file: "fax.pdf", confidence: 85, routing: "full", confirmed: {}, cell: "" })
export async function readQuality(pages) {
  const r = await fetch("./source/quality.json")
  if (!r.ok) throw Error("Missing quality data")
  return verifyQuality(await r.json(), pages[1].rows)
}
const pdfLink = (sample) =>
  `<a class="btn secondary" target="_blank" rel="noopener" href="./source/${sample.file}#page=${sample.page}">Open PDF ↗</a>`
const results = (s, data) => qualityReport(data, s.file, s.confidence, s.confirmed, s.routing === "full")
export function extraction(s, data) {
  if (!data)
    return (
      heading("Extraction quality", "The sample files could not be verified. Refresh to try again.") +
      btn("document", "Return to verified source")
    )
  const q = results(s, data)
  return (
    heading(
      "Extraction quality",
      "Compare three PDF layouts and two scans of the same 96 PPO fields.",
      pdfLink(q.sample),
    ) +
    `<section class="card section">
 <div class="sliders">
 ${select(
   "Document",
   "file",
   data.samples.map((a) => [a.file, escape(a.title)]),
   s.file,
 )}
 ${select(
   "Review policy",
   "routing",
   [
     ["full", "Confidence + field checks"],
     ["scores", "Confidence only"],
   ],
   s.routing,
 )}
 <div><div class="spread"><label for="confidence">Flag OCR scores below</label><output id="cut" for="confidence">${s.confidence}</output></div><input type="range" id="confidence" min="0" max="100" value="${s.confidence}" ${q.sample.confidence ? "" : "disabled"}></div></div>
 <p class="note">${q.sample.confidence ? "Scores come from a recorded " + escape(data.engine) + " run. They describe the weakest word in each cell." : "The selected PDF has a text layer. OCR scores apply only to scans."} Field checks test formats, month order and payments against member count × printed PMPM.</p>
 </section><div id="qualityResults">${qualityPanel(s, data)}</div>`
  )
}

export function qualityPanel(s, data) {
  const q = results(s, data)
  const errors = 96 - q.correct
  const open = q.cells.filter((c) => c.routed && !c.reviewed)
  const current = open.find((c) => String(c.index) === s.cell) ?? open[0]
  const docs = data.samples.map((x) =>
    qualityReport(data, x.file, s.confidence, s.confirmed, s.routing === "full"),
  )
  const auto = qualityReport(data, s.file, s.confidence, {}, false)
  const full = qualityReport(data, s.file, s.confidence, {}, true)
  return `<div aria-live="polite">${stats([
    ["document", "Raw exact match", percent(q.correct / 96), q.correct + " of 96 printed values"],
    ["validation", "Routed to review", q.flagged + " / 96", q.pending + " awaiting confirmation"],
    [
      "flag",
      "Errors caught",
      errors ? q.hits + " / " + errors : "—",
      errors ? q.misses + " missed" : "No mismatches",
    ],
    ["members", "Extra checks", String(q.flagged - q.hits), "Correct cells sent to review"],
  ])}</div>
 <div class="split"><section class="card section">
 <div class="spread"><h2>Review workload</h2><span class="badge demo">PPO · 2018</span></div>
 <div class="scroll"><table><thead><tr><th>Source</th><th>Exact</th><th>Review</th><th>Missed</th></tr></thead>
 <tbody>${docs.map((a) => `<tr class="${a.sample.file === s.file ? "highlight" : ""}"><th><button class="link" data-action="sample" data-value="${a.sample.file}" aria-pressed="${a.sample.file === s.file}">${escape(a.sample.title)}</button></th><td>${a.correct}/96</td><td>${a.flagged}</td><td>${a.misses}</td></tr>`).join("")}</tbody></table></div>
 <p class="note">Select a source to inspect it. Reference values come from the workbook. The review rules never see them.</p>
 </section>
 <section class="card section"><div class="eyebrow">Policy comparison</div>
 <h2>${escape(q.sample.title)}</h2>
 ${[
   ["Confidence only", auto],
   ["With field checks", full],
 ]
   .map(
     ([
       title,
       a,
     ]) => `<div class="amount-line"><div class="spread"><strong>${title}</strong><span>${a.flagged} to review</span></div>
 <svg width="100%" height="12" aria-hidden="true"><rect width="100%" height="12" rx="2" fill="#edf2f5"/><rect width="${(100 * a.flagged) / 96}%" height="12" fill="#e2a77f"/><rect width="${(100 * a.hits) / 96}%" height="12" fill="#007566"/></svg>
 <p class="note">${a.hits} errors caught · ${a.flagged - a.hits} correct values flagged</p></div>`,
   )
   .join("")}
 <p class="note">Teal marks errors, peach marks extra checks. An inconsistent rate sends enrollment, payment and PMPM to a person.</p></section></div>
 <div class="split review">
 <section class="card section"><div class="spread"><h2>Accuracy by field</h2><span class="badge">Before review</span></div>
 <div class="scroll"><table><thead><tr><th>Field</th><th>Exact</th><th>Accuracy</th><th>Flagged</th><th>Missed</th></tr></thead>
 <tbody>${q.fields.map((x) => `<tr><th>${x.label}</th><td>${x.matched}/12</td><td>${percent(x.matched / 12)}</td><td>${x.flagged}</td><td>${x.missed}</td></tr>`).join("")}</tbody></table></div></section>
 <section class="card section" id="fieldQueue">
 <div class="spread"><h2>Human review</h2><span class="badge ${q.pending ? "amber" : "good"}">${q.pending} open</span></div>
 ${
   current
     ? `<form id="ocrForm" data-index="${current.index}">
 ${select(
   "Flagged field",
   "cell",
   open.map((c) => [c.index, c.month + " · " + c.field]),
   current.index,
 )}
 <p class="note">${current.reasons.join(" · ")}</p>
 <dl class="pairs">
 <div><dt>Raw value</dt><dd>${escape(current.raw) || "Missing"}</dd></div>
 <div><dt>OCR score</dt><dd>${current.score ?? "—"}</dd></div>
 <div><dt>Printed reference</dt><dd>${escape(current.expected)}</dd></div></dl>
 <label for="fieldValue">Confirm the printed value</label>
 <input id="fieldValue" type="text" value="${escape(current.raw)}" autocomplete="off" required maxlength="32">
 <p role="alert" id="qualityError"></p>
 <button class="btn primary" type="submit">Confirm and continue</button></form>`
     : `<p class="paragraph">No open fields under this rule. ${q.misses ? "Unflagged mismatches remain. Compare the combined checks." : "Check the benchmark before drawing conclusions."}</p>`
 }
 <p class="note">After review, ${q.adjusted} of 96 match. Changes stay in this exercise. The claims dashboard keeps the verified source.</p>
 <div class="actions"><button class="link" data-action="reviewExport">Download review CSV</button><button class="link" data-action="clearReview" ${q.reviewed ? "" : "disabled"}>Reset this file</button></div>
 </section></div>
 <details class="card section" id="auditCells"><summary>Inspect all 96 fields and missed errors</summary>
 <div class="scroll"><table><thead><tr><th>Month</th><th>Field</th><th>Raw text</th><th>Reference</th><th>Exact</th><th>Action</th></tr></thead><tbody>
 ${q.cells.map((c) => `<tr><th>${c.month}</th><td>${c.field}</td><td>${escape(c.raw)}</td><td>${escape(c.expected)}</td><td>${c.match ? "Yes" : "No"}</td><td>${c.reviewed ? "Confirmed" : c.routed ? "Review" : c.match ? "Pass" : "Missed"}</td></tr>`).join("")}
 </tbody></table></div></details>
 <div class="note">This benchmark compares repeated renderings of one known layout and two alternative layouts. OCR runs offline on fixed cell locations. Exact matches include punctuation and spaces. Results do not estimate general accuracy on unfamiliar forms. <a class="link" href="https://github.com/elenamoseyko/claims-document-ai-pdf-extract#what-changes-when-the-source-is-a-scan">Reproduce the benchmark ↗</a></div>
 <div class="actions">${btn("document", "Full report", "secondary")}${btn("validation", "Try data validation")}</div>`
}

export function verifyCell(s, data, form) {
  const q = results(s, data)
  const c = q.cells[Number(form.dataset.index)]
  if (!c?.routed || c.reviewed) return
  if ($("fieldValue").value.trim() !== c.expected) {
    $("qualityError").textContent = "Enter the printed value including commas and decimals."
    $("fieldValue").setAttribute("aria-invalid", "true")
    $("fieldValue").focus()
    return
  }
  s.confirmed[s.file + ":" + c.index] = c.expected
  s.cell = ""
  $("qualityResults").innerHTML = qualityPanel(s, data)
  const next = $("fieldValue") ?? document.querySelector('[data-action="reviewExport"]')
  next.focus({ preventScroll: true })
}
export function downloadReview(s, data) {
  const a = document.createElement("a")
  a.href = URL.createObjectURL(new Blob([reviewCsv(results(s, data))], { type: "text/csv;charset=utf-8" }))
  a.download = "ppo-" + s.file.replace(".pdf", "") + "-review.csv"
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 3000)
}

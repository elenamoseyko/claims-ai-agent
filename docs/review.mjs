import { headings, plans, months, providers, number } from "./source/reader.mjs"
import { cash, count } from "./model.mjs"
import { tab, select, btn, heading, stats, pending, filters, icon } from "./ui.mjs"
const pdfLink = (p = 0) =>
  `<a class="btn secondary" href="./source/company-abc.pdf#page=${p + 1}" target="_blank" rel="noopener">Open PDF ↗</a>`
const pageLabel = (p) => `Page ${p + 1} of 4 · ${plans[p]}`
const stamp = (i) => months[i] + " 2018"

export function documentPage(s, d, pages) {
  const { page: p, month: m } = s
  const row = pages[p].rows[m]
  return (
    heading(
      "Document processing",
      "Inspect the printed table and trace a row to its extracted fields.",
      `<div class="actions">${btn("quality", "Compare scans")}${pdfLink(p)}</div>`,
    ) +
    stats([
      ["document", "Source report", "4 pages", "Company ABC · 2018"],
      ["dashboard", "Table rows", "48", "12 per plan"],
      ["paid", "Spending records", "144", "3 providers per row"],
      ["validation", "Cell cross-check", "384 / 384", "Compared with pdfplumber"],
    ]) +
    `<section class="card section">
  <div class="spread"><div><h2>Medical claims and enrollment</h2><p class="note">Extracted from company-abc.pdf · USD</p></div>
  ${select(
    "Source page",
    "page",
    pages.map((pg, i) => [i, pageLabel(i)]),
    p,
  )}</div>
  <div class="scroll source"><table><thead><tr>${headings.map((h) => `<th>${h}</th>`).join("")}</tr></thead>
    <tbody>${pages[p].rows
      .map(
        (r, i) =>
          `<tr class="selectable ${i === m ? "highlight" : ""}" data-action="source" data-value="${i}"><th><button aria-pressed="${i === m}">${r[0]}</button></th>${r
            .slice(1)
            .map((v) => `<td>${v}</td>`)
            .join("")}</tr>`,
      )
      .join("")}</tbody>
  </table></div>
  <p class="note">Select any month. A, B and C denote providers. The printed PMPM is rounded to four decimals.</p>
 </section>
 <div class="split"><div class="card section">
 <div class="spread"><h2>${stamp(m)} · ${plans[p]}</h2><span class="badge good">${row[1]} members</span></div>
 <div class="scroll"><table><thead><tr><th>Provider</th><th>Paid</th><th>Printed PMPM</th><th>Recalculated</th></tr></thead><tbody>
 ${providers.map((n, j) => `<tr><th>${n}</th><td>$${row[2 + 2 * j]}</td><td>${row[3 + 2 * j]}</td><td>${(number(row[2 + 2 * j]) / number(row[1])).toFixed(4)}</td></tr>`).join("")}
 </tbody></table></div><p class="note">The browser reads text from this specific PDF layout. A separate Python extraction verifies the printed cells. No document is uploaded.</p>
 </div><div class="card section"><h2>Test the review process</h2><p class="paragraph">A training draft introduces three errors. Compare them with the PDF and correct each value before exporting.</p>
 ${btn("validation", s.queue.length ? (pending(s) ? "Continue review" : "Review corrections") : "Start validation")}</div></div>`
  )
}

export function validation(s, d, pages) {
  const issues = s.queue,
    n = pending(s),
    it = issues[s.item]
  const row = pages[it.p].rows[it.m]
  const isMoney = it.c > 1
  const expected = isMoney ? number(row[1]) * number(row[it.c + 1]) : null
  const discrepancy = isMoney ? Math.abs(number(it.wrong) - expected) / number(it.wrong) : null
  return (
    heading(
      "Data validation",
      "Three deliberate draft errors. Use the unchanged PDF as the reference.",
      `<button class="btn secondary" data-action="restart">Restart exercise</button>`,
    ) +
    `<div class="card progress"><div class="spread"><b>${3 - n} of 3 corrections confirmed</b><span class="badge ${n ? "amber" : "good"}">${n ? n + " pending" : "Verified"}</span></div>
    <progress max="3" value="${3 - n}" aria-label="Confirmed corrections"></progress>
    <div class="issues">${issues.map((v, i) => `<button data-action="issue" data-value="${i}" aria-pressed="${s.item === i}"><small>${v.fixed ? "Confirmed" : "Exception 0" + (i + 1)} · p. ${v.p + 1}</small><b>${v.title}</b>${plans[v.p]} / ${stamp(v.m)}</button>`).join("")}</div>
    </div>
    ${n === 0 ? `<div class="done spread"><div><b>All 144 records reconcile to the PDF.</b><p>The corrected draft is now active. The export includes a record of each change.</p></div>${btn("dashboard", "Open dashboard")}</div>` : ""}
    <div class="split review">
     <section class="card section"><div class="spread"><h2>${pageLabel(it.p)}</h2>${pdfLink(it.p)}</div>
      <p class="paragraph">${stamp(it.m)} · Source row ${it.m + 1}</p>
      <div class="document"><div class="spread"><span>COMPANY ABC</span><span>${plans[it.p]}</span></div><h3>Medical claims and enrollment</h3>
        <div class="scroll"><table><thead><tr><th>Month</th><th>Members</th><th>${isMoney ? headings[it.c] : "A paid"}</th><th>${isMoney ? headings[it.c + 1] : "A PMPM"}</th></tr></thead>
        <tbody>${pages[it.p].rows
          .map((r, i) => [r, i])
          .slice(Math.min(it.m - 1, 9), Math.min(it.m - 1, 9) + 3)
          .map(
            ([r, i]) =>
              `<tr class="${i === it.m ? "highlight" : ""}">${[0, 1, isMoney ? it.c : 2, isMoney ? it.c + 1 : 3].map((c) => `<td class="${i === it.m && c === it.c ? "cell" : ""}">${r[c]}</td>`).join("")}</tr>`,
          )
          .join("")}</tbody></table></div>
        <p class="note">Extract from the PDF · Source field highlighted</p>
      </div>
      <h3>Why this needs review</h3><p class="paragraph">${it.note}</p>
      ${
        isMoney
          ? `<p class="note">Enrollment × rounded rate ≈ ${cash(expected)}. The draft differs from that estimate by ${(100 * discrepancy).toFixed(1)}% of draft paid.</p>`
          : '<p class="note">A missing member count cannot be treated as zero. It affects all three provider rates.</p>'
      }
     </section>
     <section class="card section"><span class="badge ${it.fixed ? "good" : "amber"}">${it.fixed ? "Confirmed" : "Analyst review"}</span>
      <h2 class="sub">${it.label}</h2>
      <dl class="pairs"><div><dt>Draft value</dt><dd>${it.wrong ? (isMoney ? cash(number(it.wrong)) : it.wrong) : "Missing"}</dd></div>
      <div><dt>PDF value</dt><dd>${isMoney ? "$" : ""}${it.source}</dd></div></dl>
      ${
        it.fixed
          ? `<p class="done">Confirmed against the printed value.</p>${n ? '<button class="btn primary" data-action="next">Next exception →</button>' : btn("export", "View exports")}`
          : `<form id="fix" novalidate>
        <label for="correction">Corrected ${it.label.toLowerCase()}${isMoney ? " ($)" : ""}</label>
        <input type="text" id="correction" autocomplete="off" inputmode="decimal" value="${it.wrong}" aria-describedby="feedback">
        <button class="link" type="button" data-action="copy">Use PDF value</button>
        <p id="feedback" role="alert"></p><button class="btn primary" type="submit">Confirm correction ${icon("right")}</button>
      </form>`
      }
     </section>
    </div>
    <p class="note">This simulation tests the review process. The three errors are synthetic and do not measure model accuracy.</p>`
  )
}

export function downloadPage(s, d) {
  const n = pending(s)
  return (
    heading("Export", "Download the selected scope with its evidence and review decisions.", filters(s)) +
    `<div class="card section"><div class="spread"><h2>Company ABC · 2018</h2><span class="badge ${n ? "amber" : "good"}">${n ? "Draft pending" : s.queue.length ? "Corrected draft" : "Verified reference"}</span></div>
 <dl class="pairs"><div><dt>Provider observations</dt><dd>${d.rows.length}</dd></div><div><dt>Member-months</dt><dd>${count(d.members)}</dd></div>
 <div><dt>Paid claims</dt><dd>${cash(d.paid)}</dd></div><div><dt>Review flags</dt><dd>${d.flags.length}</dd></div>
 <div><dt>Payment timing</dt><dd>${s.timing}</dd></div><div><dt>Analyst brief</dt><dd>${s.technical ? "Actuarial" : "Executive"}</dd></div></dl>
 <p class="note">December delay set to ${s.forecast?.lag ?? 20}%. <a class="link" href="#forecast">Edit forecast →</a></p>
 <p class="note">The validation log covers the entire source document. Spending detail, monthly rates, flags and the narrative reflect your selected plan and provider.</p></div>
 <div class="choices">${[
   [
     "xlsx",
     "Excel workbook",
     "Eight sheets include the source metrics, review history, analyst brief, cash forecast and synthetic backtest.",
     "Download Excel",
   ],
   [
     "json",
     "Structured JSON",
     "Machine-readable observations with PDF page and row numbers, calculated metrics, thresholds and review decisions.",
     "Download JSON",
   ],
 ]
   .map(
     ([
       k,
       title,
       desc,
       cta,
     ]) => `<div class="card section"><span class="badge">.${k}</span><h2 class="sub">${title}</h2><p class="paragraph">${desc}</p>
 <button class="btn primary" data-action="download" data-value="${k}" ${n ? "disabled" : ""}>${icon("export")}${cta}</button></div>`,
   )
   .join("")}</div>
 <p id="downloadStatus" role="status">${n ? "Resolve the outstanding exceptions to unlock downloads." : "Files are generated locally in your browser."}</p>`
  )
}

import { bridge, brief } from "./model.mjs"
import { plans, months, number } from "./source/reader.mjs"

import { simulate, backtest, syntheticHistory } from "./forecast.mjs"
export function report(d, state) {
  if (state.queue.some((item) => !item.fixed)) throw Error("Resolve validation exceptions before exporting")
  return {
    report: "Healthcare Claims Intelligence",
    sample: "Company ABC · 2018 · Synthetic PDF",
    scope: { lineOfBusiness: d.plan, provider: d.provider },
    review: {
      mode: state.queue.length ? "Corrected exercise" : "Verified reference",
      paymentTiming: state.timing,
      fields: state.queue.map((it) => ({
        page: it.p + 1,
        lob: plans[it.p],
        month: months[it.m],
        row: it.m + 1,
        field: it.label,
        draft: it.wrong === "" ? null : number(it.wrong),
        confirmed: number(it.value),
      })),
    },
    rules: {
      dropPercent: d.limits.drop,
      populationSD: d.limits.z,
      decemberGapPercent: d.limits.gap,
      enrollmentPercent: 10,
    },
    totals: {
      paid: d.paid,
      memberMonths: d.members,
      pmpm: d.pmpm,
      decemberProviderMean: d.december,
      janNovProviderMean: d.prior,
      decemberChange: d.gap,
    },
    monthly: d.series.map((m, i) => ({ ...m, comparison: bridge(d.series, i) })),
    records: d.rows.map((r) => ({
      month: r.month + "-01",
      lob: r.lob,
      provider: r.provider,
      members: r.members,
      pmpm: r.paidCents / 100 / r.members,
      paid_claims: r.paidCents / 100,
      printed_pmpm: r.printedPmpm,
      source_page: r.page,
      source_row: r.row,
    })),
    scenario: simulate(d.series, state.forecast),
    backtest: { ...backtest(), history: syntheticHistory() },
    flags: d.flags,
    brief: brief(d, state.technical),
    method:
      "Local deterministic analysis. Count enrollment once per plan and month. Review flags are not confirmed causes.",
  }
}

// A small offline XLSX writer for the rectangular report views. ZIP uses
// stored entries, UTF-8 XML, numeric cells and explicit inline strings.
const encode = (str) => new TextEncoder().encode(str)
const xml = (v) =>
  String(v).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;")
const ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
const pkg = "http://schemas.openxmlformats.org/package/2006/relationships"
const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
const mime = "application/vnd.openxmlformats-officedocument.spreadsheetml."
function zip(files) {
  const entries = [],
    central = []
  let offset = 0,
    size = 0
  function header(len) {
    const bytes = new Uint8Array(len),
      view = new DataView(bytes.buffer)
    return { bytes, s: (i, x) => view.setUint16(i, x, true), l: (i, x) => view.setUint32(i, x, true) }
  }
  for (const [key, value] of Object.entries(files)) {
    const name = encode(key),
      data = encode(value)
    let crc = -1
    for (const b of data) {
      crc ^= b
      for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
    crc = ~crc
    const a = header(30)
    a.l(0, 0x04034b50)
    a.s(4, 20)
    a.s(12, 33)
    a.l(14, crc)
    a.l(18, data.length)
    a.l(22, data.length)
    a.s(26, name.length)
    const c = header(46)
    c.l(0, 0x02014b50)
    c.s(4, 20)
    c.bytes.set(a.bytes.subarray(4), 6)
    c.l(42, offset)
    entries.push(a.bytes, name, data)
    central.push(c.bytes, name)
    size += 46 + name.length
    offset += 30 + name.length + data.length
  }
  const end = header(22)
  end.l(0, 0x06054b50)
  end.s(8, central.length / 2)
  end.s(10, central.length / 2)
  end.l(12, size)
  end.l(16, offset)
  const out = new Uint8Array(offset + size + 22)
  let i = 0
  for (const b of [...entries, ...central, end.bytes]) {
    out.set(b, i)
    i += b.length
  }
  return out
}
const style = `<styleSheet xmlns="${ns}"><numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0.00;[Red](&quot;$&quot;#,##0.00);&quot;$0.00&quot;"/><numFmt numFmtId="165" formatCode="0.0000"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF173653"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7">${[0, 0, 164, 3, 10, 165, 0].map((fmt, i) => `<xf xfId="0" fontId="${i === 1 ? 1 : 0}" fillId="${i === 1 ? 2 : 0}" borderId="0" numFmtId="${fmt}" applyNumberFormat="1" applyAlignment="1"><alignment vertical="center" wrapText="${i === 6 ? 1 : 0}"/></xf>`).join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`

function sheet(rows, widths, formats, height) {
  const column = (i) => String.fromCharCode(65 + i)
  const cols = widths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join("")
  const content = rows
    .map((row, i) => {
      const cells = row
        .map((v, j) => {
          const s = i === 0 ? 1 : (typeof formats === "function" ? formats(i, j) : formats[j]) || 0
          const ref = `r="${column(j)}${i + 1}" s="${s}"`
          if (v == null) return `<c ${ref}/>`
          if (typeof v === "number") {
            if (!Number.isFinite(v)) throw Error("Invalid amount")
            return `<c ${ref}><v>${v}</v></c>`
          }
          return `<c ${ref} t="inlineStr"><is><t>${xml(v)}</t></is></c>`
        })
        .join("")
      return `<row r="${i + 1}" ht="${i ? height : 26}" customHeight="1">${cells}</row>`
    })
    .join("")
  return `<worksheet xmlns="${ns}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${content}</sheetData><autoFilter ref="A1:${column(widths.length - 1)}${rows.length}"/></worksheet>`
}

export function workbook(r) {
  const t = r.totals
  const a = r.scenario,
    b = r.backtest
  const tabs = {
    Summary: sheet(
      [
        ["Company ABC • 2018", "Selected results"],
        ["Source", r.sample],
        ["Plan", r.scope.lineOfBusiness],
        ["Provider", r.scope.provider],
        ["Paid claims", t.paid],
        ["Member-months", t.memberMonths],
        ["Portfolio PMPM", t.pmpm],
        ["Dec provider mean", t.decemberProviderMean],
        ["Jan–Nov provider mean", t.janNovProviderMean],
        ["December change", t.decemberChange],
        ["Alert count", r.flags.length],
        ["Monthly drop limit", r.rules.dropPercent / 100],
        ["Outlier threshold (σ)", r.rules.populationSD],
        ["December gap limit", r.rules.decemberGapPercent / 100],
        ["Enrollment limit", 0.1],
        ["Review mode", r.review.mode],
        ["Payment timing", r.review.paymentTiming],
        ["Scope of review", r.method],
      ],
      [33, 76],
      (i, j) => (j === 0 ? 0 : [0, 0, 0, 0, 2, 3, 2, 2, 2, 4, 3, 4, 0, 4, 4, 0, 6, 6][i]),
      38,
    ),
    Monthly: sheet(
      [
        [
          "Month",
          "Enrollment",
          "Paid claims",
          "PMPM",
          "PMPM change",
          "Paid change",
          "Enrollment effect",
          "PMPM effect",
        ],
        ...r.monthly.map((m) => [
          m.month,
          m.members,
          m.paid,
          m.pmpm,
          m.comparison?.delta,
          m.comparison?.paid,
          m.comparison?.enrollment,
          m.comparison?.rate,
        ]),
      ],
      [15, 18, 19, 17, 18, 20, 22, 22],
      [0, 3, 2, 2, 4, 2, 2, 2],
      21,
    ),
    Detail: sheet(
      [
        [
          "month",
          "lob",
          "provider",
          "members",
          "pmpm",
          "paid_claims",
          "printed_pmpm",
          "source_page",
          "source_row",
        ],
        ...r.records.map((o) => [
          o.month,
          o.lob,
          o.provider,
          o.members,
          o.pmpm,
          o.paid_claims,
          o.printed_pmpm,
          o.source_page,
          o.source_row,
        ]),
      ],
      [16, 18, 17, 15, 16, 20, 19, 16, 16],
      [0, 0, 0, 3, 5, 2, 5, 0, 0],
      20,
    ),
    Flags: sheet(
      [
        ["Month", "Group", "Review rule", "Priority", "Result", "Observed", "Follow-up"],
        ...r.flags.map((f) => [f.month, f.group, f.kind, f.severity, f.metric, f.detail, f.action]),
      ],
      [15, 20, 27, 13, 15, 55, 52],
      [0, 0, 0, 0, 0, 6, 6],
      70,
    ),
    Review: sheet(
      [
        ["Page", "Plan", "Month", "Row", "Field", "Draft", "Confirmed"],
        ...r.review.fields.map((a) => [a.page, a.lob, a.month, a.row, a.field, a.draft, a.confirmed]),
      ],
      [12, 16, 14, 11, 25, 19, 19],
      [],
      22,
    ),
    Forecast: sheet(
      [
        ["Illustrative only", "Value", "Members", "PMPM", "Recurring", "Late cash", "Cash required"],
        ["Delayed share", a.inputs.lag / 100],
        ["Annual trend", a.inputs.growth / 100],
        ["Enrollment change", a.inputs.enrollment / 100],
        ["December reported", a.observed],
        ["September–November PMPM", a.benchmarkRate],
        ["December reference", a.benchmark],
        ["Adjusted December", a.adjusted],
        ["Adjusted PMPM", a.adjustedRate],
        ["Gap to reference", a.difference],
        ...a.months.map((m) => [m.month, null, m.members, m.pmpm, m.recurring, m.carry, m.cash]),
        ["Q1 including catch-up", null, null, null, a.recurring, a.delayed, a.q1Cash],
        ["Late cash paid once in January"],
        ["Blank amounts indicate missing estimates"],
      ],
      [42, 20, 15, 15, 20, 20, 21],
      (i, j) => (j === 1 && i < 4 ? 4 : [0, 2, 3, 2, 2, 2, 2][j]),
      24,
    ),
    Backtest: sheet(
      [
        ["Separate simulation", "Members", "Payments", "PMPM", "Trailing PMPM", "Seasonal PMPM"],
        ...b.history.map((m, i) => [
          m.month,
          m.members,
          m.paid,
          m.paid / m.members,
          b.points[i - 36]?.trailing,
          b.points[i - 36]?.seasonal,
        ]),
        ["MAE", null, null, null, b.trailing.mae, b.seasonal.mae],
        ["WAPE", null, null, null, b.trailing.wape, b.seasonal.wape],
      ],
      [26, 15, 21, 18, 20, 21],
      (i, j) => (i === 62 && j >= 4 ? 4 : [0, 3, 2, 2, 2, 2][j]),
      22,
    ),
    Brief: sheet(
      [["Item", "Analyst brief • review before use"], ...r.brief.map((v, i) => [i + 1, v])],
      [12, 100],
      [0, 6],
      75,
    ),
  }
  const names = Object.keys(tabs),
    files = {}
  files["[Content_Types].xml"] =
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${mime}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${mime}styles+xml"/>${names.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${mime}worksheet+xml"/>`).join("")}</Types>`
  files["_rels/.rels"] =
    `<Relationships xmlns="${pkg}"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`
  files["xl/workbook.xml"] =
    `<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets>${names.map((name, i) => `<sheet name="${name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`
  files["xl/_rels/workbook.xml.rels"] =
    `<Relationships xmlns="${pkg}">${names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="styles" Type="${rel}/styles" Target="styles.xml"/></Relationships>`
  files["xl/styles.xml"] = style
  Object.values(tabs).forEach((s, i) => {
    files["xl/worksheets/sheet" + (i + 1) + ".xml"] = s
  })
  return zip(files)
}

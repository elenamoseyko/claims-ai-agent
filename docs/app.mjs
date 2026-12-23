import { readSample, toRecords, plans, providers, number } from "./source/reader.mjs"
import { defaults, analyze, reviewCases, reconcile, reviewedRecords } from "./model.mjs"
import { sections, nav, pending, dashboard, insights, anomalies, flags, timings } from "./ui.mjs"
import { documentPage, validation, downloadPage } from "./review.mjs"
import { report, workbook } from "./export.mjs"

import { planning, scenarioResults } from "./planning.mjs"
import { initialForecast } from "./forecast.mjs"

import {
  newReview,
  readQuality,
  extraction,
  qualityPanel,
  verifyCell,
  downloadReview,
} from "./extraction.mjs"
const $ = (id) => document.getElementById(id)
const screens = {
  document: documentPage,
  quality: (s, d, pages, data) => extraction(s, data),
  validation,
  dashboard,
  anomalies,
  forecast: planning,
  insights,
  export: downloadPage,
}
const initial = () => ({
  route: "dashboard",
  ...newReview(),
  month: 11,
  forecast: { ...initialForecast },
  page: 1,
  plan: "All",
  provider: "All",
  metric: "pmpm",
  breakdown: "provider",
  limits: { ...defaults },
  technical: false,
  timing: timings[0],
  queue: [],
  item: 0,
})

async function read() {
  const [pdf, tables] = await Promise.all(
    ["company-abc.pdf", "extracted.json"].map((name) => fetch("./source/" + name)),
  )
  if (!pdf.ok || !tables.ok) throw Error("Missing input")
  return readSample(await pdf.arrayBuffer(), await tables.json())
}

async function start(pages) {
  const quality = await readQuality(pages).catch(() => null)
  const reference = toRecords(pages)
  let active = reference,
    s = initial(),
    d
  const calculate = () => analyze(active, s.plan, s.provider, s.limits)

  function draw() {
    d = calculate()
    $("nav").innerHTML = nav(s, d)
    const n = pending(s)
    $("status").hidden = !n || s.route === "validation"
    $("status").innerHTML = n
      ? `<div class="warning">Verified reference shown · ${n} draft field${n === 1 ? "" : "s"} pending. Claims export is paused. <a href="#validation">Continue validation →</a></div>`
      : ""
    $("view").innerHTML = screens[s.route](s, d, pages, quality)
    document.title = sections[s.route] + " · Healthcare Claims Intelligence"
  }
  function review() {
    s.queue = reviewCases(pages)
    s.item = 0
    active = reference
  }
  function show() {
    const key = location.hash.slice(1)
    s.route = Object.hasOwn(screens, key) ? key : "dashboard"
    if (s.route === "validation" && !s.queue.length) review()
    draw()
    window.scrollTo(0, 0)
    document.querySelector("h1").focus({ preventScroll: true })
  }
  function go(route) {
    if (location.hash === "#" + route) show()
    else location.hash = route
  }
  function next() {
    s.item = Math.max(
      0,
      s.queue.findIndex((it) => !it.fixed),
    )
    draw()
    if (matchMedia("(max-width: 860px)").matches)
      document.querySelector(".review,.done")?.scrollIntoView({ block: "start" })
  }
  function download(format) {
    if (pending(s)) return
    const r = report(d, s)
    const xls = format === "xlsx"
    const blob = new Blob([xls ? workbook(r) : JSON.stringify(r, null, 2)], {
      type: xls ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/json",
    })
    const a = document.createElement("a")
    a.href = URL.createObjectURL(blob)
    a.download =
      "company-abc-2018-" + d.plan.replaceAll("/", "-") + "-" + d.provider.replaceAll(" ", "-") + "." + format
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
    $("downloadStatus").textContent = "Prepared " + a.download + " in your browser."
  }
  $("view").addEventListener("submit", (e) => {
    e.preventDefault()
    if (e.target.id === "ocrForm") return verifyCell(s, quality, e.target)
    if (e.target.id !== "fix") return
    const value = $("correction").value
    const it = s.queue[s.item]
    if (!reconcile(it, value)) {
      $("correction").setAttribute("aria-invalid", "true")
      $("feedback").textContent =
        "Check the highlighted PDF cell. Enter the printed amount without a currency symbol."
      $("correction").focus()
      return
    }
    it.fixed = true
    it.value = number(value)
    if (!pending(s)) active = reviewedRecords(pages, s.queue)
    next()
  })
  $("view").addEventListener("input", (e) => {
    if (e.target.id === "confidence") {
      s.confidence = e.target.valueAsNumber
      $("cut").textContent = s.confidence
      $("qualityResults").innerHTML = qualityPanel(s, quality)
      return
    }
    const param = e.target.dataset.planning
    if (param) {
      s.forecast[param] = e.target.valueAsNumber
      $("v-" + param).textContent = s.forecast[param] + "%"
      $("forecastResults").innerHTML = scenarioResults(s, d)
      return
    }
    const key = e.target.dataset.limit
    if (!key) return
    s.limits[key] = e.target.valueAsNumber
    $("out-" + key).textContent = s.limits[key] + (key === "z" ? " σ" : "%")
    d = calculate()
    $("results").innerHTML = flags(s, d)
    $("nav").innerHTML = nav(s, d)
  })
  $("view").addEventListener("change", (e) => {
    const key = e.target.dataset.change
    if (!key) return
    if (key === "file") s.cell = ""
    s[key] = ["month", "page"].includes(key) ? Number(e.target.value) : e.target.value
    draw()
    document.querySelector(`[data-change="${key}"]`)?.focus({ preventScroll: true })
  })
  $("view").addEventListener("click", (e) => {
    const el = e.target.closest("[data-action]")
    if (!el) return
    const { action, value } = el.dataset
    switch (action) {
      case "sample":
        s.file = value
        s.cell = ""
        break
      case "reviewExport":
        downloadReview(s, quality)
        return
      case "clearReview":
        for (const key of Object.keys(s.confirmed)) if (key.startsWith(s.file + ":")) delete s.confirmed[key]
        s.cell = ""
        draw()
        document.querySelector('[data-change="cell"]')?.focus({ preventScroll: true })
        return
      case "brief":
        s.technical = value === "actuarial"
        break
      case "metric":
      case "breakdown":
        s[action] = value
        break
      case "source":
      case "month":
        s.month = Number(value)
        break
      case "issue":
        s.item = Number(value)
        break
      case "restart":
        review()
        break
      case "resetForecast":
        s.forecast = { ...initialForecast }
        draw()
        $("lag").focus({ preventScroll: true })
        return
      case "limits":
        s.limits = { ...defaults }
        break
      case "copy":
        $("correction").value = String(number(s.queue[s.item].source))
        $("correction").removeAttribute("aria-invalid")
        $("feedback").textContent = ""
        $("correction").focus()
        return
      case "next":
        next()
        return
      case "drill": {
        const flag = d.flags[Number(value)]
        s.month = flag.idx
        s.metric = flag.kind === "Enrollment shift" ? "members" : "pmpm"
        if (plans.includes(flag.group)) s.plan = flag.group
        if (providers.includes(flag.group)) s.provider = flag.group
        go("dashboard")
        return
      }
      case "download":
        download(value)
        return
      default:
        return
    }
    draw()
    const target = document.querySelector(`[data-action="${action}"][data-value="${value}"]`)
    if (target) (target.querySelector("button") || target).focus({ preventScroll: true })
  })
  $("reset").onclick = () => {
    if (
      (Object.keys(s.confirmed).length || s.queue.some((c) => c.fixed) || s.timing !== timings[0]) &&
      !window.confirm("Reset this session and clear review decisions?")
    )
      return
    active = reference
    s = initial()
    go("dashboard")
  }
  window.addEventListener("hashchange", show)
  show()
}
$("guide").onclick = () => $("dialog").showModal()
$("close").onclick = () => $("dialog").close()
read()
  .then(start)
  .catch((error) => {
    console.error(error)
    $("status").textContent =
      "Could not verify the sample PDF. Reload this page or open the repository to review the source files."
  })

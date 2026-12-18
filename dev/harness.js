// Minimal browser stand-ins for the Scriptable APIs random-game.js uses.
// Layout only approximates WidgetKit: check final spacing on the phone.
const q = new URLSearchParams(location.search)
const $ = id => document.getElementById(id)
$("day").value = q.get("day") ?? ""
$("sc").value = q.get("sc") ?? "real"
let log = []

// Shift "now" to the requested weekday so the NFL/college branch can be tested any day.
const RealDate = Date
let offset = 0
if (q.get("day")) offset = ((+q.get("day") - new RealDate().getDay() + 7) % 7) * 864e5
class FakeDate extends RealDate {
  constructor(...a) { a.length ? super(...a) : super(RealDate.now() + offset) }
  static now() { return RealDate.now() + offset }
}

class Request {
  constructor(url) { this.url = url }
  async loadJSON() {
    const sc = $("sc").value
    if (sc === "offline") throw new Error("The Internet connection appears to be offline.")
    const nfl = this.url.includes("/nfl/")
    if (sc === "none" || (sc === "nflempty" && nfl)) { log.push("FAKE empty " + this.url); return { events: [] } }
    const fake = ["live", "post", "pre"].includes(sc)
    // Fake states reuse real events, so drop the date filter to be sure there are some.
    const url = fake ? this.url.replace(/&dates=[\d-]+/, "") : this.url
    const data = await (await fetch(url)).json()
    if (fake) for (const e of data.events || []) {
      const s = e.competitions[0].status.type
      s.state = { live: "in", post: "post", pre: "pre" }[sc]
      s.completed = sc === "post"
      s.shortDetail = { live: "12:34 - 3rd", post: "Final/OT", pre: "Scheduled" }[sc]
    }
    if (sc === "nolive") data.events = (data.events || []).filter(e => e.competitions[0].status.type.state !== "in")
    log.push(`GET ${this.url.split("/football/")[1]} -> ${(data.events || []).length} events`)
    return data
  }
  loadImage() {
    return new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i.src); i.onerror = () => bad(new Error("image")); i.src = this.url })
  }
}

class Color {
  constructor(hex, a = 1) { const n = parseInt(hex.slice(1), 16); this.css = `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})` }
  static black() { return new Color("#000000") }
  static white() { return new Color("#ffffff") }
}
const font = weight => size => ({ weight, size })
const Font = { lightSystemFont: font(300), regularSystemFont: font(400), mediumSystemFont: font(500) }
class Size { constructor(w, h) { this.width = w; this.height = h } }

class DateFormatter {
  string(d) {
    if (this.dateFormat === "EEE") return d.toLocaleDateString("en-US", { weekday: "short" })
    return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
  }
}

const el = (cls, css = {}) => { const e = document.createElement("div"); e.className = cls; Object.assign(e.style, css); return e }
class Stack {
  constructor(node) { this.node = node; this.horizontal = false }
  layoutHorizontally() { this.horizontal = true; this.node.classList.add("row") }
  centerAlignContent() { this.node.style.alignItems = "center" }
  addStack() { const n = el(""); this.node.append(n); return new Stack(n) }
  addSpacer(n) { this.node.append(n === undefined ? el("sp") : el("", { flex: `0 0 ${n}px` })) }
  addImage(src) {
    const i = document.createElement("img"); i.src = src; this.node.append(i)
    return { set imageSize(s) { i.style.width = s.width + "px"; i.style.height = s.height + "px" } }
  }
  addText(str) {
    const n = el("t"); n.textContent = str; this.node.append(n)
    const o = { node: n, minScale: 1, limit: 0 }
    return {
      set font(f) { n.style.fontSize = f.size + "px"; n.style.fontWeight = f.weight; o.size = f.size },
      set textColor(c) { n.style.color = c.css },
      set minimumScaleFactor(v) { n.dataset.min = v },
      set lineLimit(v) { Object.assign(n.style, { overflow: "hidden", textOverflow: "ellipsis", flex: "0 1 auto", minWidth: 0 }); n.dataset.fit = 1 },
    }
  }
}
class ListWidget extends Stack {
  constructor() { super(el("w")) }
  set backgroundColor(c) { this.node.style.background = c.css }
  setPadding(t, l, b, r) { this.node.style.padding = `${t}px ${r}px ${b}px ${l}px` }
  presentAccessoryRectangular() { this.shown = true }
}

// Emulates minimumScaleFactor, then records whether text still gets cut off.
function fit(root) {
  for (const n of root.querySelectorAll("[data-fit]")) {
    const base = parseFloat(n.style.fontSize), min = base * (n.dataset.min || 1)
    let s = base
    while (n.scrollWidth > n.clientWidth && s > min) n.style.fontSize = (s -= 0.25) + "px"
    if (n.scrollWidth > n.clientWidth) log.push(`TRUNCATED: "${n.textContent}"`)
  }
}

async function run() {
  log = []
  $("small").textContent = "Loading…"; $("big").textContent = ""
  let widget
  const config = { runsInWidget: false }
  const Script = { setWidget() {}, complete() {} }
  try {
    const src = await (await fetch("../random-game.js", { cache: "no-store" })).text()
    const AsyncFunction = (async () => {}).constructor
    const names = { Request, ListWidget, Color, Font, Size, DateFormatter, config, Script, Date: FakeDate }
    widget = await new AsyncFunction(...Object.keys(names), src + "\nreturn widget")(...Object.values(names))
    $("small").replaceChildren(widget.node)
    fit(widget.node)
    $("big").replaceChildren(widget.node.cloneNode(true))
    log.push("OK: " + widget.node.innerText.replace(/\n+/g, " | "))
  } catch (e) {
    $("small").textContent = ""
    log.push("SCRIPT ERROR: " + e.message)
  }
  $("log").textContent = `Pretend date: ${new FakeDate().toDateString()}\n` + log.join("\n")
}
const reload = () => location.search = new URLSearchParams({ day: $("day").value, sc: $("sc").value })
$("day").onchange = reload
$("sc").onchange = reload
$("roll").onclick = run
const tint = () => document.body.classList.toggle("mono", $("mono").checked)
$("mono").onchange = tint
tint(); run()

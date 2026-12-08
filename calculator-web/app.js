"use strict";
const $ = id => document.getElementById(id);
const expr = $("expr"), result = $("result");

/* label, text it inserts or :action, style */
const PROG = [
  ["0x","0x"],["0b","0b"],["0o","0o"],["(","("],[")",")"],
  ["A","A"],["B","B"],["C","C"],[",",","],["mod"," mod "],
  ["D","D"],["E","E"],["F","F"],["Ans","Ans"],["!","!"],
  ["AND","band("],["OR","bor("],["XOR","bxor("],["<<","shl("],[">>","shr("],
  ["gcd","gcd("],["lcm","lcm("],["prime?","isprime("],["factor","factor("],["fib","fib("]
];
const MAIN = [
  ["C",":clear","fn"],["+/−",":sign","fn"],["%","%","fn"],["÷","÷","op"],
  ["7","7"],["8","8"],["9","9"],["×","×","op"],
  ["4","4"],["5","5"],["6","6"],["−","−","op"],
  ["1","1"],["2","2"],["3","3"],["+","+","op"],
  ["0","0"],[".","."],["⌫",":back"],["=",":equals","op"]
];
/* [normal label, insert, 2nd label, 2nd insert] */
const SCI = [
  ["2nd",":second"],["(","("],[")",")"],[",",","],["mod"," mod "],
  ["sin","sin(","sin⁻¹","asin("],["cos","cos(","cos⁻¹","acos("],["tan","tan(","tan⁻¹","atan("],["π","π"],["e","e"],
  ["x²","^2","x³","^3"],["xʸ","^","ʸ√x","root("],["√","√(","∛","cbrt("],["1/x","^(−1)","|x|","abs("],["n!","!"],
  ["ln","ln(","eˣ","exp("],["log","log(","log₂","log2("],["nCr","nCr(","nPr","nPr("],["avg","avg(","stdev","stdev("],["Ans","Ans"],
  ["M+",":madd"],["M−",":msub"],["MR","MR"],["MC",":mc"],["EE","E","rand","rand()"],
  ["x","x"],["i","i","[ ]","["],["d/dx","diff(","lim","limit("],["∫","integrate(","Σ","sigma("],["solve","solve(","Π","product("]
];

let second = false, done = false, seq = 0, timer, mode = "scientific";

const inPage = window.createCalc ? makeBridge(window.createCalc) : null;
async function post(path, body) {
  if (inPage) return inPage(path, body);
  const r = await fetch(path, {method: "POST", headers: {"X-Calc": "1"}, body: JSON.stringify(body)});
  if (!r.ok) throw new Error("request failed");
  return r.json();
}
const OFFLINE = "The calculator has stopped. Start it again, then reload this page.";

/* symbols on screen -> syntax of the engine */
function toEngine(s) {
  s = s.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/π/g, "pi")
       .replace(/√/g, "sqrt").replace(/\bAns\b/g, "ans").replace(/\bMR\b/g, "mr")
       .replace(/(\d+(?:\.\d*)?|\.\d+)%/g, "($1/100)")
       .replace(/(\d)E(?=[+-]?\d)/g, "$1e");
  const open = (s.match(/\(/g) || []).length - (s.match(/\)/g) || []).length;
  return s + ")".repeat(Math.max(0, open));
}

function pretty(v) {
  if (/[a-z\[]/i.test(v) && !/^-?\d+(\.\d+)?e[+-]\d+$/.test(v)) return v;
  if (!/^-?\d+(\.\d+)?$/.test(v)) return v.replace(/^-/, "−");
  const [i, d] = v.replace("-", "").split(".");
  return (v[0] === "-" ? "−" : "") + i.replace(/\B(?=(\d{3})+$)/g, ",") + (d ? "." + d : "");
}

function show(text, cls) {
  result.textContent = text;
  result.className = cls || "";
  result.style.fontSize = "";
  if (cls === "error") return;
  let size = parseFloat(getComputedStyle(result).fontSize);
  while (result.scrollWidth > result.clientWidth && size > 22) result.style.fontSize = --size + "px";
}

function showBases(v) {
  const n = Number(v);
  $("bases").textContent = Number.isSafeInteger(n) && n > 1
    ? `HEX ${n.toString(16).toUpperCase()}   OCT ${n.toString(8)}   BIN ${n < 65536 ? n.toString(2) : "…"}` : "";
}

/* live answer while typing */
function preview() {
  clearTimeout(timer);
  const id = ++seq;
  if (!expr.value.trim()) { show("0"); showBases(""); return; }
  timer = setTimeout(async () => {
    try {
      const {out} = await post("/run", {line: toEngine(expr.value), preview: true});
      if (id !== seq) return;
      const m = out.match(/^= (.+)$/);
      if (m) { show(pretty(m[1]), "soft"); showBases(m[1]); }
      explain(toEngine(expr.value), id);
    } catch (e) { show(OFFLINE, "error"); }
  }, 140);
}

async function equals() {
  const shown = expr.value.trim();
  if (!shown) return false;
  clearTimeout(timer);
  const id = ++seq;
  try {
    const {out} = await post("/run", {line: toEngine(shown)});
    if (id !== seq) return;
    const value = out.match(/^(?:[A-Za-z_]\w* )?= (.+)$/);
    explain(toEngine(shown), id);
    if (value) {
      show(pretty(value[1])); showBases(value[1]); remember(shown, value[1]); done = true; return true;
    } else if (/^Error/.test(out)) {
      show(out.startsWith("Error near") ? "Check the expression: something is missing or extra."
                                         : out.replace(/^Error: /, "").replace(/^./, c => c.toUpperCase()), "error");
    } else if (/^Function /.test(out)) {
      toast(out); expr.value = ""; show("0");
    } else if (/^Angle mode: /.test(out)) {
      const unit = out.includes("degrees") ? "deg" : out.includes("radians") ? "rad" : "";
      document.querySelectorAll("[data-angle]").forEach(x => x.classList.toggle("on", x.dataset.angle === unit));
      toast(out); expr.value = ""; show("0");
    } else if (out) {
      toast(out.split("\n")[0]);
    }
  } catch (e) { show(OFFLINE, "error"); }
  return false;
}

function insert(text) {
  if (done) {                       /* continue from the answer, or start fresh */
    expr.value = /^( mod |[+−×÷^!%])/.test(text) ? "Ans" : "";
    done = false;
    expr.setSelectionRange(expr.value.length, expr.value.length);
  }
  const a = expr.selectionStart, b = expr.selectionEnd, before = expr.value.slice(0, a);
  if (text === "%" && !/[\d.]$/.test(before)) return;
  const valueBefore = /(\d|\)|π|!|%|Ans|MR|(^|[^a-z])e)$/.test(before);
  const startsValue = /^([a-z]+[\d]*\(|√|∛|\(|π|e$|Ans|MR)/.test(text);
  if ((valueBefore && startsValue) || (/(\)|π|Ans|MR)$/.test(before) && /^\d/.test(text))) text = "×" + text;
  expr.setRangeText(text, a, b, "end");
  expr.scrollLeft = expr.scrollWidth;
  preview();
}

async function memory(cmd) {
  try {
    if (cmd !== "mc" && expr.value.trim() && !done && !(await equals())) return;
    const {out} = await post("/run", {line: cmd});
    const m = out.match(/^M = (.+)$/);
    $("mem").textContent = m && m[1] !== "0" ? "Memory " + pretty(m[1]) : "";
    toast(m ? "Memory is now " + pretty(m[1]) : out);
  } catch (e) { show(OFFLINE, "error"); }
}

const actions = {
  clear() { expr.value = ""; done = false; preview(); },
  back() {
    done = false;
    let a = expr.selectionStart;
    const b = expr.selectionEnd;
    if (a === b) {                  /* remove a whole function name at once */
      const word = expr.value.slice(0, a).match(/( mod |[a-z]+\d?\(|√\(|Ans|MR|.)$/);
      a -= word ? word[0].length : 0;
    }
    expr.setRangeText("", a, b, "end");
    preview();
  },
  sign() {
    if (done) { expr.value = "−Ans"; done = false; return preview(); }
    const v = expr.value;
    let m;
    if ((m = v.match(/\(−([\d.]+)\)$/))) expr.value = v.slice(0, m.index) + m[1];
    else if ((m = v.match(/[\d.]+$/))) expr.value = v.slice(0, m.index) + `(−${m[0]})`;
    else expr.value = v + "−";
    preview();
  },
  equals,
  madd: () => memory("madd"),
  msub: () => memory("msub"),
  mc: () => memory("mc"),
  second() { second = !second; drawSci(); }
};

function press(text) {
  if (text.startsWith(":")) actions[text.slice(1)]();
  else insert(text);
}

function button(label, text, style) {
  const b = document.createElement("button");
  b.className = "key " + (style || "");
  b.textContent = label;
  b.dataset.k = text;
  b.addEventListener("mousedown", e => e.preventDefault());   /* keep the cursor */
  b.addEventListener("click", () => press(b.dataset.k));
  return b;
}
function drawSci() {
  $("sci").replaceChildren(...(mode === "programmer" ? PROG : SCI).map(([l, t, l2, t2]) =>
    button(second && l2 ? l2 : l, second && t2 ? t2 : t, l === "2nd" && second ? "on" : "")));
}
$("keys").append(...MAIN.map(k => button(...k)));
drawSci();

/* keyboard */
expr.addEventListener("input", () => {
  done = false;
  const p = expr.selectionStart;
  const v = expr.value
    /* "44x65" means 44×65; a lone 0x stays a hex number */
    .replace(/(\d+)[xX](?=[\d(])/g, (m, n) => n === "0" ? m : n + "×")
    .replace(/\*(?!\*)/g, "×").replace(/\//g, "÷").replace(/-/g, "−");
  if (v !== expr.value) { expr.value = v; expr.setSelectionRange(p, p); }
  preview();
});
expr.addEventListener("keydown", e => {
  if (e.key === "Enter" || (e.key === "=" && !/^\s*[a-z_]\w*(\([^)]*\))?\s*$/i.test(expr.value))) {
    e.preventDefault(); equals();
  } else if (e.key === "Escape") actions.clear();
  else if (done && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    insert({"*": "×", "/": "÷", "-": "−"}[e.key] || e.key);
  }
});

let started = false;

/* history */
let past = [];
try { past = JSON.parse(localStorage.getItem("history")) || []; } catch (e) {}
function drawHistory() {
  $("list").replaceChildren(...past.map(([q, a]) => {
    const li = document.createElement("li"), b = document.createElement("button");
    const s = document.createElement("small"), v = document.createElement("span");
    s.textContent = q; v.textContent = pretty(a);
    b.append(s, v);
    b.onclick = () => { done = false; expr.value = q; expr.focus(); preview(); };
    li.append(b);
    return li;
  }));
  $("empty").hidden = past.length > 0;
  $("histBtns").hidden = past.length === 0;
}
function save() { try { localStorage.setItem("history", JSON.stringify(past)); } catch (e) {} }
function remember(q, a) { past.unshift([q, a]); past = past.slice(0, 50); save(); drawHistory(); }
$("wipe").onclick = () => { past = []; save(); drawHistory(); };
drawHistory();

/* top bar */
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem("theme", t); } catch (e) {}
  if (typeof drawGraph === "function" && started) drawGraph();
}
$("theme").onclick = () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
document.querySelectorAll("[data-angle]").forEach(b => b.onclick = async () => {
  try {
    await post("/run", {line: b.dataset.angle});
    document.querySelectorAll("[data-angle]").forEach(x => x.classList.toggle("on", x === b));
    preview();
  } catch (e) { show(OFFLINE, "error"); }
});
$("panelBtn").onclick = () => {
  $("panel").classList.toggle("closed");
  if (!$("panel").classList.contains("closed")) $("panel").scrollIntoView({behavior: "smooth", block: "nearest"});
};
$("more").onclick = () => {
  const open = document.querySelector(".calc").classList.toggle("open");
  $("more").textContent = open ? "Hide scientific keys" : "Scientific keys";
};
document.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => {
  document.querySelectorAll("[data-tab]").forEach(x => x.classList.toggle("on", x === b));
  $("history").hidden = b.dataset.tab !== "history";
  $("steps").hidden = b.dataset.tab !== "steps";
});
$("save").onclick = () => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([past.map(([q, a]) => `${q} = ${a}`).reverse().join("\n")], {type: "text/plain"}));
  link.download = "calculations.txt";
  link.click();
  URL.revokeObjectURL(link.href);
};

/* how the expression is read: tokens and tree */
async function explain(line, id) {
  try {
    const {out} = await post("/run", {line: "explain " + line, preview: true});
    if (id !== seq) return;
    const rows = out.split("\n"), ok = rows[0].startsWith("TOKENS ");
    $("stepsEmpty").hidden = ok;
    $("tokens").replaceChildren(...(ok ? rows[0].slice(7).split(" ") : []).map(t => {
      const s = document.createElement("span"); s.textContent = t; return s;
    }));
    $("tree").textContent = ok ? rows.slice(1).join("\n") : "";
  } catch (e) {}
}

result.onclick = async () => {
  if (result.classList.contains("error")) return;
  try { await navigator.clipboard.writeText(result.textContent.replace(/,/g, "").replace("−", "-")); toast("Copied"); }
  catch (e) { toast("Copying is blocked in this browser"); }
};
let toastTimer;
function toast(text) {
  const t = $("toast");
  t.textContent = text; t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
}

/* graph: up to three functions, zoom and pan */
const canvas = $("canvas"), COLORS = ["#ff9500", "#2f9bff", "#22b573"];
let curves = [], view = [-10, 10], plotId = 0, plotTimer, drag = null;
async function plot() {
  const id = ++plotId;
  view = [Number($("ga").value), Number($("gb").value)];
  const wanted = [...document.querySelectorAll(".gexpr")].map(i => i.value.trim());
  try {
    const got = [];
    for (let i = 0; i < wanted.length; i++) {       /* one at a time: the engine is shared */
      if (!wanted[i]) continue;
      const r = await post("/graph", {expr: toEngine(wanted[i]), a: view[0], b: view[1]});
      if (r.points && r.points.some(p => p[1] !== null)) got.push({points: r.points, color: COLORS[i], name: "y" + (i + 1)});
    }
    if (id !== plotId) return;
    curves = got;
    $("readout").textContent = got.length ? "Scroll to zoom, drag to move, point to read values."
                                          : "Nothing to draw. Use x as the variable, for example x^2 − 3.";
    drawGraph();
  } catch (e) { $("readout").textContent = "Enter a function and two numbers for the range."; }
}
function setView(a, b) {
  if (!(b - a > 1e-4 && b - a < 1e7)) return;
  $("ga").value = +a.toPrecision(6); $("gb").value = +b.toPrecision(6);
  clearTimeout(plotTimer);
  plotTimer = setTimeout(plot, 120);
}
function drawGraph(markX) {
  const w = canvas.clientWidth, h = canvas.clientHeight, r = window.devicePixelRatio || 1;
  if (!w) return;
  canvas.width = w * r; canvas.height = h * r;
  const g = canvas.getContext("2d");
  g.scale(r, r);
  const ys = curves.flatMap(c => c.points.map(p => p[1])).filter(y => y !== null).sort((a, b) => a - b);
  if (!ys.length) return;
  let lo = ys[0], hi = ys[ys.length - 1];
  const q = f => ys[Math.floor(f * (ys.length - 1))];
  if (hi - lo > 8 * (q(.95) - q(.05)) && q(.95) > q(.05)) { lo = q(.05) * 1.5; hi = q(.95) * 1.5; }
  if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * .08; lo -= pad; hi += pad;
  const [x0, x1] = view;
  const X = x => (x - x0) / (x1 - x0) * w, Y = y => h - (y - lo) / (hi - lo) * h;
  const css = getComputedStyle(document.documentElement);
  g.strokeStyle = css.getPropertyValue("--edge"); g.lineWidth = 1;
  g.beginPath();
  for (let i = 1; i < 8; i++) { g.moveTo(w * i / 8, 0); g.lineTo(w * i / 8, h); g.moveTo(0, h * i / 8); g.lineTo(w, h * i / 8); }
  g.stroke();
  g.strokeStyle = css.getPropertyValue("--dim");
  g.beginPath();
  g.moveTo(0, Y(0)); g.lineTo(w, Y(0)); g.moveTo(X(0), 0); g.lineTo(X(0), h);
  g.stroke();
  g.lineWidth = 2.5; g.lineJoin = "round";
  for (const c of curves) {
    g.strokeStyle = c.color;
    g.beginPath();
    let last = null;
    for (const [x, y] of c.points) {
      if (y === null) { last = null; continue; }
      if (last === null || Math.abs(y - last) > hi - lo) g.moveTo(X(x), Y(y)); else g.lineTo(X(x), Y(y));
      last = y;
    }
    g.stroke();
  }
  g.fillStyle = css.getPropertyValue("--dim"); g.font = "11px sans-serif";
  g.fillText(+hi.toPrecision(3), 8, 14); g.fillText(+lo.toPrecision(3), 8, h - 8);
  if (markX === undefined) return;
  const text = [`x = ${+markX.toPrecision(4)}`];
  for (const c of curves) {
    const p = c.points.reduce((best, p) => Math.abs(p[0] - markX) < Math.abs(best[0] - markX) ? p : best);
    text.push(`${c.name} = ${p[1] === null ? "undefined" : +p[1].toPrecision(6)}`);
    if (p[1] !== null) { g.fillStyle = c.color; g.beginPath(); g.arc(X(p[0]), Y(p[1]), 5, 0, 7); g.fill(); }
  }
  $("readout").textContent = text.join("    ");
}
const xAt = e => {
  const box = canvas.getBoundingClientRect();
  return view[0] + (e.clientX - box.left) / box.width * (view[1] - view[0]);
};
canvas.addEventListener("pointerdown", e => { drag = {x: e.clientX, view: [...view]}; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener("pointerup", () => drag = null);
canvas.addEventListener("pointermove", e => {
  if (drag) {
    const dx = (e.clientX - drag.x) / canvas.clientWidth * (drag.view[1] - drag.view[0]);
    setView(drag.view[0] - dx, drag.view[1] - dx);
  } else if (curves.length) drawGraph(xAt(e));
});
canvas.addEventListener("wheel", e => {
  e.preventDefault();
  const at = xAt(e), k = e.deltaY > 0 ? 1.2 : 1 / 1.2;
  view = [at + (view[0] - at) * k, at + (view[1] - at) * k];
  setView(...view);
}, {passive: false});
$("gform").onsubmit = e => { e.preventDefault(); plot(); };
window.addEventListener("resize", () => drawGraph());

/* tool pages: each button builds an expression that the engine evaluates */
const matrix = s => "[" + s.trim().split(/\n|;/).filter(r => r.trim()).map(r => r.trim().split(/[\s,]+/).join(",")).join(";") + "]";
const list = s => "[" + s.trim().split(/[\s,;]+/).join(",") + "]";
const UNITS = {
  "Length": "mm cm m km inch ft yd mile", "Weight": "mg g kg tonne oz lb",
  "Temperature": "C F K", "Area": "sqm sqkm sqft acre hectare", "Volume": "ml liter cum gallon cup",
  "Speed": "mps kmph mph knot", "Time": "sec minute hour day week year",
  "Data": "bit byte KB MB GB TB", "Energy": "J kJ cal kcal kWh", "Pressure": "Pa kPa bar atm psi"
};
const TOOLS = {
  matrix: {
    fields: [["A", "Matrix A (one row per line)", "area", "1 2\n3 4"], ["B", "Matrix B", "area", "5 6\n7 8"]],
    actions: {
      "A + B": v => `${matrix(v.A)} + ${matrix(v.B)}`, "A − B": v => `${matrix(v.A)} - ${matrix(v.B)}`,
      "A × B": v => `${matrix(v.A)} * ${matrix(v.B)}`, "Solve Ax = B": v => `linsolve(${matrix(v.A)}, ${matrix(v.B)})`,
      "Determinant": v => `det(${matrix(v.A)})`, "Inverse": v => `inv(${matrix(v.A)})`,
      "Transpose": v => `transpose(${matrix(v.A)})`, "Rank": v => `rank(${matrix(v.A)})`,
      "Trace": v => `trace(${matrix(v.A)})`, "A²": v => `${matrix(v.A)}^2`
    }
  },
  equations: {
    fields: [["f", "Expression in x", "full", "x^3 - 6x^2 + 11x - 6"], ["a", "From, point or start value", "", "0"], ["b", "To", "", "2"]],
    actions: {
      "Solve = 0": v => `solve(${v.f}, x)`, "Solve near start": v => `solve(${v.f}, x, ${v.a})`,
      "Derivative": v => `diff(${v.f}, x)`, "Slope at point": v => `diff(${v.f}, x, ${v.a})`,
      "Integral": v => `integrate(${v.f}, x)`, "Area from–to": v => `integrate(${v.f}, x, ${v.a}, ${v.b})`,
      "Limit at point": v => `limit(${v.f}, x, ${v.a})`, "Sum from–to": v => `sigma(${v.f}, x, ${v.a}, ${v.b})`
    }
  },
  statistics: {
    fields: [["x", "Data (x values)", "area", "2 4 4 4 5 5 7 9"], ["y", "y values (for best fit line)", "area", "3 5 4 6 8 9 9 12"]],
    actions: {
      "Mean": v => `avg(${list(v.x)})`, "Median": v => `median(${list(v.x)})`, "Sum": v => `sum(${list(v.x)})`,
      "Minimum": v => `min(${list(v.x)})`, "Maximum": v => `max(${list(v.x)})`, "Variance": v => `var(${list(v.x)})`,
      "Std deviation": v => `stdev(${list(v.x)})`, "Best fit line": v => `linreg(${list(v.x)}, ${list(v.y)})`
    }
  },
  converter: {
    fields: [["kind", "Quantity", "full", Object.keys(UNITS)], ["n", "Value", "full", "1"], ["from", "From", "", []], ["to", "To", "", []]],
    actions: {"Convert": v => `conv(${v.n}, ${v.from}, ${v.to})`}
  },
  finance: {
    fields: [["p", "Amount or loan", "full", "100000"], ["r", "Yearly interest %", "", "12"], ["y", "Years", "", "2"]],
    actions: {
      "Monthly loan payment": v => `emi(${v.p}, ${v.r}, (${v.y})*12)`,
      "Total loan cost": v => `emi(${v.p}, ${v.r}, (${v.y})*12) * (${v.y})*12`,
      "Compound (monthly)": v => `compound(${v.p}, ${v.r}, ${v.y}, 12)`,
      "Compound (yearly)": v => `compound(${v.p}, ${v.r}, ${v.y}, 1)`,
      "Simple interest total": v => `simple(${v.p}, ${v.r}, ${v.y})`
    }
  }
};
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const built = {};
function buildTool(name) {
  const spec = TOOLS[name], inputs = {};
  const fields = el("div", {className: "fields"});
  for (const [key, label, kind, start] of spec.fields) {
    const input = Array.isArray(start) ? el("select", {}, ...start.map(o => new Option(o)))
      : el(kind === "area" ? "textarea" : "input", {value: start, spellcheck: false});
    inputs[key] = input;
    fields.append(el("label", {className: kind === "full" ? "full" : ""}, label, input));
  }
  if (name === "converter") {
    const fill = () => {
      const u = UNITS[inputs.kind.value].split(" ");
      for (const s of [inputs.from, inputs.to]) s.replaceChildren(...u.map(o => new Option(o)));
      inputs.to.selectedIndex = 1;
    };
    inputs.kind.onchange = fill;
    fill();
  }
  const asked = el("small"), answer = el("div", {textContent: "Choose what to calculate."});
  answer.className = "";
  const actions = el("div", {className: "actions"}, ...Object.entries(spec.actions).map(([label, make]) =>
    el("button", {textContent: label, onclick: async () => {
      const line = toEngine(make(Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value]))));
      const id = ++seq;
      try {
        const {out} = await post("/run", {line, preview: true});
        const m = out.match(/^= (.+)$/);
        asked.textContent = line;
        answer.className = m ? "" : "error";
        answer.textContent = !m ? (out.startsWith("Error near") ? "Check the values you typed." : out.replace(/^Error: /, ""))
          : m[1].startsWith("[") ? m[1].slice(1, -1).split("; ").join("\n")
          : /^x1 = /.test(m[1]) ? m[1].split(", ").join("\n") : pretty(m[1]);
        if (m) { remember(line, m[1]); explain(line, id); }
      } catch (e) { answer.className = "error"; answer.textContent = OFFLINE; }
    }})));
  return el("div", {className: "tool"}, fields, actions, el("div", {className: "answer"}, asked, answer));
}

const MODES = ["standard", "scientific", "programmer", "graph", "matrix", "equations", "statistics", "converter", "finance"];
function setMode(m) {
  mode = m;
  const calc = document.querySelector(".calc");
  calc.classList.toggle("standard", m === "standard");
  calc.classList.toggle("programmer", m === "programmer");
  const keypad = ["standard", "scientific", "programmer"].includes(m);
  $("pane-calc").hidden = !keypad;
  $("pane-graph").hidden = m !== "graph";
  $("pane-tool").hidden = !TOOLS[m];
  $("more").hidden = m !== "scientific";
  if (keypad) { second = false; drawSci(); preview(); }
  if (TOOLS[m]) { built[m] = built[m] || buildTool(m); $("pane-tool").replaceChildren(built[m]); }
  if (m === "graph") plot();
  [...$("modes").children].forEach(b => b.classList.toggle("on", b.dataset.mode === m));
  try { localStorage.setItem("mode", m); } catch (e) {}
}
$("modes").append(...MODES.map(m => {
  const b = el("button", {textContent: m[0].toUpperCase() + m.slice(1), onclick: () => setMode(m)});
  b.dataset.mode = m;
  return b;
}));

/* Alt + 1 to 9 changes mode */
document.addEventListener("keydown", e => {
  if (e.altKey && /^[1-9]$/.test(e.key)) { e.preventDefault(); setMode(MODES[e.key - 1]); }
});

/* start */
started = true;
try { const t = localStorage.getItem("theme"); if (t) setTheme(t); } catch (e) {}
post("/run", {line: "rad"}).catch(() => show(OFFLINE, "error"));
if (window.innerWidth <= 1100) $("panel").classList.add("closed");
let first = "scientific";
try { first = localStorage.getItem("mode") || first; } catch (e) {}
setMode(MODES.includes(first) ? first : "scientific");

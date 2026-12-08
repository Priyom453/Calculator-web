/* Talks to the Lex/Yacc engine inside the page (calc.js, made by "make web").
   It does the same job as gui.py, so no server is needed. */
function makeBridge(createCalc) {
  // lines that change something must never run as a live preview
  const CHANGES = /=|^\s*(help|quit|exit|deg|rad|grad|vars|funcs|history|clear|prec|tree|hex|bin|oct|table|plot|madd|msub|mc)\b|\brand\b/;
  let out = [];
  const ready = createCalc({print: s => out.push(s), printErr: s => out.push(s)});
  const tidy = (text, max) => String(text).trim().split(/\s+/).join(" ").slice(0, max);

  function graph(run, expr, a, b) {
    a = Number(a); b = Number(b);
    if (!(Number.isFinite(a) && Number.isFinite(b) && a < b))
      return {error: "The start of the range must be smaller than the end."};
    const made = run("graph_(x) = " + tidy(expr, 300));
    if (!made.startsWith("Function")) return {error: made};
    const step = (b - a) / 199, points = [];
    for (const row of run(`table graph_,${a},${b},${step}`).split("\n").slice(1)) {
      const parts = row.trim().split(/\s+/);
      if (parts.length !== 2) continue;
      const y = Number(parts[1]);
      points.push([a + points.length * step, Number.isFinite(y) ? y : null]);
    }
    return {points};
  }

  return async function (path, body) {
    const engine = await ready;
    const run = line => {
      out = [];
      engine.ccall("web_line", null, ["string"], [tidy(line, 4000)]);
      return out.join("\n");
    };
    if (path === "/graph") return graph(run, body.expr, body.a, body.b);
    let line = String(body.line);
    if (body.preview) line = CHANGES.test(line) ? "" : "?" + line;
    else line = line.replace(/^[? ]+/, "");
    return {out: line ? run(line) : ""};
  };
}
if (typeof module !== "undefined") module.exports = makeBridge;

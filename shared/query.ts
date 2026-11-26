// Converts the user's keyword box into a PostgreSQL to_tsquery() expression.
// Supported syntax:
//   accountant AND (remote OR hybrid) NOT intern
//   "senior accountant" -bookkeeper +xero
//   accountant | auditor & !trainee
// Implicit operator between terms is AND. Words are prefix-matched (account → accountant, accounting).

type Tok = { t: "term"; v: string[] } | { t: "and" | "or" | "not" | "lp" | "rp" };

function words(s: string): string[] {
  return (s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 8);
}

function tokenize(input: string): Tok[] {
  const toks: Tok[] = [];
  const re = /"([^"]*)"|\(|\)|&&|\|\||[&|!]|[^\s()"&|!]+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(input))) {
    const raw = m[0];
    if (m[1] !== undefined) { const w = words(m[1]); if (w.length) toks.push({ t: "term", v: w }); continue; }
    if (raw === "(") { toks.push({ t: "lp" }); continue; }
    if (raw === ")") { toks.push({ t: "rp" }); continue; }
    const up = raw.toUpperCase();
    if (up === "AND" || raw === "&" || raw === "&&") { toks.push({ t: "and" }); continue; }
    if (up === "OR" || raw === "|" || raw === "||") { toks.push({ t: "or" }); continue; }
    if (up === "NOT" || raw === "!") { toks.push({ t: "not" }); continue; }
    if (raw.startsWith("-") && raw.length > 1) {
      const w = words(raw.slice(1));
      if (w.length) { toks.push({ t: "not" }); toks.push({ t: "term", v: w }); }
      continue;
    }
    const w = words(raw.replace(/^\+/, ""));
    for (const x of w) toks.push({ t: "term", v: [x] });
  }
  return toks;
}

function termExpr(v: string[]): string {
  if (v.length === 1) return `${v[0]}:*`;
  return `(${v.map((w, i) => (i === v.length - 1 ? `${w}:*` : w)).join(" <-> ")})`;
}

/** Returns a to_tsquery string, or "" when the input has no searchable terms. */
export function buildTsQuery(q: string | null | undefined, exclude?: string | null): string {
  const toks = tokenize(q ?? "");
  // Check parenthesis balance; if broken, drop parens.
  let depth = 0, balanced = true;
  for (const t of toks) { if (t.t === "lp") depth++; if (t.t === "rp") { depth--; if (depth < 0) balanced = false; } }
  if (depth !== 0) balanced = false;
  const seq = balanced ? toks : toks.filter((t) => t.t !== "lp" && t.t !== "rp");

  const out: string[] = [];
  let prevOperand = false; // last emitted item can be followed by a binary operator
  let pendingBinary: "&" | "|" | null = null;
  let pendingNot = false;
  const openStack: number[] = []; // index in out where each "(" was pushed
  for (const t of seq) {
    if (t.t === "and" || t.t === "or") { if (prevOperand) pendingBinary = t.t === "and" ? "&" : "|"; continue; }
    if (t.t === "not") { pendingNot = !pendingNot; continue; }
    if (t.t === "rp") {
      const start = openStack.pop();
      if (start === undefined) continue;
      if (out.length - 1 === start) { out.pop(); continue; } // empty group
      out.push(")");
      prevOperand = true; pendingBinary = null; pendingNot = false;
      continue;
    }
    // operand start: term or "("
    if (prevOperand) out.push(pendingBinary ?? "&");
    pendingBinary = null;
    if (pendingNot) out.push("!");
    pendingNot = false;
    if (t.t === "lp") { openStack.push(out.length); out.push("("); prevOperand = false; continue; }
    if (t.t !== "term") continue;
    out.push(termExpr(t.v));
    prevOperand = true;
  }
  // close any unclosed groups / remove dangling operators
  while (openStack.length) { const s = openStack.pop()!; if (out.length - 1 === s) out.pop(); else out.push(")"); }
  while (out.length && ["&", "|", "!", "("].includes(out[out.length - 1])) out.pop();

  // Excluded keywords: comma separated; a multi-word entry is excluded as a phrase.
  const ex = (exclude ?? "").split(/[,;\n]+/).map((s) => words(s)).filter((w) => w.length);
  for (const w of ex) {
    if (out.length) out.push("&");
    out.push("!", termExpr(w));
  }
  // A query consisting only of negations is valid in Postgres but useless; keep it anyway.
  return out.join(" ").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")");
}

/** Words the user typed (for highlighting) */
export function queryTerms(q: string | null | undefined): string[] {
  return tokenize(q ?? "").flatMap((t) => (t.t === "term" ? t.v : []));
}

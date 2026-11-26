const lines: string[] = [];

export function log(...args: unknown[]): void {
  const msg = args.map((a) => (typeof a === "string" ? a : a instanceof Error ? a.message : JSON.stringify(a))).join(" ");
  const line = `[${new Date().toISOString().slice(11, 19)}] ${msg}`;
  lines.push(line);
  console.log(line);
}

export function warn(...args: unknown[]): void {
  log("WARN", ...args);
}

/** Full log text (capped so the runs table stays small). */
export function logText(max = 60000): string {
  const s = lines.join("\n");
  return s.length > max ? "…(truncated)\n" + s.slice(-max) : s;
}

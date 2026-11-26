// Text helpers shared by the worker and the portal (no DOM / Node specifics).

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—", hellip: "…", bull: "•" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+\d*);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** Convert HTML to readable plain text with line breaks and bullets. */
export function htmlToText(html: string | null | undefined): string {
  if (!html) return "";
  let s = html;
  // Some feeds double-encode HTML
  if (/&lt;(p|div|li|br|ul|strong)/i.test(s)) s = decodeEntities(s);
  s = s
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n• ")
    .replace(/<\/(p|div|h[1-6]|ul|ol|tr|section|article)>/gi, "\n")
    .replace(/<(p|div|h[1-6]|ul|ol|tr|section)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  s = decodeEntities(s);
  return s
    .replace(/\r/g, "")
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const SECTION_HEADS = {
  responsibilities: /^(key\s+)?(responsibilities|duties|what you('|’)?ll do|what you will do|the role|your role|role overview|job duties|major duties|your impact|day[- ]to[- ]day)\b/i,
  qualifications: /^(requirements|qualifications|what you('|’)?ll need|what we('|’)?re looking for|what you bring|skills (and|&) experience|who you are|about you|must[- ]haves?|minimum qualifications|preferred qualifications|experience required|essential criteria)\b/i,
};

/** Extract bullet lists under typical "Responsibilities" / "Requirements" headings. */
export function extractSections(text: string): { responsibilities: string[]; qualifications: string[] } {
  const out = { responsibilities: [] as string[], qualifications: [] as string[] };
  let current: keyof typeof out | null = null;
  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim().replace(/[:：]\s*$/, "");
    if (!line) continue;
    const isBullet = /^([•\-*–▪●◦]|\d+[.)])\s+/.test(line);
    if (!isBullet && line.length < 80) {
      if (SECTION_HEADS.responsibilities.test(line)) { current = "responsibilities"; continue; }
      if (SECTION_HEADS.qualifications.test(line)) { current = "qualifications"; continue; }
      // Any other short heading-like line ends the section
      if (current && /^[A-Z][^.!?]{2,60}$/.test(line) && !/[,;]/.test(line)) { current = null; continue; }
    }
    if (current && isBullet) {
      const item = line.replace(/^([•\-*–▪●◦]|\d+[.)])\s+/, "").trim();
      if (item.length > 3 && out[current].length < 25) out[current].push(item.slice(0, 400));
    }
  }
  return out;
}

export function normalizeForKey(s: string | null | undefined): string {
  return (s ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\b(inc|ltd|llc|limited|gmbh|plc|pvt|private|co|corp|corporation|company|the|s\.a\.|sa|ag|bv|pty)\b\.?/g, " ")
    .replace(/\((m|f|w|d|x)\/(m|f|w|d|x)(\/(m|f|w|d|x))?\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/** Small, dependency-free 53-bit string hash (cyrb53) → hex. Used for fingerprints. */
export function hash53(str: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
}

/** Duplicate fingerprint: same title + company + primary location = same vacancy. */
export function jobFingerprint(title: string, company: string | null | undefined, place: string | null | undefined): string {
  return hash53(`${normalizeForKey(title)}|${normalizeForKey(company)}|${normalizeForKey(place)}`);
}

export function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Whole-word, case-insensitive keyword test that also works for terms like "c#", ".net", "fp&a". */
export function containsTerm(haystackLower: string, term: string): boolean {
  const t = term.toLowerCase().trim();
  if (!t) return false;
  const re = new RegExp(`(^|[^a-z0-9])${escapeRegex(t)}(?=$|[^a-z0-9])`, "i");
  return re.test(haystackLower);
}

export function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s;
}

export function toIso(d: string | number | Date | null | undefined): string | null {
  if (d === null || d === undefined || d === "") return null;
  const date = typeof d === "number" ? new Date(d < 1e12 ? d * 1000 : d) : new Date(d);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Parse "3 days ago", "2 hours ago", "30+ days ago", "yesterday", "today", "just posted". */
export function parseRelativeDate(s: string | null | undefined, now = new Date()): string | null {
  if (!s) return null;
  const t = s.toLowerCase();
  if (/just|today|now|hour|minute/.test(t) && !/day|week|month/.test(t)) {
    const h = t.match(/(\d+)\s*hour/);
    return new Date(now.getTime() - (h ? +h[1] : 0) * 3600e3).toISOString();
  }
  if (/yesterday/.test(t)) return new Date(now.getTime() - 86400e3).toISOString();
  const m = t.match(/(\d+)\+?\s*(day|week|month)/);
  if (!m) return null;
  const mult = m[2] === "day" ? 1 : m[2] === "week" ? 7 : 30;
  return new Date(now.getTime() - +m[1] * mult * 86400e3).toISOString();
}

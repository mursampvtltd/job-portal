import type { SalaryPeriod } from "./types";

/** Fallback FX table: units of currency per 1 USD. The worker refreshes `fx_rates` daily. */
export const DEFAULT_FX: Record<string, number> = {
  USD: 1, EUR: 0.92, GBP: 0.79, CAD: 1.37, AUD: 1.52, NZD: 1.68, INR: 84, PKR: 280, AED: 3.6725, SAR: 3.75, QAR: 3.64, KWD: 0.307,
  BHD: 0.376, OMR: 0.385, SGD: 1.34, MYR: 4.5, ZAR: 18, BRL: 5.5, MXN: 18, JPY: 150, CNY: 7.2, HKD: 7.8, CHF: 0.88, SEK: 10.5, NOK: 10.8,
  DKK: 6.9, PLN: 4.0, EGP: 49, NGN: 1550, KES: 129, PHP: 57, IDR: 15800, THB: 35, VND: 25000, BDT: 120, LKR: 300, TRY: 34, ILS: 3.7,
  KRW: 1380, TWD: 32, ARS: 1000, CLP: 950, COP: 4100, PEN: 3.75, RUB: 95, UAH: 41, RON: 4.6, CZK: 23, HUF: 370,
};

export const CURRENCIES = Object.keys(DEFAULT_FX);

export const PERIOD_TO_MONTH: Record<SalaryPeriod, number> = { hour: 173.33, day: 21.67, week: 4.333, month: 1, year: 1 / 12 };

export const PERIOD_LABEL: Record<SalaryPeriod, string> = { hour: "per hour", day: "per day", week: "per week", month: "per month", year: "per year" };

const SYMBOLS: [RegExp, string][] = [
  [/\bA\$|\bAU\$|\bAUD\b/i, "AUD"], [/\bC\$|\bCA\$|\bCAD\b/i, "CAD"], [/\bNZ\$|\bNZD\b/i, "NZD"], [/\bS\$|\bSGD\b/i, "SGD"], [/\bHK\$|\bHKD\b/i, "HKD"],
  [/\bUS\$|\bUSD\b/i, "USD"], [/€|\bEUR\b|\beuros?\b/i, "EUR"], [/£|\bGBP\b/i, "GBP"], [/₹|\bINR\b|\bRs\.?\s?(?=\d)|\blpa\b|\blakhs?\b/i, "INR"],
  [/\bPKR\b|\bRs\.?\b/i, "PKR"], [/\bAED\b|\bdhs?\b|\bdirhams?\b/i, "AED"], [/\bSAR\b|\briyals?\b/i, "SAR"], [/\bQAR\b/i, "QAR"], [/\bKWD\b/i, "KWD"],
  [/\bBHD\b/i, "BHD"], [/\bOMR\b/i, "OMR"], [/\bCHF\b/i, "CHF"], [/\bSEK\b/i, "SEK"], [/\bNOK\b/i, "NOK"], [/\bDKK\b/i, "DKK"], [/\bPLN\b|zł/i, "PLN"],
  [/\bZAR\b|\bR\s?(?=\d)/, "ZAR"], [/\bBRL\b|R\$/i, "BRL"], [/\bMXN\b/i, "MXN"], [/¥|\bJPY\b/i, "JPY"], [/\bCNY\b|\bRMB\b/i, "CNY"], [/\bMYR\b|\bRM\s?(?=\d)/i, "MYR"],
  [/\bPHP\b|₱/i, "PHP"], [/\bIDR\b|\bRp\.?\s?(?=\d)/i, "IDR"], [/\bTHB\b|฿/i, "THB"], [/\bEGP\b/i, "EGP"], [/\bNGN\b|₦/i, "NGN"], [/\bKES\b/i, "KES"],
  [/\bTRY\b|₺/i, "TRY"], [/\bILS\b|₪/i, "ILS"], [/\bKRW\b|₩/i, "KRW"], [/\bBDT\b|৳/i, "BDT"], [/\$/, "USD"],
];

export function detectCurrency(text: string): string | null {
  for (const [re, cur] of SYMBOLS) if (re.test(text)) return cur;
  return null;
}

export function detectPeriod(text: string): SalaryPeriod | null {
  const t = text.toLowerCase();
  if (/(per|an|a|\/|each)\s*(hour|hr)\b|hourly|\/h\b|p\.?h\.?\b/.test(t)) return "hour";
  if (/(per|a|\/)\s*day\b|daily|day rate|\/d\b/.test(t)) return "day";
  if (/(per|a|\/)\s*week\b|weekly|\/wk\b/.test(t)) return "week";
  if (/(per|a|\/)\s*(month|mo)\b|monthly|\/m\b|p\.?m\.?\b|pcm\b/.test(t)) return "month";
  if (/(per|a|an|\/)\s*(year|annum|yr)\b|annual|annually|yearly|p\.?a\.?\b|\/y\b|lpa\b|ctc\b/.test(t)) return "year";
  return null;
}

function toNumber(raw: string, suffix?: string): number | null {
  const n = parseFloat(raw.replace(/[,\s']/g, ""));
  if (!Number.isFinite(n)) return null;
  const s = (suffix ?? "").toLowerCase();
  if (s === "k") return n * 1000;
  if (s === "m" || s === "mn" || s === "million") return n * 1_000_000;
  if (s === "lpa" || s === "lakh" || s === "lakhs" || s === "l") return n * 100_000;
  return n;
}

export interface ParsedSalary {
  min: number | null;
  max: number | null;
  currency: string | null;
  period: SalaryPeriod | null;
}

/** Parse free-text salary like "$50,000 - $70,000 a year", "AED 15k–20k monthly", "Up to £45k". Returns nulls when absent. */
export function parseSalaryText(text: string | null | undefined, defaultCurrency?: string | null): ParsedSalary {
  const empty: ParsedSalary = { min: null, max: null, currency: null, period: null };
  if (!text) return empty;
  const t = text.replace(/–|—/g, "-");
  if (/competitive|negotiable|doe\b|depending on experience|not disclosed/i.test(t) && !/\d/.test(t)) return empty;
  const nums: number[] = [];
  const re = /(\d{1,3}(?:[,\s']\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*(k|m|mn|million|lpa|lakhs?|l)?\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    const n = toNumber(m[1], m[2]);
    // ignore things that look like years of experience or years ("2025")
    if (n === null) continue;
    const after = t.slice(m.index + m[0].length, m.index + m[0].length + 8).toLowerCase();
    if (/^\s*(\+)?\s*(years?|yrs?)/.test(after)) continue;
    if (n >= 1900 && n <= 2100 && !m[2] && !/[,\s']/.test(m[1])) continue;
    nums.push(n);
  }
  if (!nums.length) return empty;
  let currency = detectCurrency(t) ?? defaultCurrency ?? null;
  // "Rs" is used for INR, PKR, LKR and NPR — trust the job's country when we know it
  if (/\bRs\.?/i.test(t) && defaultCurrency && ["PKR", "INR", "LKR", "NPR"].includes(defaultCurrency)) currency = defaultCurrency;
  let period = detectPeriod(t);
  // Apply a shared "k" suffix: "50-70k"
  if (nums.length >= 2 && /\d\s*-\s*\d+(\.\d+)?\s*k\b/i.test(t) && nums[0] < 1000 && nums[1] >= 1000) nums[0] *= 1000;
  const lo = Math.min(...nums.slice(0, 2));
  const hi = Math.max(...nums.slice(0, 2));
  const upTo = /up to|max(imum)?|<|under/i.test(t) && nums.length === 1;
  const from = /from|starting|min(imum)?|\+|>|over/i.test(t) && nums.length === 1;
  if (!period && currency && (DEFAULT_FX[currency] ?? 1) < 20) {
    // Only infer the period when the magnitude makes it unambiguous for "hard" currencies
    if (hi >= 20000) period = "year";
    else if (hi <= 200) period = "hour";
  }
  return { min: upTo ? null : lo, max: from ? null : hi, currency, period };
}

export function toUsdMonthly(amount: number | null | undefined, currency: string | null | undefined, period: SalaryPeriod | null | undefined, fx: Record<string, number> = DEFAULT_FX): number | null {
  if (amount === null || amount === undefined || !currency || !period) return null;
  const rate = fx[currency.toUpperCase()] ?? DEFAULT_FX[currency.toUpperCase()];
  if (!rate) return null;
  const v = (amount / rate) * PERIOD_TO_MONTH[period];
  // Discard nonsense (bad parses) rather than show fabricated figures
  if (!Number.isFinite(v) || v < 50 || v > 200000) return null;
  return Math.round(v);
}

export function fromUsdMonthly(usdMonthly: number, currency: string, period: SalaryPeriod, fx: Record<string, number> = DEFAULT_FX): number {
  const rate = fx[currency] ?? DEFAULT_FX[currency] ?? 1;
  return (usdMonthly * rate) / PERIOD_TO_MONTH[period];
}

export function formatMoney(n: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: n >= 100 ? 0 : 2 }).format(n);
  } catch {
    return `${currency} ${Math.round(n).toLocaleString("en")}`;
  }
}

export function formatSalaryRange(min: number | null, max: number | null, currency: string | null, period: string | null): string | null {
  if (min === null && max === null) return null;
  const cur = currency ?? "USD";
  const p = period ? ` ${PERIOD_LABEL[period as SalaryPeriod] ?? period}` : "";
  if (min !== null && max !== null && min !== max) return `${formatMoney(min, cur)} – ${formatMoney(max, cur)}${p}`;
  if (min !== null && max === null) return `From ${formatMoney(min, cur)}${p}`;
  if (min === null && max !== null) return `Up to ${formatMoney(max, cur)}${p}`;
  return `${formatMoney((min ?? max)!, cur)}${p}`;
}

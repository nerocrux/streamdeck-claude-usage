import type { UsageSnapshot, UsageErrorKind } from "./usage-client";

const W = 144;
const GREEN = "#4caf7d";
const RED = "#e05555";
const BG = "#1a1a2e";
const FG = "#eeeeee";
const DIM = "#9999aa";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export function formatResetIn(resetsAt: string | null, nowMs: number): string {
  if (!resetsAt) return "";
  const diff = Date.parse(resetsAt) - nowMs;
  if (Number.isNaN(diff)) return "";
  if (diff <= 0) return "now";
  if (diff < HOUR) {
    return `in ${Math.ceil(diff / MIN)}m`;
  }
  if (diff < DAY) {
    let hours = Math.floor(diff / HOUR);
    let minutes = Math.ceil((diff - hours * HOUR) / MIN);
    if (minutes === 60) {
      hours += 1;
      minutes = 0;
    }
    if (hours < 24) {
      return minutes > 0 ? `in ${hours}h ${minutes}m` : `in ${hours}h`;
    }
    return "in 1d";
  }
  let days = Math.floor(diff / DAY);
  let hours = Math.ceil((diff - days * DAY) / HOUR);
  if (hours === 24) {
    days += 1;
    hours = 0;
  }
  return hours > 0 ? `in ${days}d ${hours}h` : `in ${days}d`;
}

function bar(y: number, remaining: number, warnThreshold: number): string {
  const color = remaining < warnThreshold ? RED : GREEN;
  const width = Math.round((W - 24) * remaining / 100);
  return (
    `<rect x="12" y="${y}" width="${W - 24}" height="10" rx="4" fill="#333350"/>` +
    `<rect x="12" y="${y}" width="${width}" height="10" rx="4" fill="${color}"/>`
  );
}

function toDataUrl(inner: string): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}">` +
    `<rect width="${W}" height="${W}" fill="${BG}"/>` + inner + `</svg>`;
  return "data:image/svg+xml;base64," + Buffer.from(svg, "utf8").toString("base64");
}

const FONT = `font-family="sans-serif" font-weight="bold"`;

function row(labelY: number, barY: number, resetY: number, label: string, remaining: number, resetsAt: string | null, warnThreshold: number, nowMs: number): string {
  const reset = formatResetIn(resetsAt, nowMs);
  return (
    `<text x="12" y="${labelY}" ${FONT} font-size="19" fill="${FG}">${label}</text>` +
    `<text x="${W - 12}" y="${labelY}" ${FONT} font-size="19" fill="${FG}" text-anchor="end">${remaining}%</text>` +
    bar(barY, remaining, warnThreshold) +
    (reset ? `<text x="${W - 12}" y="${resetY}" font-family="sans-serif" font-size="16" fill="${DIM}" text-anchor="end">${reset}</text>` : "")
  );
}

export function renderUsage(u: UsageSnapshot, warnThreshold: number, nowMs: number): string {
  return toDataUrl(
    row(24, 30, 58, "5h", u.fiveHourRemaining, u.fiveHourResetsAt, warnThreshold, nowMs) +
    row(94, 100, 128, "7d", u.sevenDayRemaining, u.sevenDayResetsAt, warnThreshold, nowMs)
  );
}

export function renderUsageStale(u: UsageSnapshot, warnThreshold: number, nowMs: number, marker: string): string {
  const content =
    row(24, 30, 58, "5h", u.fiveHourRemaining, u.fiveHourResetsAt, warnThreshold, nowMs) +
    row(94, 100, 128, "7d", u.sevenDayRemaining, u.sevenDayResetsAt, warnThreshold, nowMs);
  return toDataUrl(
    `<g opacity="0.45">${content}</g>` +
    `<text x="${W / 2}" y="14" font-family="sans-serif" font-weight="bold" font-size="12" fill="${RED}" text-anchor="middle">${marker}</text>`
  );
}

const ERROR_LABELS: Record<UsageErrorKind, string> = {
  "no-file": "NO FILE",
  token: "TOKEN",
  api: "API",
  "rate-limited": "LIMIT"
};

export function renderError(kind: UsageErrorKind): string {
  return toDataUrl(
    `<text x="${W / 2}" y="64" ${FONT} font-size="34" fill="${RED}" text-anchor="middle">ERR</text>` +
    `<text x="${W / 2}" y="98" ${FONT} font-size="20" fill="${FG}" text-anchor="middle">${ERROR_LABELS[kind]}</text>`
  );
}

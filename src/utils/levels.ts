export type CanonicalLevel = "FOUNDATION" | "GROUND FLOOR" | "SECOND FLOOR" | "ROOF" | "UNKNOWN";

const MAP: Array<{ re: RegExp; lvl: CanonicalLevel }> = [
  { re: /(foundation|footing|slab|basement|fnd)\b/i, lvl: "FOUNDATION" },
  { re: /(first|ground|main|level\s*1|\bL1\b|1st)\b/i, lvl: "GROUND FLOOR" },
  { re: /(second|upper|level\s*2|\bL2\b|2nd)\b/i, lvl: "SECOND FLOOR" },
  { re: /(roof|roof\s*framing|rfg)\b/i, lvl: "ROOF" },
];

export function normalizeLevel(input?: string | null): CanonicalLevel {
  if (!input) return "UNKNOWN";
  const s = String(input).trim();
  for (const { re, lvl } of MAP) {
    if (re.test(s)) return lvl;
  }
  // Common placeholders
  if (/^l1$/i.test(s)) return "GROUND FLOOR";
  if (/^l2$/i.test(s)) return "SECOND FLOOR";
  if (/unknown|na|n\/a|none/i.test(s)) return "UNKNOWN";
  return "UNKNOWN";
}

export function inferLevelFromSheet(sheetId?: string | null, title?: string | null): CanonicalLevel {
  const hay = [sheetId || "", title || ""].join(" ");
  return normalizeLevel(hay);
}

export function summarizeLevels(levels: string[]): Array<{ level: CanonicalLevel; count: number }> {
  const counts = new Map<CanonicalLevel, number>();
  levels.forEach((l) => {
    const k = normalizeLevel(l);
    counts.set(k, (counts.get(k) || 0) + 1);
  });
  return Array.from(counts.entries()).map(([level, count]) => ({ level, count }));
}

/**
 * Placeholder cover art for courses that have no thumbnail yet (N00 mockup
 * "cv8" covers): a subject colour, a level chip, the course's short name and
 * subtitle, a subject motif and a teacher silhouette.
 *
 * Everything is derived from the course title alone — the platform stores no
 * subject, level or teacher field. Titles in this product read
 * "<name> — <subtitle>" (e.g. "ฟิสิกส์ ม.4 — กลศาสตร์และการเคลื่อนที่").
 * Pure, so server and client agree. Real thumbnails always win.
 */

export type ArtTheme = "math" | "phy" | "chem" | "eng";

export interface CourseArt {
  theme: ArtTheme;
  /** Gradient stops and the accent (chip, motif line, teacher's shirt). */
  from: string;
  to: string;
  accent: string;
  /** "ม.4", "ม.4–6", "TGAT"… or null when the title names no level. */
  level: string | null;
  name: string;
  subtitle: string | null;
  /** The name without its level, e.g. "ฟิสิกส์" — the card kicker's subject. */
  subject: string;
}

const THEMES: Record<ArtTheme, { from: string; to: string; accent: string }> = {
  math: { from: "#16338f", to: "#3a78f2", accent: "#ffd34d" },
  phy: { from: "#0b5e51", to: "#22ad8c", accent: "#d8ff70" },
  chem: { from: "#a83d14", to: "#f08a3c", accent: "#fff0a0" },
  eng: { from: "#4f25a8", to: "#9466ff", accent: "#ffc4ea" },
};

const KEYWORDS: [ArtTheme, RegExp][] = [
  ["phy", /ฟิสิกส์|physics|กลศาสตร์/i],
  ["chem", /เคมี|chem|อะตอม/i],
  ["eng", /อังกฤษ|english|tgat|ielts|toeic|grammar/i],
  ["math", /คณิต|ตรรก|เซต|ฟังก์ชัน|สมการ|พหุนาม|เลขยกกำลัง|แคลคูลัส|math|algebra/i],
];

const ORDER: ArtTheme[] = ["math", "phy", "chem", "eng"];

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

export function themeFor(slug: string, title: string): ArtTheme {
  for (const [theme, re] of KEYWORDS) if (re.test(title)) return theme;
  return ORDER[hash(slug) % ORDER.length];
}

const LEVEL = /ม\.\s?\d(?:\s?[–-]\s?\d)?|TGAT|TPAT\s?\d?|A-Level|O-NET|IELTS|TOEIC|SAT/i;

export function courseArt(slug: string, title: string): CourseArt {
  const theme = themeFor(slug, title);
  const [head, ...rest] = title.split(/\s+[—–-]\s+/);
  const match = title.match(LEVEL)?.[0] ?? null;
  const level = match?.replace(/\s+/g, "").replace("-", "–") ?? null;
  const name = head.trim();
  const subject = (match ? name.replace(match, "") : name).replace(/\s+/g, " ").trim() || name;
  return {
    theme,
    ...THEMES[theme],
    level,
    name,
    subtitle: rest.join(" — ").trim() || null,
    subject,
  };
}

/** "ฟิสิกส์ · ม.4" — the kicker above a course card's title (N00 `k7`). */
export function courseKicker(slug: string, title: string): string {
  const { subject, level } = courseArt(slug, title);
  return level ? `${subject} · ${level}` : subject;
}

/**
 * The teacher shown on placeholder covers. SAMPLE: courses carry no teacher
 * field yet, so every placeholder cover names the mockup's tutor. Swap for
 * the course owner's display name once it is loaded with the course.
 */
export const SAMPLE_TUTOR = "ครูพลอย";

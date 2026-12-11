// Pure scoring functions. No DOM, no storage. Dates are local 'YYYY-MM-DD' strings.

export type Freq = { kind: 'daily' } | { kind: 'weekly'; n: number };
export type Score = number | null; // 0..1, or null when it cannot be counted yet
export type Milestone = { title: string; due: string; done: boolean };

const pad = (n: number) => String(n).padStart(2, '0');
export const toDateStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDate = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const today = () => toDateStr(new Date());
export const addDays = (s: string, n: number) => { const d = parseDate(s); d.setDate(d.getDate() + n); return toDateStr(d); };
export const dayDiff = (a: string, b: string) => Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 864e5);

/** 'daily' or '<n>w' (n times a week, 1..7) */
export function parseFreq(s: string): Freq {
  const m = /^([1-7])w$/.exec(String(s ?? '').trim());
  return m ? { kind: 'weekly', n: Number(m[1]) } : { kind: 'daily' };
}
const perDay = (f: Freq) => (f.kind === 'daily' ? 1 : f.n / 7);

/**
 * Habit strength, after Loop Habit Tracker: exponential smoothing day by day.
 * multiplier = 0.5 ^ (sqrt(frequency) / 13); score = score * m + value * (1 - m).
 * Daily habits: value is 1 on a checked day, 0 otherwise.
 * Weekly habits: value = check-ins in the 7 days ending that day ÷ n, capped at 1.
 * Today is only counted once it is checked, so the score never drops before the day is over.
 */
export function habitStrength(start: string, freq: Freq, checkins: string[], todayStr: string) {
  if (!start || start > todayStr) return null;
  const set = new Set(checkins.filter(d => d >= start && d <= todayStr));
  const last = set.has(todayStr) ? todayStr : addDays(todayStr, -1);
  if (last < start) return null;
  const m = Math.pow(0.5, Math.sqrt(perDay(freq)) / 13);
  let score = 0;
  for (let d = start; d <= last; d = addDays(d, 1)) {
    let v: number;
    if (freq.kind === 'daily') v = set.has(d) ? 1 : 0;
    else { let c = 0; for (let k = 0; k < 7; k++) if (set.has(addDays(d, -k))) c++; v = Math.min(1, c / freq.n); }
    score = score * m + v * (1 - m);
  }
  return { score, done: set.size };
}

/** Current and best streak. Daily habits count days; weekly habits count Saturday-to-Friday weeks that met the target. */
export function streaks(start: string, freq: Freq, checkins: string[], todayStr: string) {
  const set = new Set(checkins.filter(d => d >= start && d <= todayStr));
  if (!start || start > todayStr) return { current: 0, best: 0, unit: freq.kind === 'daily' ? 'day' : 'week' };
  if (freq.kind === 'daily') {
    let best = 0, run = 0;
    for (let d = start; d <= todayStr; d = addDays(d, 1)) { run = set.has(d) ? run + 1 : 0; best = Math.max(best, run); }
    let current = 0, d = set.has(todayStr) ? todayStr : addDays(todayStr, -1);
    while (d >= start && set.has(d)) { current++; d = addDays(d, -1); }
    return { current, best, unit: 'day' as const };
  }
  const weekStart = (s: string) => addDays(s, -((parseDate(s).getDay() + 1) % 7)); // Saturday
  const met = (ws: string) => { let c = 0; for (let k = 0; k < 7; k++) if (set.has(addDays(ws, k))) c++; return c >= freq.n; };
  const first = weekStart(start), thisWeek = weekStart(todayStr);
  let best = 0, run = 0;
  for (let w = first; w <= thisWeek; w = addDays(w, 7)) { run = met(w) ? run + 1 : (w === thisWeek ? run : 0); best = Math.max(best, run); }
  let current = 0, w = met(thisWeek) ? thisWeek : addDays(thisWeek, -7);
  while (w >= first && met(w)) { current++; w = addDays(w, -7); }
  return { current, best, unit: 'week' as const };
}

/** Initiative with a numeric target: actual = current ÷ target; expected follows the calendar. */
export function numericProgress(start: string, end: string, current: number, target: number, todayStr: string) {
  if (!start || !end || !(target > 0) || todayStr < start) return null;
  const total = Math.max(1, dayDiff(start, end));
  const expected = Math.min(1, Math.max(0, dayDiff(start, todayStr) / total));
  const actual = Math.min(1, Math.max(0, (Number(current) || 0) / target));
  return { score: expected === 0 ? 1 : Math.min(1, actual / expected), expected, actual };
}

/** Initiative with dated milestones: actual = done ÷ all; expected = milestones already due ÷ all. */
export function milestoneProgress(start: string, milestones: Milestone[], todayStr: string) {
  if (!start || todayStr < start || !milestones.length) return null;
  const n = milestones.length;
  const actual = milestones.filter(m => m.done).length / n;
  const expected = milestones.filter(m => m.due && m.due <= todayStr).length / n;
  return { score: expected === 0 ? 1 : Math.min(1, actual / expected), expected, actual };
}

/** Weighted average that ignores nulls. Weights default to 1 (kept ready for later). */
export function average(values: Score[], weights?: number[]): Score {
  let sum = 0, w = 0;
  values.forEach((v, i) => { if (v == null) return; const k = weights?.[i] ?? 1; sum += v * k; w += k; });
  return w > 0 ? sum / w : null;
}

/** Pillar = average of habits average and initiatives average. If one side is empty, the other counts 100%. */
export function pillarScore(habits: Score[], initiatives: Score[], weights = { habits: 1, initiatives: 1 }): Score {
  return average([average(habits), average(initiatives)], [weights.habits, weights.initiatives]);
}

/** Overall = average of pillar scores; pillars with no score are excluded. */
export function overallScore(pillars: Score[], weights?: number[]): Score {
  return average(pillars, weights);
}

import { describe, it, expect } from 'vitest';
import { parseFreq, habitStrength, streaks, numericProgress, milestoneProgress, average, pillarScore, overallScore, addDays } from './scoring';

const T = '2027-03-01'; // a Monday
const days = (start: string, idx: number[]) => idx.map(i => addDays(start, i));

describe('parseFreq', () => {
  it('reads daily and weekly', () => {
    expect(parseFreq('daily')).toEqual({ kind: 'daily' });
    expect(parseFreq('3w')).toEqual({ kind: 'weekly', n: 3 });
    expect(parseFreq('9w')).toEqual({ kind: 'daily' });
  });
});

describe('habitStrength (Loop style)', () => {
  it('perfect daily habit builds up gradually: about 80% after a month', () => {
    const start = addDays(T, -30);
    const s = habitStrength(start, { kind: 'daily' }, days(start, Array.from({ length: 30 }, (_, i) => i)), T)!.score;
    expect(s).toBeGreaterThan(0.78);
    expect(s).toBeLessThan(0.84);
  });
  it('recent days weigh more than old ones', () => {
    const start = addDays(T, -40);
    const early = habitStrength(start, { kind: 'daily' }, days(start, Array.from({ length: 20 }, (_, i) => i)), T)!.score;
    const late = habitStrength(start, { kind: 'daily' }, days(start, Array.from({ length: 20 }, (_, i) => i + 20)), T)!.score;
    expect(late).toBeGreaterThan(early);
  });
  it('an unchecked today does not lower the score; a checked today raises it', () => {
    const start = addDays(T, -10);
    const past = days(start, Array.from({ length: 10 }, (_, i) => i));
    const a = habitStrength(start, { kind: 'daily' }, past, T)!.score;
    const b = habitStrength(start, { kind: 'daily' }, [...past, T], T)!.score;
    expect(b).toBeGreaterThan(a);
    expect(habitStrength(start, { kind: 'daily' }, past, addDays(T, -0))!.score).toBe(a);
  });
  it('weekly habit meeting its target builds strength (more slowly, as in Loop)', () => {
    const start = addDays(T, -28);
    const c = [0, 2, 4, 7, 9, 11, 14, 16, 18, 21, 23, 25].map(i => addDays(start, i));
    const w = habitStrength(start, { kind: 'weekly', n: 3 }, c, T)!.score;
    expect(w).toBeGreaterThan(0.55);
  });
  it('not started yet is null', () => {
    expect(habitStrength(addDays(T, 2), { kind: 'daily' }, [], T)).toBeNull();
  });
});

describe('streaks', () => {
  it('daily: current and best', () => {
    const start = addDays(T, -10);
    const r = streaks(start, { kind: 'daily' }, days(start, [0, 1, 2, 3, 5, 7, 8, 9]), T);
    expect(r.best).toBe(4);
    expect(r.current).toBe(3); // days 7, 8, 9 (yesterday); today not yet checked
  });
  it('weekly: counts weeks that met the target', () => {
    const start = '2027-02-06'; // Saturday
    const c = ['2027-02-06', '2027-02-08', '2027-02-13', '2027-02-15', '2027-02-20', '2027-02-27', '2027-02-28'];
    const r = streaks(start, { kind: 'weekly', n: 2 }, c, T);
    expect(r.best).toBe(2);
    expect(r.current).toBe(1);
  });
});

describe('initiatives', () => {
  it('numeric: half the time, 40% done = 80%', () => {
    expect(numericProgress(addDays(T, -50), addDays(T, 50), 80, 200, T)!.score).toBeCloseTo(0.8);
  });
  it('numeric: before start is null, on start day is 100%', () => {
    expect(numericProgress(addDays(T, 1), addDays(T, 30), 0, 10, T)).toBeNull();
    expect(numericProgress(T, addDays(T, 30), 0, 10, T)!.score).toBe(1);
  });
  it('milestones: 1 done of 2 due = 50%, none due = 100%', () => {
    const ms = [
      { title: 'a', due: addDays(T, -20), done: true },
      { title: 'b', due: addDays(T, -1), done: false },
      { title: 'c', due: addDays(T, 30), done: false },
    ];
    expect(milestoneProgress(addDays(T, -40), ms, T)!.score).toBeCloseTo(0.5);
    expect(milestoneProgress(addDays(T, -40), [{ title: 'x', due: addDays(T, 5), done: false }], T)!.score).toBe(1);
  });
});

describe('aggregation', () => {
  it('average ignores nulls and accepts weights', () => {
    expect(average([0.5, null, 1])).toBeCloseTo(0.75);
    expect(average([null, null])).toBeNull();
    expect(average([1, 0], [3, 1])).toBeCloseTo(0.75);
  });
  it('pillar: equal halves; an empty side lets the other count 100%', () => {
    expect(pillarScore([1, 0.5], [0.5])).toBeCloseTo(0.625);
    expect(pillarScore([0.6], [])).toBeCloseTo(0.6);
    expect(pillarScore([], [])).toBeNull();
  });
  it('overall excludes pillars without a score', () => {
    expect(overallScore([0.8, null, 0.4])).toBeCloseTo(0.6);
  });
});

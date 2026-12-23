// Schedule logic (what's planned, moved, done) and progress statistics.
import { state, peekDay } from './store.js';
import * as U from './util.js';
import { flatten, totalSec } from './timer.js';
import { ILL, STUDIO, FIT } from './media.js';

export const CORE = ['strengthA', 'strengthB', 'fullBody', 'tueRun', 'sunRun', 'engine', 'homeCardio'];
export const isCore = (k) => CORE.includes(k);
export const isCricket = (k) => /^cricket/.test(k);
export const isOptional = (k) => k === 'floating' || k === 'stretch';
export const NUTRITION_ITEMS = [
  { key: 'shake', label: 'Protein shake' },
  { key: 'protein', label: 'Protein target hit' },
  { key: 'water', label: 'Water 3 L' },
  { key: 'veg', label: 'Veg with lunch and dinner' },
  { key: 'steps', label: 'Steps 8,000+' },
];

// ---- weeks ----------------------------------------------------------------------
export const weekCount = () => state.program.weeks.length;
export function weekNum(iso) {
  const d = U.diffDays(state.settings.startDate, iso);
  if (d < 0) return null;
  const n = Math.floor(d / 7) + 1;
  return n <= weekCount() ? n : null;
}
export const week = (n) => state.program.weeks[n - 1];
export const weekStart = (n) => U.addDays(state.settings.startDate, (n - 1) * 7);
export const weekDays = (n) => Array.from({ length: 7 }, (_, i) => U.addDays(weekStart(n), i));
export function currentWeek() {
  const t = U.today();
  const n = weekNum(t);
  if (n) return n;
  return t < state.settings.startDate ? 1 : weekCount();
}

// ---- planned items ----------------------------------------------------------------
function baseItem(iso) {
  const n = weekNum(iso);
  if (!n) return null;
  // A week can override single days (null = walk-only day).
  const days = week(n).days || {};
  const wd = U.dow(iso);
  const key = wd in days ? days[wd] : state.program.template[wd];
  if (!key) return null;
  return { id: `${iso}:${key}`, key, origDate: iso, date: iso, week: n };
}

export function itemsOn(iso) {
  const out = [];
  const b = baseItem(iso);
  if (b && !state.moves[b.id]) out.push(b);
  // One-off extra sessions (e.g. a trial before week 1).
  for (const x of state.program.extraSessions || []) {
    if (x.date === iso) out.push({ id: `${iso}:${x.key}`, key: x.key, origDate: iso, date: iso, week: x.week || weekNum(iso) || 1, extra: x });
  }
  for (const [id, to] of Object.entries(state.moves)) {
    if (to !== iso) continue;
    const [orig, key] = id.split(':');
    out.push({ id, key, origDate: orig, date: iso, week: weekNum(orig), movedFrom: orig });
  }
  // A make-up session replaces the optional one.
  if (out.some((i) => i.movedFrom && isCore(i.key))) return out.filter((i) => !isOptional(i.key));
  return out;
}

export function movedAway(iso) {
  const b = baseItem(iso);
  return b && state.moves[b.id] ? { ...b, to: state.moves[b.id] } : null;
}

export const extraFor = (date, key) => (state.program.extraSessions || []).find((x) => x.date === date && x.key === key) || null;

export function findItem(planId) {
  const [orig, key] = planId.split(':');
  const x = extraFor(orig, key);
  if (x) return { id: planId, key, origDate: orig, date: orig, week: x.week || weekNum(orig) || 1, extra: x };
  const to = state.moves[planId];
  return { id: planId, key, origDate: orig, date: to || orig, week: weekNum(orig), movedFrom: to ? orig : undefined };
}

export const activityFor = (planId) => state.activities.find((a) => a.planId === planId);

export function statusOf(item, t = U.today()) {
  if (activityFor(item.id)) return 'done';
  if (state.skips[item.id]) return 'skipped';
  if (item.key === 'stretch') return peekDay(item.date)?.mobility ? 'done' : item.date < t ? 'past' : 'optional';
  if (item.key === 'floating') return item.date < t ? 'past' : 'optional';
  if (isCricket(item.key)) return item.date < t ? 'unlogged' : item.date === t ? 'today' : 'planned';
  if (item.date < t) return 'missed';
  return item.date === t ? 'today' : 'planned';
}

// Days in the same program week, from today on, with no core session or cricket already.
export function freeDays(item, from = U.today()) {
  const res = [];
  for (const d of weekDays(item.week)) {
    if (d < from || d === item.date) continue;
    // This block names its own cricket and rest days, so any other day is fair game.
    if (!week(item.week).ex && !state.settings.trainingDays.includes(U.dow(d))) continue;
    if (d < (state.settings.firstDay || d)) continue;
    if (itemsOn(d).some((i) => isCore(i.key) || isCricket(i.key))) continue;
    res.push(d);
  }
  return res;
}

export function moveItem(planId, to) {
  const orig = planId.split(':')[0];
  if (!to || to === orig) delete state.moves[planId];
  else state.moves[planId] = to;
  delete state.skips[planId];
}

export function missedThisWeek(t = U.today()) {
  const n = weekNum(t);
  if (!n) return [];
  const out = [];
  for (const d of weekDays(n)) {
    if (d >= t) break;
    for (const i of itemsOn(d)) if (isCore(i.key) && statusOf(i, t) === 'missed') out.push(i);
  }
  return out;
}

// ---- session descriptions ---------------------------------------------------------
export function sessionInfo(key, n) {
  const w = week(n) || week(1);
  const P = state.program;
  switch (key) {
    case 'strengthA':
    case 'strengthB':
    case 'fullBody': {
      const s = P.strength[key];
      // The week can carry its own exercise list (phases use different movements). Finishers are only in block 1.
      const def = { ...s, exercises: w.ex?.[key] || s.exercises };
      return { type: 'strength', title: s.title, subtitle: s.subtitle, minutes: s.minutes, rounds: w.rounds, finisher: (key === 'strengthA' ? w.finA : key === 'strengthB' ? w.finB : null) || null, def };
    }
    case 'homeCardio':
      return { type: 'engine', title: w.cardio?.test ? 'Row test' : 'Easy cardio', subtitle: w.cardio?.title || 'Easy bike and row', minutes: w.cardio?.minutes, flow: w.cardio };
    case 'engine':
      return { type: 'engine', title: 'Fitness', subtitle: w.engine?.title || 'Row, bike, core and stretch', minutes: w.engine?.minutes, flow: w.engine };
    case 'stretch':
      return { type: 'stretch', title: 'Long stretch', subtitle: 'Optional. A slow full-body mobility flow to keep you loose' };
    case 'tueRun':
      return { type: 'run', title: 'Run', subtitle: w.tue.title, minutes: w.tue.minutes, run: w.tue };
    case 'sunRun':
      return { type: 'run', title: w.ex ? 'Easy run' : 'Long easy run', subtitle: (w.sun || w.tue).title, minutes: (w.sun || w.tue).minutes, run: w.sun || w.tue };
    case 'floating':
      return { type: 'floating', title: P.floating.title, subtitle: P.floating.subtitle };
    case 'cricketTraining':
      return { type: 'cricket', title: 'Cricket training', subtitle: 'Log it when you get home' };
    case 'cricketGame':
      return { type: 'cricket', title: 'Cricket game', subtitle: 'Long day - see the game-day fuelling list' };
    case 'cricketT20':
      return { type: 'cricket', title: 'T20 match', subtitle: 'Midweek game. That is your session for today' };
    case 'cricketDouble':
      return { type: 'cricket', title: 'T20 double header', subtitle: 'Two games. Eat and drink between them' };
    default:
      return { type: 'other', title: key, subtitle: '' };
  }
}

export const exerciseById = (id) => state.program.exercises.find((e) => e.id === id);

// Name, unit for this week (handles "single-leg from week 4" style progressions).
export function exerciseForWeek(ex, n) {
  if (ex.fromWeek && n >= ex.fromWeek && ex.laterName) return { ...ex, name: ex.laterName, unit: ex.laterUnit || ex.unit, baseName: ex.name };
  return ex;
}

export function fmtTarget(ex) {
  const r = ex.min === ex.max ? `${ex.max}` : `${ex.min} - ${ex.max}`;
  return { reps: `${r} reps`, each: `${r} each side`, sec: `${r} sec`, secEach: `${r} sec each side`, m: `${r} m` }[ex.unit] || r;
}

// ---- strength progression -----------------------------------------------------------
export function exerciseHistory(name) {
  const out = [];
  for (const a of state.activities) {
    if (a.type !== 'strength' || !a.exercises) continue;
    for (const e of a.exercises) {
      if (e.name === name && e.reps && e.reps.some((r) => r != null)) {
        out.push({ date: a.date, weight: e.weight, reps: e.reps.filter((r) => r != null), rounds: a.rounds, effort: a.effort });
      }
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}

export function prevWeight(w) {
  if (w == null) return null;
  const all = [...state.settings.dumbbellSingles, ...state.settings.dumbbellPairs].sort((a, b) => b - a);
  return all.find((x) => x < w) ?? null;
}

export function nextWeight(w) {
  if (w == null) return null;
  const all = [...state.settings.dumbbellSingles, ...state.settings.dumbbellPairs].sort((a, b) => a - b);
  return all.find((x) => x > w) ?? null;
}

// Rule: last time all rounds were at the top of the rep range and effort was 6 or under.
export function readyToGoUp(ex, name, beforeDate = '9999-12-31') {
  const h = exerciseHistory(name).filter((x) => x.date < beforeDate);
  const last = h[h.length - 1];
  if (!last) return null;
  const allTop = last.reps.length >= (last.rounds || 1) && last.reps.every((r) => r >= ex.max);
  if (!allTop || last.effort == null || last.effort > 6) return null;
  let suggestion;
  if (ex.unit === 'sec' || ex.unit === 'secEach') suggestion = ex.load && last.weight ? `Go to ${nextWeight(last.weight) ?? last.weight + 2.5} kg or add 10 sec` : 'Add 10 sec or a harder variation';
  else if (ex.load && last.weight) suggestion = `Go to ${nextWeight(last.weight) ?? last.weight + 2.5} kg`;
  else suggestion = 'Use a harder variation, a slower tempo or a heavier band';
  return { last, suggestion };
}

// ---- weight ---------------------------------------------------------------------------
export function weights() {
  return Object.entries(state.days)
    .filter(([, d]) => d.weight != null)
    .map(([date, d]) => ({ date, w: d.weight }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

export function avg7(iso, list = weights()) {
  const from = U.addDays(iso, -6);
  const xs = list.filter((p) => p.date >= from && p.date <= iso).map((p) => p.w);
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}

export function targetAt(iso) {
  const s = state.settings;
  const total = U.diffDays(s.startDate, s.goalDate);
  const t = Math.min(Math.max(U.diffDays(s.startDate, iso), 0), total);
  return s.startWeight + (s.goalWeight - s.startWeight) * (t / total);
}

// Least-squares trend over the last 21 days of weigh-ins, projected to the goal date.
export function projection(list = weights()) {
  if (list.length < 3) return null;
  const lastDate = list[list.length - 1].date;
  const pts = list.filter((p) => U.diffDays(p.date, lastDate) <= 21);
  if (pts.length < 3 || U.diffDays(pts[0].date, lastDate) < 4) return null;
  const xs = pts.map((p) => U.diffDays(state.settings.startDate, p.date));
  const ys = pts.map((p) => p.w);
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
  const slope = den ? num / den : 0;
  const goalX = U.diffDays(state.settings.startDate, state.settings.goalDate);
  return { value: my + slope * (goalX - mx), slopePerWeek: slope * 7, fromDate: pts[0].date, lastX: xs[n - 1], at: (x) => my + slope * (x - mx) };
}

export function weekAvg(n, list = weights()) {
  const days = weekDays(n);
  const xs = list.filter((p) => p.date >= days[0] && p.date <= days[6]).map((p) => p.w);
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}

// ---- runs and weekly numbers ---------------------------------------------------------------
export const runs = () => state.activities.filter((a) => a.type === 'run' && a.distanceKm > 0).sort((a, b) => (a.date < b.date ? -1 : 1));

export function kmBetween(from, to) {
  return runs().filter((r) => r.date >= from && r.date <= to).reduce((s, r) => s + (r.distanceKm || 0), 0);
}

export function nutritionScore(iso) {
  const d = peekDay(iso);
  if (!d) return 0;
  return NUTRITION_ITEMS.filter((i) => d.n?.[i.key]).length;
}

export function weekSummary(n, t = U.today()) {
  const days = weekDays(n);
  const elapsed = days.filter((d) => d <= t);
  const list = weights();
  const avg = weekAvg(n, list);
  const prev = n > 1 ? weekAvg(n - 1, list) : state.settings.startWeight;
  let done = 0, planned = 0;
  for (const d of days) {
    for (const i of itemsOn(d)) {
      if (!isCore(i.key)) continue;
      planned++;
      if (statusOf(i, t) === 'done') done++;
    }
  }
  const walkDays = elapsed.filter((d) => peekDay(d)?.walk).length;
  const mobilityDays = elapsed.filter((d) => peekDay(d)?.mobility).length;
  const ticks = elapsed.reduce((s, d) => s + nutritionScore(d), 0);
  const nutritionPct = elapsed.length ? Math.round((ticks / (elapsed.length * NUTRITION_ITEMS.length)) * 100) : 0;
  return {
    n, days, avg, prev, change: avg != null && prev != null ? avg - prev : null,
    done, planned, km: kmBetween(days[0], days[6]), mobilityDays, walkDays, elapsed: elapsed.length, nutritionPct,
  };
}

// Coaching rules applied at the weekly check-in.
export function coaching(n) {
  const msgs = [];
  const s = weekSummary(n);
  if (s.avg == null) {
    msgs.push({ tone: 'info', text: 'Log a few morning weigh-ins this week to get coaching feedback.' });
    return msgs;
  }
  const drop = s.change != null ? -s.change : null;
  // Weekly loss the plan needs, and the point below which a week counts as slow.
  const st = state.settings;
  const need = Math.max(0, U.round1(((st.startWeight - st.goalWeight) / Math.max(1, U.diffDays(st.startDate, st.goalDate))) * 7));
  const slow = Math.min(0.4, Math.max(0.1, U.round1(need / 2)));
  if (n === 1) {
    msgs.push({ tone: 'info', text: 'Week 1 often shows a bigger drop from water and glycogen. Don\'t overreact to it either way.' });
  }
  if (n >= 2 && drop != null && drop > 1) {
    msgs.push({ tone: 'warn', text: `Down ${U.round1(drop)} kg this week. That's faster than needed. Add about 150 kcal a day (e.g. an extra fist of carbs on run days) to protect energy and muscle.` });
  }
  if (n >= 2 && drop != null && drop < slow) {
    const p = weekSummary(n - 1);
    const prevDrop = p.change != null ? -p.change : null;
    if (prevDrop != null && prevDrop < slow) {
      msgs.push({ tone: 'warn', text: 'Two slow weeks in a row on the scales. If your waist and photos have not changed either, cut about 150 kcal a day (e.g. drop the granola and half the rice) or add 2,000 steps a day.' });
    } else {
      msgs.push({ tone: 'info', text: `Down ${U.round1(Math.max(drop, 0))} kg this week. One slow week is normal. If next week is slow too, adjust.` });
    }
  }
  if (drop != null && drop >= slow && (n === 1 || drop <= 1)) {
    msgs.push({ tone: 'good', text: `Down ${U.round1(drop)} kg. On track - the plan needs about ${need} kg a week. Keep doing what you're doing.` });
  }
  return msgs;
}

// ---- streaks ------------------------------------------------------------------------------
function streak(test, t = U.today()) {
  let d = test(t) ? t : U.addDays(t, -1);
  let n = 0;
  while (test(d)) { n++; d = U.addDays(d, -1); }
  return n;
}
export function streaks() {
  return {
    mobility: streak((d) => !!peekDay(d)?.mobility),
    weighIn: streak((d) => peekDay(d)?.weight != null),
    nutrition: streak((d) => nutritionScore(d) >= 4),
  };
}

// ---- mobility routine ---------------------------------------------------------------------
// Rotates through the drill list. Calf stretch every day (calf care). 8 - 10 min, longer on stretch days.
export function mobilityRoutine(iso) {
  const list = state.program.mobility;
  const long = weekNum(iso) && week(weekNum(iso)).ex ? itemsOn(iso).some((i) => i.key === 'stretch') : [5, 0].includes(U.dow(iso));
  const targetSec = long ? 15 * 60 : 9 * 60;
  const calf = list.find((m) => m.id === 'calfWall');
  const others = list.filter((m) => m !== calf);
  const offset = others.length ? (Math.abs(U.diffDays('2026-01-05', iso)) * 3) % others.length : 0;
  const picks = calf ? [calf] : [];
  let total = calf ? calf.hold * calf.sides + 10 : 0;
  for (let i = 0; i < others.length * 2 && total < targetSec; i++) {
    const m = others[(offset + i) % others.length];
    if (i >= others.length && picks.includes(m) && !long) break;
    picks.push(m);
    total += m.hold * m.sides + 10;
  }
  return { drills: picks, minutes: Math.round(total / 60), long };
}

export function mobilitySegments(drills) {
  const segs = [];
  for (const m of drills) {
    if (m.sides === 2) {
      segs.push({ l: `${m.name} - left`, s: m.hold, k: 'hold', cue: m.cue, img: imgFor(m.name) });
      segs.push({ l: `${m.name} - right`, s: m.hold, k: 'hold', cue: m.cue, img: imgFor(m.name) });
    } else segs.push({ l: m.name, s: m.hold, k: 'hold', cue: m.cue, img: imgFor(m.name) });
    segs.push({ l: 'Change', s: 5, k: 'rest' });
  }
  segs.pop();
  return segs;
}

// ---- exercise photos -------------------------------------------------------------------------
// imgFor returns a key: "ai:<key>" for a studio photo, "ill:<name>" for an illustration, "ex:<id>" for a gym photo.
// imgSrc turns a key into a file. Studio photos are the default (settings.visuals).
const mode = () => (['ill', 'photos'].includes(state.settings.visuals) ? state.settings.visuals : 'studio');
const useIll = () => mode() === 'ill';
export function imgFor(name) {
  if (!name) return null;
  if (mode() === 'studio' && STUDIO[name]) return `ai:${STUDIO[name]}`;
  if (useIll() && ILL[name]) return `ill:${name}`;
  const id = state.program.exerciseImages?.[name];
  return id ? `ex:${id}` : null;
}
export const isIll = (key) => !!key && key.startsWith('ill:');
// Inline style that frames the whole figure of a studio photo (see .fit in app.css).
export const fitVars = (key) => { const [a, b] = FIT[key.slice(3)] || [0, 1]; return `--t:${a};--b:${b}`; };
export const isStudio = (key) => !!key && key.startsWith('ai:');
// Frame 0 is the start position, frame 1 the end position (illustrations with one pose use it for both).
export function imgSrc(key, frame = 1) {
  if (!key) return '';
  if (key.startsWith('ai:')) return `img/ai/${key.slice(3)}.jpg`;
  if (isIll(key)) {
    const [id, frames] = ILL[key.slice(4)];
    return `img/ill/${id}-${frames[Math.min(frame, frames.length - 1)]}.webp`;
  }
  return `img/ex/${key.slice(3)}-${frame}.jpg`;
}
export const isStill = (key) => !!key && (key.startsWith('ai:') || (isIll(key) && ILL[key.slice(4)][1].length === 1));
// Studio photo or illustration for a whole session type (run, bike, row); photos mode has none.
export const typeImg = (t) => (mode() === 'studio' && STUDIO[`_${t}`] ? `ai:${STUDIO[`_${t}`]}` : useIll() && ILL[`_${t}`] ? `ill:_${t}` : null);

// ---- guided strength sessions -------------------------------------------------------------------
// Weight to use for an exercise: last time's weight, or the next one up if "ready to go up".
export function suggestedWeight(ex, name, date) {
  const h = exerciseHistory(name).filter((x) => x.date < date);
  const last = h[h.length - 1];
  if (!last || !last.weight) return null;
  return readyToGoUp(ex, name, date) ? nextWeight(last.weight) ?? last.weight : last.weight;
}

// Builds the timed sequence: warm-up, rounds of timed sets with changeovers, round rests,
// finisher and cool-down. compress = shorter rests so more rounds fit the time budget.
// short = the 15 minute version: warm-up, one round, short cool-down.
export function guidedStrength(key, n, rounds, date, compress = false, names = null, short = false) {
  const info = sessionInfo(key, n);
  const T = state.settings.timing;
  const tr = compress ? Math.min(T.transition, 10) : T.transition;
  const w = week(n) || {};
  const baseRest = w.roundRest ?? T.roundRest;
  const rest = compress ? Math.min(baseRest, 60) : baseRest;
  const cool = short ? 60 : compress ? Math.min(T.cooldown, 120) : T.cooldown;
  const exs = info.def.exercises.map((id) => exerciseById(id)).filter(Boolean).map((e) => exerciseForWeek(e, n));
  const warm = info.def.warmupSteps;
  const segs = warm?.length
    ? warm.map((x) => ({ l: x.l, s: x.s, k: 'warm', cue: x.cue, img: imgFor(x.l), sec: 'Warm-up' }))
    : [{ l: 'Warm-up', s: T.warmup, k: 'warm', cue: info.def.warmup, sec: 'Warm-up' }];
  for (let r = 1; r <= rounds; r++) {
    exs.forEach((ex, i) => {
      const name = names?.[i] || ex.name;
      const img = imgFor(name);
      const kg = ex.load ? suggestedWeight(ex, name, date) : null;
      const sub = `${fmtTarget(ex)}${kg ? ` - ${kg} kg` : ''}`;
      const timed = ex.unit === 'sec' || ex.unit === 'secEach';
      const sides = ex.unit === 'each' || ex.unit === 'secEach';
      const work = ex.work || (timed ? ex.max : sides ? T.sideWork : T.work);
      const sec = `Round ${r}`;
      // Exercise details so the player can log each set.
      const set = { ex: i, exId: ex.id, name, max: ex.max, unit: ex.unit, load: !!ex.load, kg };
      segs.push({ l: `Get ready: ${name}`, s: tr, k: 'ready', img, sub, round: r, rounds, sec });
      if (sides) {
        segs.push({ l: name, s: work, k: 'work', img, sub: `Left side - ${sub}`, cue: ex.cue, round: r, rounds, sec, ...set, side: 'left' });
        segs.push({ l: 'Switch sides', s: T.switchSec, k: 'switch', img, round: r, rounds, sec });
        segs.push({ l: name, s: work, k: 'work', img, sub: `Right side - ${sub}`, cue: ex.cue, round: r, rounds, sec, ...set, side: 'right' });
      } else {
        segs.push({ l: name, s: work, k: 'work', img, sub, cue: ex.cue, round: r, rounds, sec, ...set });
      }
    });
    if (r < rounds) segs.push({ l: 'Round rest - water and breathe', s: rest, k: 'rest', img: imgFor(names?.[0] || exs[0]?.name), sub: `Round ${r + 1} of ${rounds} next: ${names?.[0] || exs[0]?.name}`, sec: `Round ${r}` });
  }
  const finImg = info.finisher ? typeImg(/row/i.test(info.finisher.label) ? 'row' : 'bike') : null;
  if (info.finisher && !short) segs.push({ l: 'Set up for the finisher', s: 30, k: 'ready', sub: info.finisher.label, fin: true, sec: 'Finisher', img: finImg });
  if (info.finisher && !short) for (const s of flatten(info.finisher.segments)) segs.push({ ...s, img: s.img || finImg, fin: true, sec: 'Finisher', round: undefined, rounds: undefined, finRound: s.round, finRounds: s.rounds });
  segs.push({ l: 'Cool-down stretch', s: cool, k: 'hold', cue: 'Hip flexors, hamstrings, chest and shoulders. Slow breathing.', sec: 'Cool-down', img: imgFor('Kneeling hip flexor stretch') });
  return { segs, total: totalSec(segs), rounds, compress, info };
}

// Round options with their length, and the best fit for the time budget.
export function guidedOptions(key, n, date) {
  const info = sessionInfo(key, n);
  const budget = (state.settings.timing.sessionMinutes + 4) * 60;
  const planned = extraFor(date, key)?.rounds ?? info.rounds;
  const opts = [];
  for (let r = 2; r <= Math.max(4, planned); r++) {
    const normal = guidedStrength(key, n, r, date);
    opts.push({ rounds: r, compress: false, min: Math.round(normal.total / 60) });
  }
  let best = null;
  for (let r = planned; r >= 2 && !best; r--) {
    if (guidedStrength(key, n, r, date).total <= budget) best = { rounds: r, compress: false };
    else if (guidedStrength(key, n, r, date, true).total <= budget) best = { rounds: r, compress: true };
  }
  best = best || { rounds: 2, compress: false };
  best.min = Math.round(guidedStrength(key, n, best.rounds, date, best.compress).total / 60);
  return { opts, best, planned };
}

// ---- fitness sessions and 15 minute versions ----------------------------------------------------
// Give each step its own photo: rower, bike or the exercise shown.
export function flowSegments(segments) {
  let machine = 'row';
  return flatten(segments).map((sg) => {
    if (/row/i.test(sg.l)) machine = 'row';
    else if (/bike|spin/i.test(sg.l)) machine = 'bike';
    return { ...sg, img: imgFor(sg.l) || typeImg(machine) };
  });
}
const sg = (l, s, k) => ({ l, s, k });
export const SHORT_RUN = [sg('Brisk walk warm-up', 120, 'warm'), { x: 4, items: [sg('Run easy', 120, 'run'), sg('Walk', 45, 'walk')] }, sg('Walk cool-down', 120, 'cool')];
export const SHORT_CARDIO = [sg('Easy BikeErg', 420, 'easy'), sg('Easy row', 300, 'easy'), sg('Easy spin', 180, 'easy')];
// The optional run that can replace easy cardio in a week.
export const runOption = (item) => (item.key === 'homeCardio' ? week(item.week)?.tue || null : null);
export const SHORT_ENGINE = [sg('Easy row', 120, 'warm'), { x: 5, items: [sg('Row hard', 30, 'hard'), sg('Row easy', 60, 'easy')] },
  sg('Dead bug', 45, 'hold'), sg('Side plank', 45, 'hold'), sg('Plank shoulder taps', 45, 'hold'), sg('Kneeling hip flexor stretch', 60, 'cool'), sg("Child's pose", 60, 'cool')];

// ---- daily wins ---------------------------------------------------------------------------------
// The five (or four) things to tick each day. 3 or more makes it a good day and keeps the streak alive.
export const GOOD_DAY = 3;
export function wins(iso) {
  const d = peekDay(iso);
  const main = itemsOn(iso).find((i) => isCore(i.key)) || itemsOn(iso).find((i) => isCricket(i.key));
  const out = [{ key: 'walk', label: 'Walk', done: !!d?.walk }];
  if (main) out.push({ key: 'session', label: isCricket(main.key) ? 'Cricket' : 'Session', done: !!activityFor(main.id), item: main });
  out.push({ key: 'mobility', label: 'Mobility', done: !!d?.mobility });
  out.push({ key: 'food', label: 'Food', done: nutritionScore(iso) >= 4, part: nutritionScore(iso) / 4 });
  out.push({ key: 'weigh', label: 'Weigh-in', done: d?.weight != null });
  return out;
}
export const winCount = (iso) => wins(iso).filter((w) => w.done).length;
export function winStats(t = U.today()) {
  const good = (d) => winCount(d) >= GOOD_DAY;
  const dates = Object.keys(state.days).concat(state.activities.filter((a) => a.source !== 'strava').map((a) => a.date)).filter((d) => d <= t).sort();
  let best = 0, run = 0;
  if (dates.length) for (let d = dates[0]; d <= t; d = U.addDays(d, 1)) { run = good(d) ? run + 1 : 0; best = Math.max(best, run); }
  const mon = U.mondayOf(t);
  const week7 = Array.from({ length: 7 }, (_, i) => { const d = U.addDays(mon, i); return { d, n: winCount(d), of: wins(d).length }; });
  return { streak: streak(good, t), best, week7, week: week7.reduce((a, x) => a + (x.d <= t ? x.n : 0), 0) };
}

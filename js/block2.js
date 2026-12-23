// Block 2: lead-in from Fri 1 January 2027, then 15 weeks from Mon 18 January to Sun 2 May (back at work Mon 3 May).
// Four main sessions a week (Strength A, easy cardio, Strength B, fitness) plus a daily walk, built around cricket.
// Everything can be done at home with a baby around. Runs are optional: each week's run (tue) can be swapped in for easy cardio.

const seg = (l, min, k) => ({ l, s: Math.round(min * 60), k });
const rep = (x, items, dropLast = false) => ({ x, dropLast, items });
const warmWalk = (min = 3) => seg('Brisk walk warm-up', min, 'warm');
const coolWalk = (min = 3) => seg('Walk cool-down', min, 'cool');
const minutesOf = (segs) => Math.round(segs.reduce((a, s) => a + (s.x
  ? s.items.reduce((b, i) => b + i.s, 0) * s.x - (s.dropLast ? s.items[s.items.length - 1].s : 0) : s.s), 0) / 60);

// ---- runs ----------------------------------------------------------------------
const run = (title, kind, segments, extra = {}) => ({ title, kind, minutes: minutesOf(segments), segments, ...extra });
const runWalk = (x, r, w) => run(`${x} x (${r} min run / ${w} min walk)`, 'runwalk',
  [warmWalk(), rep(x, [seg('Run easy', r, 'run'), seg('Walk', w, 'walk')], true), coolWalk()]);
const strides = rep(4, [seg('Stride - fast and relaxed', 20 / 60, 'stride'), seg('Walk back', 40 / 60, 'walk')]);
const steady = (min, withStrides = false) => run(`${min} min easy${withStrides ? ' plus 4 x 20 sec strides' : ''}`, 'easy',
  [warmWalk(), seg('Easy run - under HR cap', min, 'run'), ...(withStrides ? [strides] : []), coolWalk()]);
const tempo = (x, jog) => run(`10 min easy, ${x} x 5 min tempo with ${jog} min jog, 5 min easy`, 'tempo',
  [seg('Easy run warm-up', 10, 'run'), rep(x, [seg('Tempo - comfortably hard', 5, 'tempo'), seg('Jog recovery', jog, 'jog')], true), seg('Easy run cool-down', 5, 'run')]);
const test5k = { title: '5 km check: warm up, then run it strong and steady', kind: 'race', km: 5, minutes: 45,
  segments: [warmWalk(5), { l: 'Easy run to 5 km - tap Next when done', s: 0, k: 'run' }, coolWalk(5)] };

// ---- fitness (Friday: rower, bike, core, stretch - easy on the legs before a game) ---------
const dur = (min) => (min < 1 ? `${Math.round(min * 60)} sec` : `${min} min`);
function fitness(x, work, easy) {
  const segments = [
    seg('Easy row', 3, 'warm'),
    rep(x, [seg('Row hard', work, 'hard'), seg('Row easy', easy, 'easy')]),
    seg('Easy BikeErg', 1.5, 'easy'),
    rep(x, [seg('Hard', work, 'hard'), seg('Easy spin', easy, 'easy')]),
    seg('Dead bug', 0.75, 'hold'), seg('Side plank', 0.75, 'hold'), seg('Plank shoulder taps', 0.75, 'hold'),
    seg('Kneeling hip flexor stretch', 1, 'cool'), seg('Thread the needle', 1, 'cool'), seg("Child's pose", 0.75, 'cool'),
  ];
  return { title: `Row and bike: ${x} x ${dur(work)} hard / ${dur(easy)} easy on each`, minutes: minutesOf(segments), segments };
}

// ---- easy cardio (bike and rower at home, instead of a run) -----------------------------------
const flow = (title, segments, extra = {}) => ({ title, minutes: minutesOf(segments), segments, ...extra });
const easyCardio = (b1, r, b2) => flow(`${b1 + b2} min bike and ${r} min row, all easy`,
  [seg('Easy BikeErg', b1, 'easy'), seg('Easy row', r, 'easy'), seg('Easy spin', b2, 'easy')]);
const brisk = (x, work) => flow(`Easy bike with ${x} x ${work} min brisk, then an easy row`,
  [seg('Easy BikeErg', 6, 'warm'), rep(x, [seg('Tempo - comfortably hard', work, 'tempo'), seg('Easy spin', 2, 'easy')]), seg('Easy row', 5, 'cool')]);
const rowTest = flow('10 min row test: how many metres can you cover?',
  [seg('Easy BikeErg', 5, 'warm'), seg('Easy row', 3, 'warm'), seg('Row hard', 10, 'hard'), seg('Easy spin', 4, 'cool')], { test: true });
const CARDIO = [easyCardio(8, 4, 3), easyCardio(8, 4, 3), easyCardio(10, 5, 3), easyCardio(10, 5, 5), easyCardio(10, 6, 6), easyCardio(12, 6, 7), rowTest,
  easyCardio(12, 6, 7), easyCardio(14, 7, 7), easyCardio(15, 8, 7), rowTest, brisk(4, 3), brisk(3, 5), brisk(4, 4), rowTest, easyCardio(15, 8, 7), brisk(4, 4), rowTest];

// ---- strength exercise lists by phase ----------------------------------------------------
const A = {
  base: ['gobletSquat', 'dbRdl', 'reverseLunge', 'gluteBridge', 'slCalfRaise', 'deadBug', 'sidePlank'],
  build: ['gobletSquat', 'slRdl', 'stepUp', 'hipThrust', 'slCalfRaise', 'hollowHold', 'sidePlank'],
  peak: ['splitSquat', 'dbRdl', 'gobletSquat', 'hipThrust', 'slCalfRaise', 'deadBug', 'suitcaseCarry'],
};
const B = {
  base: ['pushPress', 'dbRow', 'shoulderPress', 'facePull', 'farmerCarry', 'birdDog', 'pallof'],
  build: ['inclinePress', 'csRow', 'hkPress', 'facePull', 'farmerCarry', 'shoulderTaps', 'bandChop'],
  peak: ['feetUpPushUp', 'dbRow', 'shoulderPress', 'ytRaise', 'farmerCarry', 'shoulderTaps', 'pallof'],
};

export const newExercises = [
  { id: 'slRdl', name: 'Single-leg dumbbell RDL', min: 10, max: 12, unit: 'each', load: true,
    cue: 'Hips square to the floor, slow on the way down, light touch on the bench for balance.', swaps: ['Dumbbell Romanian deadlift'] },
  { id: 'stepUp', name: 'Step-up onto bench', min: 10, max: 12, unit: 'each', load: true,
    cue: 'Whole foot on the bench, drive through the heel, control the way down.', swaps: ['Reverse lunge', 'Split squat'] },
  { id: 'hipThrust', name: 'Hip thrust off bench (dumbbell on hips)', min: 12, max: 15, unit: 'reps', load: true,
    cue: 'Shoulder blades on the bench, chin tucked, pause 1 sec at the top.', swaps: ['Glute bridge', 'Single-leg glute bridge'] },
  { id: 'hollowHold', name: 'Hollow hold (20 - 30 sec)', min: 20, max: 30, unit: 'sec', load: false,
    cue: 'Lower back pressed down. Bend the knees if it lifts.', swaps: ['Dead bug'] },
  { id: 'splitSquat', name: 'Split squat', min: 10, max: 12, unit: 'each', load: true,
    cue: 'Straight down, front heel heavy, back knee just off the floor.', swaps: ['Reverse lunge', 'Step-up onto bench'] },
  { id: 'suitcaseCarry', name: 'Suitcase carry', min: 30, max: 30, unit: 'secEach', load: true,
    cue: 'One dumbbell, stay tall, don\'t lean.', swaps: ['Side plank', 'Farmer carry'] },
  { id: 'inclinePress', name: 'Incline dumbbell press', min: 10, max: 15, unit: 'reps', load: true,
    cue: 'Bench at about 30 degrees, elbows 45 degrees, slow on the way down.', swaps: ['Dumbbell bench press', 'Push-up or dumbbell bench press'] },
  { id: 'csRow', name: 'Chest-supported row on incline bench', min: 12, max: 15, unit: 'reps', load: true,
    cue: 'Chest stays on the bench, elbows to hips, squeeze.', swaps: ['One-arm dumbbell row', 'Inverted row under rack bar'] },
  { id: 'hkPress', name: 'Half-kneeling single-arm press', min: 10, max: 12, unit: 'each', load: true,
    cue: 'Back glute squeezed, ribs down, press up and slightly back.', swaps: ['Light dumbbell shoulder press'] },
  { id: 'shoulderTaps', name: 'Plank shoulder taps', min: 10, max: 12, unit: 'each', load: false,
    cue: 'Feet wide, hips still, slow taps.', swaps: ['Pallof press or plank shoulder taps', 'Bird dog'] },
  { id: 'bandChop', name: 'Half-kneeling band chop', min: 10, max: 12, unit: 'each', load: false,
    cue: 'Turn through the upper back, hips stay square.', swaps: ['Pallof press or plank shoulder taps'] },
  { id: 'feetUpPushUp', name: 'Feet-elevated push-up', min: 8, max: 15, unit: 'reps', load: false,
    cue: 'Body in one line, chest to the floor. Feet down if form goes.', swaps: ['Push-up or dumbbell bench press', 'Incline dumbbell press'] },
  { id: 'ytRaise', name: 'Prone Y-T raise (1 - 3 kg dumbbells)', min: 10, max: 15, unit: 'reps', load: true,
    cue: 'Thumbs up, light and slow, squeeze between the shoulder blades.', swaps: ['Band pull-apart or face pull'] },
];

const warmA = [
  { l: 'Easy BikeErg', s: 90, cue: 'Easy spin, nose breathing, build to a light sweat.' },
  { l: 'Bodyweight squats', s: 45, cue: 'Slow and deep, 10 - 12 reps.' },
  { l: "World's greatest stretch", s: 60, cue: 'Lunge, elbow to instep, rotate and reach up. Alternate sides.' },
  { l: 'Calf raises', s: 40, cue: 'Slow up, slow down, full range. Calf care.' },
  { l: 'Leg swings', s: 40, cue: 'Front to back, then side to side. 10 each leg.' },
];
const warmB = [
  { l: 'Easy row', s: 90, cue: 'Easy, long strokes. Legs, body, arms.' },
  { l: 'Band pull-aparts', s: 45, cue: 'Squeeze the shoulder blades, slow return. 15 reps.' },
  { l: 'Band dislocates', s: 45, cue: 'Wide grip, straight arms, slow over and back.' },
  { l: 'Inchworms', s: 60, cue: 'Walk the hands out to a plank, then walk back. Slow.' },
  { l: 'Easy push-ups', s: 40, cue: 'Hands on the bench, 8 - 10 easy reps.' },
];
const format = 'Circuit: 45 sec sets, 15 sec changeovers, rest between rounds set by the phase. Effort target is in the week notes.';
export const strength = {
  strengthA: { title: 'Strength A', subtitle: 'Legs and core', minutes: 35, gear: 'Dumbbells - Bench - BikeErg',
    warmup: '4 - 5 min guided: easy BikeErg, bodyweight squats, world\'s greatest stretch, calf raises, leg swings.', warmupSteps: warmA, exercises: A.base, format },
  strengthB: { title: 'Strength B', subtitle: 'Upper body and core', minutes: 35, gear: 'Dumbbells - Bench - Bands - RowErg',
    warmup: '4 - 5 min guided: easy row, band pull-aparts, band dislocates, inchworms, easy push-ups.', warmupSteps: warmB, exercises: B.base, format },
  fullBody: { title: 'Full body', subtitle: 'A light all-over session to get moving again', minutes: 25, gear: 'Dumbbells - Bench - BikeErg',
    warmup: '4 - 5 min guided: easy BikeErg, bodyweight squats, world\'s greatest stretch, calf raises, leg swings.', warmupSteps: warmA,
    exercises: ['gobletSquat', 'pushPress', 'dbRdl', 'dbRow', 'gluteBridge', 'deadBug'], format },
};

// ---- weeks ------------------------------------------------------------------------------
// days: day of week (0 = Sunday) -> session key, null for a walk-only day.
export const template = { 1: 'strengthA', 2: 'homeCardio', 3: 'strengthB', 4: 'cricketTraining', 5: 'engine', 6: 'cricketGame', 0: 'stretch' };
const START = '2026-12-28';
const EFFORT = {
  easy: 'Effort 5 - 6: finish feeling like you could do it all again',
  base: 'Effort 6 - 7: stop with about 3 good reps left',
  build: 'Effort 7: stop with about 2 good reps left',
  peak: 'Effort 7 - 8: the last round can finish 1 - 2 reps from failure',
  light: 'Effort 6: a lighter week on purpose, so you come back stronger',
};
const plan = [
  { phase: 'Warm-up', p: 'base', rounds: 2, rest: 90, e: 'easy', tue: runWalk(6, 2, 1), eng: fitness(5, 0.5, 1),
    days: { 1: null, 2: null, 3: null, 4: null, 5: null, 6: 'fullBody', 0: null },
    note: 'Starts Friday 1 January with a 20 - 30 min walk and 10 min of mobility. One light full body session on Saturday. That is all.' },
  { phase: 'Warm-up', p: 'base', rounds: 2, rest: 90, e: 'easy', tue: runWalk(6, 2, 1), eng: fitness(5, 0.5, 1),
    days: { 1: 'fullBody', 2: null, 3: 'homeCardio', 4: 'cricketTraining', 5: 'stretch', 6: 'cricketGame', 0: null },
    note: 'Cricket is back on Saturday 9 January. Walk 20 - 30 min most days and keep everything easy.' },
  { phase: 'Warm-up', p: 'base', rounds: 2, rest: 90, e: 'easy', tue: runWalk(5, 3, 1), eng: fitness(5, 0.5, 1), check: true,
    days: { 1: 'strengthA', 2: 'cricketT20', 3: null, 4: 'cricketTraining', 5: 'strengthB', 6: 'cricketGame', 0: 'homeCardio' },
    note: 'T20 on Tuesday 12 January. Sunday is measure-up day: record your starting numbers in the check-in and take a front and side photo.' },
  { phase: 'Base', p: 'base', rounds: 2, rest: 90, tue: runWalk(6, 3, 1), eng: fitness(6, 0.5, 1),
    note: 'The main block starts. Take the pram out for 30 - 40 min each morning, then train at home when the baby naps. Short nap? The 15 min version counts. Show up four times and the week is won.' },
  { phase: 'Base', p: 'base', rounds: 2, rest: 90, tue: runWalk(5, 4, 1), eng: fitness(6, 0.5, 1), days: { 5: 'stretch', 6: 'cricketGame', 0: 'cricketDouble' },
    note: 'T20 double header on Sunday 31 January, so Friday is mobility only. Save the legs.' },
  { phase: 'Base', p: 'base', rounds: 3, rest: 90, tue: runWalk(3, 7, 1), eng: fitness(6, 0.5, 1), days: { 1: null, 2: 'strengthA', 3: 'strengthB', 5: 'homeCardio' },
    note: 'Monday is a rest day after the double header. Everything shifts by a day, and Friday is easy cardio.' },
  { phase: 'Base', p: 'base', rounds: 2, rest: 90, e: 'light', tue: steady(20), eng: fitness(5, 0.5, 1), check: true,
    note: 'Lighter week. Tuesday is your first 10 min row test, so note the metres. Measure up on Sunday.' },
  { phase: 'Build', p: 'build', rounds: 3, rest: 75, tue: steady(25), eng: fitness(4, 1, 1),
    note: 'Build phase: new exercises, shorter rests, 1 min intervals. Start light on anything new.' },
  { phase: 'Build', p: 'build', rounds: 3, rest: 75, tue: steady(30), eng: fitness(5, 1, 1), note: 'Add a little weight wherever last week felt comfortable.' },
  { phase: 'Build', p: 'build', rounds: 3, rest: 75, tue: steady(35), eng: fitness(5, 1, 1), note: 'The biggest week of this phase. An easier one is next.' },
  { phase: 'Build', p: 'build', rounds: 2, rest: 90, e: 'light', tue: steady(25), eng: fitness(4, 1, 1), check: true, note: 'Lighter week. Repeat the 10 min row test on Tuesday, then measure up on Sunday and compare your photos.' },
  { phase: 'Peak', p: 'peak', rounds: 3, rest: 60, tue: steady(30, true), eng: fitness(3, 2, 1), note: 'Peak phase: shortest rests, 2 min intervals, some brisk riding on Tuesday. Last cricket game of the season on Saturday 20 March.' },
  { phase: 'Peak', p: 'peak', rounds: 3, rest: 60, tue: tempo(3, 3), eng: fitness(3, 2, 1), note: 'Cricket is done, so Thursday and Saturday are walk days, or a spare day to catch up a missed session. On the brisk parts, comfortably hard means you can say a few words, not chat.' },
  { phase: 'Peak', p: 'peak', rounds: 3, rest: 60, tue: tempo(4, 2), eng: fitness(3, 2, 1), note: 'The top of the block. Hold your form and enjoy how fit you feel.' },
  { phase: 'Peak', p: 'peak', rounds: 2, rest: 75, e: 'light', tue: test5k, eng: fitness(4, 0.5, 1), check: true,
    note: 'Lighter week. 10 min row test on Tuesday, then measure up and take photos on Sunday. Three weeks to go after this.' },
  { phase: 'Finish', p: 'build', rounds: 3, rest: 60, e: 'peak', tue: steady(35, true), eng: fitness(3, 2, 1),
    note: 'The last three weeks before work. The Build exercises are back, so see how much stronger you are than in February.' },
  { phase: 'Finish', p: 'build', rounds: 3, rest: 60, e: 'peak', tue: tempo(4, 2), eng: fitness(4, 2, 1),
    note: 'The last big week. Start testing the times you will train once you are back at work.' },
  { phase: 'Finish', p: 'build', rounds: 2, rest: 75, e: 'light', tue: test5k, eng: fitness(4, 0.5, 1), check: true,
    note: 'Finish week. Beat your April metres in the row test on Tuesday, then final measurements and photos on Sunday. Back to work Monday 3 May in great shape.' },
];
// Last cricket game is Sat 20 March 2027 (week 12). After that Thursday and Saturday are walk days.
const LAST_CRICKET_WEEK = 12;
const noCricket = { 4: null, 6: null };
const addDays = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number);
  const x = new Date(y, m - 1, d + n);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
export const weeks = plan.map((w, i) => {
  const effort = EFFORT[w.e || w.p];
  return { n: i + 1, start: addDays(START, i * 7), phase: w.phase, rounds: w.rounds, roundRest: w.rest, effort,
    notes: `${w.note} ${effort}.`, days: { ...(i + 1 > LAST_CRICKET_WEEK ? noCricket : {}), ...(w.days || {}) }, tue: w.tue, cardio: CARDIO[i], engine: w.eng, check: !!w.check,
    ex: { strengthA: A[w.p], strengthB: B[w.p] } };
});
export const phases = [
  { name: 'Warm-up', weeks: '1 - 3', dates: '1 Jan - 17 Jan' },
  { name: 'Base', weeks: '4 - 7', dates: '18 Jan - 14 Feb' },
  { name: 'Build', weeks: '8 - 11', dates: '15 Feb - 14 Mar' },
  { name: 'Peak', weeks: '12 - 15', dates: '15 Mar - 11 Apr' },
  { name: 'Finish', weeks: '16 - 18', dates: '12 Apr - 2 May' },
];

export const SWITCH_DATE = '2027-01-01'; // the app moves to this block by itself from this day
export const settings = {
  startDate: START, firstDay: '2027-01-01', endDate: '2027-05-02', goalDate: '2027-05-02', goalWeight: 82,
  longTermGoal: 'Lean, fit, strong and flexible - in great condition for nearly 40',
};

// v6: three more weeks, to Sun 2 May. For apps already on the shorter version; anything edited by hand is kept.
export function extendBlock(s) {
  if (s.pendingBlock || s.settings.startDate !== START || s.program.weeks.length !== 15) return;
  const w15 = s.program.weeks[14];
  if (/^Finish week\. 5 km check/.test(w15.notes)) w15.notes = weeks[14].notes;
  s.program.weeks.push(...structuredClone(weeks.slice(15)));
  s.program.phases = structuredClone(phases);
  if (s.settings.endDate === '2027-04-11') s.settings.endDate = settings.endDate;
  if (s.settings.goalDate === '2027-04-11') s.settings.goalDate = settings.goalDate;
}

// v7: cricket ends Sat 20 March. For apps already on this block; anything edited by hand is kept.
export function endCricket(s) {
  if (s.pendingBlock || s.settings.startDate !== START) return;
  for (const w of s.program.weeks) {
    if (w.n <= LAST_CRICKET_WEEK) continue;
    w.days = { ...noCricket, ...(w.days || {}) };
  }
  for (const n of [12, 13]) {
    const w = s.program.weeks[n - 1];
    if (w && /^(Peak phase: shortest rests, 2 min intervals, some faster running\. Effort|First tempo run\.)/.test(w.notes)) w.notes = weeks[n - 1].notes;
  }
}

// v8: no planned runs (home with the baby). Easy cardio takes their place and the runs become an optional swap.
export function homeCardio(s) {
  if (s.pendingBlock || s.settings.startDate !== START) return;
  const swap = (o) => { for (const k of Object.keys(o || {})) if (o[k] === 'tueRun' || o[k] === 'sunRun') o[k] = 'homeCardio'; };
  swap(s.program.template);
  s.program.weeks.forEach((w, i) => {
    swap(w.days);
    if (!weeks[i]) return;
    w.cardio = structuredClone(weeks[i].cardio);
    if (/\brun\b|running|5 km|tempo|^The main block starts|compare your photos/i.test(w.notes)) w.notes = weeks[i].notes;
  });
  const reKey = (id) => id.replace(/:(tueRun|sunRun)$/, ':homeCardio');
  for (const k of ['moves', 'skips']) s[k] = Object.fromEntries(Object.entries(s[k] || {}).map(([id, v]) => [reKey(id), v]));
  for (const a of s.activities) if (a.planId && a.planId.slice(0, 10) >= START) a.planId = reKey(a.planId);
  trainingDayText(s);
}
// The food guide talked about run days.
function trainingDayText(s) {
  s.nutrition = JSON.parse(JSON.stringify(s.nutrition).replace(/on run days/g, 'on training days').replace(/Run days( \(Tuesday and Sunday\))?:/g, 'Training days:'));
}

// Move a stored app over to this block. Logs, daily ticks and weigh-ins are left alone; the old plan is archived.
export function applyBlock(s) {
  const st = s.settings;
  s.pastBlocks = s.pastBlocks || [];
  s.pastBlocks.push(structuredClone({
    settings: { startDate: st.startDate, endDate: st.endDate, goalDate: st.goalDate, startWeight: st.startWeight, goalWeight: st.goalWeight, longTermGoal: st.longTermGoal },
    weeks: s.program.weeks, phases: s.program.phases, template: s.program.template, strength: s.program.strength,
    extraSessions: s.program.extraSessions, moves: s.moves, skips: s.skips, checkins: s.checkins,
  }));
  const recent = Object.entries(s.days).filter(([d, r]) => r.weight != null && d >= '2026-12-10').sort(([a], [b]) => (a < b ? -1 : 1)).slice(-7).map(([, r]) => r.weight);
  if (recent.length) st.startWeight = Math.round((recent.reduce((a, b) => a + b, 0) / recent.length) * 10) / 10;
  else st.startWeightPending = true; // set from the first weigh-in of the block
  Object.assign(st, settings, { goalWeight: st.goalWeight });
  st.timing = { ...st.timing, sessionMinutes: 40, cooldown: 120 };
  s.program.weeks = structuredClone(weeks);
  s.program.phases = structuredClone(phases);
  s.program.template = { ...template };
  s.program.strength = structuredClone(strength);
  s.program.extraSessions = [];
  for (const e of newExercises) if (!s.program.exercises.some((x) => x.id === e.id)) s.program.exercises.push(structuredClone(e));
  // Harder versions now come from the phase lists, not the old week 4 switch.
  const gb = s.program.exercises.find((e) => e.id === 'gluteBridge');
  if (gb) { delete gb.fromWeek; delete gb.laterName; delete gb.laterUnit; }
  s.moves = {};
  s.skips = {};
  s.checkins = {};
  delete s.pendingBlock;
  trainingDayText(s);
  return s;
}

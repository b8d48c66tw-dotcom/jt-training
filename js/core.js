// Shared UI plumbing: action registry, re-rendering, toast, small components, timer overlay.
import { state, saveState, day } from './store.js';
import * as P from './plan.js';
import { weekStreak } from './visual.js';
import { IntervalTimer, flatten, totalSec } from './timer.js';
import * as U from './util.js';

export const actions = {};
export const on = (name, fn) => { actions[name] = fn; };
export const ui = {}; // transient screen state (open panels, filters, timer results)

let renderFn = () => {};
export const setRenderer = (fn) => { renderFn = fn; };
export function rerender(keepScroll = true) {
  const y = window.scrollY;
  renderFn();
  if (keepScroll) window.scrollTo(0, y);
}
export const go = (hash) => { if (location.hash === hash) rerender(false); else location.hash = hash; };
export async function commit(keepScroll = true) { rerender(keepScroll); await saveState(); }

export function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.hidden = true; }, 2600);
}

// ---- components ---------------------------------------------------------------------
export const card = (inner, cls = '') => `<section class="card ${cls}">${inner}</section>`;
export const STATUS_LABEL = { done: 'Done', missed: 'Missed', moved: 'Moved', skipped: 'Skipped', today: 'Today', planned: 'Planned', optional: 'Optional', unlogged: 'Not logged', past: 'Optional' };
export const pill = (status, label) => `<span class="pill pill-${status}">${status === 'done' ? '&#10003; ' : ''}${U.esc(label || STATUS_LABEL[status] || status)}</span>`;

export function scale(name, value, { min = 1, max = 10, label = '' } = {}) {
  let b = '';
  for (let i = min; i <= max; i++) b += `<button type="button" class="sc ${Number(value) === i ? 'on' : ''}" data-act="pick" data-name="${name}" data-val="${i}">${i}</button>`;
  return `<div class="field"><span class="lbl">${U.esc(label)}</span><div class="scale">${b}</div><input type="hidden" name="${name}" value="${value ?? ''}"></div>`;
}
on('pick', (el) => {
  const wrap = el.closest('.field');
  wrap.querySelectorAll('.sc').forEach((b) => b.classList.toggle('on', b === el));
  wrap.querySelector('input[type=hidden]').value = el.dataset.val;
});

export const field = (label, input, hint = '') =>
  `<label class="field"><span class="lbl">${U.esc(label)}</span>${input}${hint ? `<span class="hint">${hint}</span>` : ''}</label>`;

export function stat(label, value, sub = '') {
  return `<div class="stat"><div class="stat-v">${value}</div><div class="stat-l">${U.esc(label)}</div>${sub ? `<div class="stat-s">${sub}</div>` : ''}</div>`;
}

// Concentric activity rings, outer to inner. items: [{ pct (0-1), color }]
export function rings(items, centreBig = '', centreSmall = '', size = 176) {
  const stroke = 13, gap = 4;
  let svg = '';
  items.forEach((it, i) => {
    const r = size / 2 - stroke / 2 - i * (stroke + gap);
    const c = 2 * Math.PI * r;
    const pct = Math.max(0, Math.min(1, it.pct || 0));
    svg += `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--ring-track)" stroke-width="${stroke}"/>`;
    if (pct > 0) svg += `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${it.color}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c * (1 - pct)).toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`;
  });
  if (centreBig !== '') {
    svg += `<text x="50%" y="${size / 2 + 4}" text-anchor="middle" class="ring-big">${U.esc(centreBig)}</text>`;
    svg += `<text x="50%" y="${size / 2 + 24}" text-anchor="middle" class="ring-small">${U.esc(centreSmall)}</text>`;
  }
  return `<svg class="rings" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="Daily progress rings">${svg}</svg>`;
}

export function formData(form) {
  const o = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') o[el.name] = el.checked;
    else if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; }
    else o[el.name] = el.value;
  }
  return o;
}

// ---- timer overlay ----------------------------------------------------------------------
const KIND_LABEL = {
  warm: 'Warm-up', cool: 'Cool-down', run: 'Run', walk: 'Walk', tempo: 'Tempo', jog: 'Jog', stride: 'Stride', hard: 'Hard', easy: 'Easy',
  rest: 'Rest', hold: 'Hold', work: 'Work', ready: 'Get ready', switch: 'Switch',
};
let active = null;

// Two-photo "flipbook" demo of an exercise (start and end positions, cross-fading).
export function flip(key, cls = '') {
  if (!key) return '';
  const ill = P.isIll(key) ? ' ill' : P.isStudio(key) ? ' studio' : '';
  const second = P.isStill(key) ? '' : `<img src="${P.imgSrc(key, 1)}" alt="">`;
  return `<div class="flip ${cls}${ill}" role="img" aria-label="Exercise demonstration"><img src="${P.imgSrc(key, 0)}" alt=""${P.isStudio(key) ? ` style="${P.fitVars(key)}"` : ''}>${second}</div>`;
}

// ---- live player -----------------------------------------------------------------------------------
// Sections for the progress bar (warm-up, each round, finisher, cool-down).
const sectionOf = (sg) => sg.sec || (sg.round ? `Round ${sg.round}` : sg.k === 'warm' ? 'Warm-up' : sg.k === 'cool' ? 'Cool-down' : 'Main');
const segLen = (sg) => sg.s || 60;
function buildSections(segs) {
  const out = [];
  segs.forEach((sg, i) => {
    const name = sectionOf(sg);
    const last = out[out.length - 1];
    if (last && last.name === name) { last.end = i; last.total += segLen(sg); } else out.push({ name, start: i, end: i, total: segLen(sg) });
  });
  return out;
}
const setKey = (sg) => `${sg.ex}:${sg.round}`;

// summary: optional HTML shown on the start screen instead of the full step list.
// meta.guided marks a guided strength session (set logging and the completion screen).
export function openTimer({ title, segments, planId = null, onDoneHash = null, summary = null, meta = null, photo = null }) {
  // Runs and stand-alone finishers have no per-step pictures: use the run, rower or bike photo throughout.
  const typeKey = photo || (/row/i.test(title) ? 'row' : /bike|spin/i.test(title) ? 'bike' : '');
  const fallback = typeKey ? P.typeImg(typeKey) : null;
  const segs = flatten(segments).map((sg) => (sg.img || !fallback ? sg : { ...sg, img: fallback }));
  const el = document.getElementById('timer');
  const total = totalSec(segs);
  const hasOpen = segs.some((sg) => !sg.s);
  const bgImg = segs.find((sg) => sg.k === 'work' && sg.img)?.img || segs.find((sg) => sg.img)?.img;
  el.hidden = false;
  document.body.classList.add('no-scroll');
  el.className = 'timer ss';
  const name = title.replace(/ - \d+ rounds?$/, '');
  const rounds = segs.find((sg) => sg.rounds)?.rounds;
  const exCount = new Set(segs.filter((sg) => sg.k === 'work' && sg.ex != null).map((sg) => sg.ex)).size;
  const kind = meta?.guided ? 'Guided strength' : meta?.mobilityDate ? 'Mobility' : photo === 'run' ? 'Run' : meta?.engine ? (meta.key === 'homeCardio' ? 'Cardio' : 'Fitness') : fallback ? 'Finisher' : 'Session';
  const date = meta?.date || meta?.mobilityDate || (planId ? planId.slice(0, 10) : null);
  const stats = [
    [total ? Math.round(total / 60) : '-', total ? `min${hasOpen ? ' +' : ''}` : 'open'],
    ...(rounds ? [[rounds, 'rounds']] : []),
    exCount ? [exCount, 'exercises'] : [segs.length, 'steps'],
  ];
  // Generic step list: kind dot, label and length (drill photos where each step has its own).
  const steps = `<ol class="ss-steps">${segs.slice(0, 40).map((sg) => `<li class="k-${sg.k || 'run'}">${!fallback && sg.img ? `<img src="${P.imgSrc(sg.img, 1)}" alt="">` : '<i></i>'}<span>${U.esc(sg.l)}${sg.round ? ` <small>${sg.round}/${sg.rounds}</small>` : ''}</span><b>${sg.s ? U.fmtDuration(sg.s) : 'tap next'}</b></li>`).join('')}${segs.length > 40 ? `<li class="ss-more"><i></i><span>${segs.length - 40} more steps</span></li>` : ''}</ol>`;
  el.innerHTML = `
    <div class="ss-hero">
      ${bgImg ? `<div class="pl2-photo">${flip(bgImg, 'flip-bg')}</div>` : ''}
      <div class="ss-fade"></div>
      <div class="pl2-top"><button class="pl2-x" data-act="timer-close" aria-label="Close timer">&#10005;</button></div>
      <div class="ss-head">
        <span class="ss-kind">${kind}${date ? ` <em>${U.fmtDateLong(date)}</em>` : ''}</span>
        <div class="disp ss-title">${U.esc(name)}</div>
      </div>
    </div>
    <div class="ss-body">
      <div class="ss-stats">${stats.map(([b, s]) => `<div><b>${b}</b><span>${s}</span></div>`).join('')}</div>
      <div class="ss-kick">The plan</div>
      ${summary || steps}
      ${state.settings.musicUrl ? '<button class="ss-music" data-act="open-music"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V6l11-2v12"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>Open my workout playlist</button>' : ''}
      <p class="ss-note">Keep this screen open. It stays awake and gives a cue at each change, and catches up if the phone locks.</p>
    </div>
    <div class="ss-cta"><button class="cta cta-block" data-act="timer-start"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>Start</button></div>`;
  active = { segs, title, planId, onDoneHash, timer: null, shownImg: undefined, meta, bgImg, sections: buildSections(segs), sets: {}, sheetKey: null, effort: 7 };
  active.fixedTotal = segs.reduce((a, sg) => a + segLen(sg), 0);
}

// Record the default (target) result for every set that has been worked so far.
function fillSets(upTo) {
  for (let i = 0; i < upTo; i++) {
    const sg = active.segs[i];
    if (sg.k !== 'work' || sg.ex == null) continue;
    const k = setKey(sg);
    if (!active.sets[k]) {
      const timed = sg.unit === 'sec' || sg.unit === 'secEach';
      active.sets[k] = { reps: timed ? sg.max : sg.max, kg: sg.load ? sg.kg ?? null : null, timed };
    }
  }
}
// The set to log while resting: the last exercise worked before this step.
function sheetSet(idx) {
  const cur = active.segs[idx];
  if (!active.meta?.guided || !cur || !['ready', 'rest'].includes(cur.k)) return null;
  for (let i = idx - 1; i >= 0; i--) {
    const sg = active.segs[i];
    if (sg.k === 'work' && sg.ex != null) return sg;
    if (sg.k === 'ready' || sg.k === 'warm') return null;
  }
  return null;
}
function renderSheet(el, sg) {
  const box = el.querySelector('[data-r="sheet"]');
  if (!sg) { box.hidden = true; active.sheetKey = null; return; }
  const k = setKey(sg);
  if (active.sheetKey === k) return;
  active.sheetKey = k;
  const v = active.sets[k];
  const unitLbl = { reps: 'Reps', each: 'Reps each side', sec: 'Seconds', secEach: 'Sec each side', m: 'Metres' }[sg.unit] || 'Reps';
  const stepper = (f, val, lbl) => `<div class="stepper"><button data-act="set-adj" data-f="${f}" data-d="-1" aria-label="Less">&#8722;</button><div><b data-r="sv-${f}">${val ?? '-'}</b><small>${lbl}</small></div><button data-act="set-adj" data-f="${f}" data-d="1" aria-label="More">+</button></div>`;
  box.innerHTML = `<div class="kick teal">Log set - ${U.esc(sg.name)}, round ${sg.round}</div>
    <div class="steppers">${stepper('reps', v.reps, unitLbl)}${sg.load ? stepper('kg', v.kg, 'Kg') : ''}</div>
    <div class="sheet-note">Saved automatically - adjust if you missed any.</div>`;
  box.hidden = false;
}

const ICON = {
  prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5v14"/><path d="M19 5 9 12l10 7z"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 5v14"/><path d="m5 5 10 7-10 7z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.5"/><rect x="14" y="5" width="4" height="14" rx="1.5"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>',
};
const RECOVER = ['rest', 'ready', 'switch', 'walk', 'easy'];

function renderRunning(v) {
  const el = document.getElementById('timer');
  const sg = v.seg;
  if (v.finished) return renderDone(el, v);
  if (!el.querySelector('.pl2-body')) {
    el.innerHTML = `
      <div class="pl2-hero">
        <div class="pl2-photo" data-r="bg"></div>
        <div class="pl2-fade"></div>
        <div class="pl2-top">
          <button class="pl2-x" data-act="timer-close" aria-label="Close timer">&#10005;</button>
          <span class="pl2-sec" data-r="sec"></span>
          <span class="pl2-time" data-r="top"></span>
        </div>
        <div class="pl2-bar">${active.sections.map((sec, i) => `<i style="flex:${sec.total}" title="${U.esc(sec.name)}"><b data-sec="${i}"></b></i>`).join('')}</div>
        <span class="pl2-badge" data-r="badge" hidden>Up next</span>
      </div>
      <div class="pl2-body">
        <span class="pl2-kind" data-r="kind"></span>
        <div class="disp pl2-name" data-r="label"></div>
        <div class="pl2-row">
          <div class="pl2-ring">
            <svg viewBox="0 0 120 120" aria-hidden="true"><circle class="rt" cx="60" cy="60" r="53"/><circle class="rp" data-r="ring" cx="60" cy="60" r="53" pathLength="100"/></svg>
            <div class="pl2-clock"><b data-r="big"></b><small data-r="ringsub"></small></div>
          </div>
          <div class="pl2-side"><div class="pl2-chips" data-r="chips"></div><div class="pl2-cue" data-r="cue"></div></div>
        </div>
        <div class="pl-sheet" data-r="sheet" hidden></div>
        <div class="pl2-next" data-r="next"></div>
      </div>
      <div class="pl2-ctrl">
        <button class="pl2-btn" data-act="timer-prev" aria-label="Previous step">${ICON.prev}</button>
        <button class="pl2-play" data-act="timer-pause" data-r="pause" aria-label="Pause">${ICON.pause}</button>
        <button class="pl2-btn" data-act="timer-next" aria-label="Next step">${ICON.next}</button>
      </div>`;
  }
  const q = (r) => el.querySelector(`[data-r="${r}"]`);
  const set = (r, text) => { const n = q(r); if (n && n.textContent !== text) n.textContent = text; };
  const html = (r, h) => { const n = q(r); if (n && n.dataset.h !== h) { n.dataset.h = h; n.innerHTML = h; } };
  el.className = `timer player pl2 k-${sg.k || 'run'}${RECOVER.includes(sg.k) ? ' recover' : ''}${v.paused ? ' paused' : ''}`;
  // Progress: fixed-length time done so far, per section.
  let doneSec = 0;
  for (let i = 0; i < v.idx; i++) doneSec += segLen(active.segs[i]);
  doneSec += Math.min(v.elapsed, segLen(sg));
  const pct = Math.min(100, Math.round((doneSec / active.fixedTotal) * 100));
  set('top', `${U.fmtDuration(v.totalElapsed)}  ${pct}%`);
  let acc = 0;
  active.sections.forEach((sec, i) => {
    const fill = Math.max(0, Math.min(1, (doneSec - acc) / sec.total));
    acc += sec.total;
    const b = el.querySelector(`[data-sec="${i}"]`);
    if (b) b.style.width = `${Math.round(fill * 100)}%`;
  });
  const secName = sectionOf(sg);
  set('sec', sg.round ? `Round ${sg.round} of ${sg.rounds}` : sg.finRound ? `${secName} ${sg.finRound} of ${sg.finRounds}` : secName === 'Main' ? active.title.replace(/ - \d+ rounds?$/, '') : secName);
  const kindTxt = KIND_LABEL[sg.k] || '';
  set('kind', kindTxt.toLowerCase() === secName.toLowerCase() ? '' : kindTxt);
  // Rests: short title, the rest of the label becomes the cue ("Round rest - water and breathe").
  const [title0, ...restOfLabel] = (sg.l || '').replace(/^Get ready: /, '').split(' - ');
  const isRest = sg.k === 'rest';
  set('label', isRest ? title0 : (sg.l || '').replace(/^Get ready: /, ''));
  // Countdown ring: the remaining share of this step (count-up steps show a full, dimmed ring).
  const frac = sg.s ? Math.max(0, Math.min(1, v.remaining / sg.s)) : 1;
  q('ring').style.strokeDashoffset = String(100 - frac * 100);
  set('big', sg.s ? U.fmtDuration(Math.ceil(v.remaining)) : U.fmtDuration(v.elapsed));
  set('ringsub', sg.s ? (v.paused ? 'paused' : 'left') : 'tap next');
  // Target chips: the step's detail (reps, side, round info) plus the weight.
  const parts = (sg.sub || '').split(/ - (?=[A-Za-z])/).map((t) => t.trim().replace(/^Round (\d+) of (\d+) next: .*$/i, 'Next: round $1 of $2')).filter(Boolean);
  if (sg.load && sg.kg && !/ kg\b/.test(sg.sub || '')) parts.push(`${sg.kg} kg`);
  html('chips', parts.map((t) => `<span>${U.esc(t)}</span>`).join(''));
  const restCue = restOfLabel.join(' - ');
  set('cue', sg.k === 'work' || sg.k === 'hold' || sg.k === 'warm' ? sg.cue || '' : isRest && restCue ? restCue.charAt(0).toUpperCase() + restCue.slice(1) + '.' : '');
  // Up next: thumbnail, name and length of the following step.
  const clean = (t) => (t || '').replace(/^Get ready: /, '');
  let nx = v.next;
  if (nx && clean(nx.l) === clean(sg.l)) nx = active.segs[v.idx + 2] || null;
  html('next', nx ? `${nx.img ? `<img src="${P.imgSrc(nx.img, 1)}" alt="">` : '<i class="pl2-dot"></i>'}<span><small>Up next</small><b>${U.esc(clean(nx.l))}</b></span><em>${nx.s ? U.fmtDuration(nx.s) : ''}</em>` : '<span><small>Up next</small><b>Last step - finish strong</b></span>');
  const pb = q('pause');
  const want = v.paused ? 'play' : 'pause';
  if (pb.dataset.i !== want) { pb.dataset.i = want; pb.innerHTML = ICON[want]; pb.setAttribute('aria-label', v.paused ? 'Resume' : 'Pause'); }
  // Photo: this exercise, or the next one during rests (with an "Up next" badge).
  const img = sg.img || (sg.k === 'rest' ? v.next?.img : null) || null;
  q('badge').hidden = !(isRest && img);
  if (active.shownImg !== img) {
    active.shownImg = img;
    q('bg').innerHTML = flip(img, 'flip-bg');
  }
  if (active.meta?.guided) {
    if (active.lastIdx !== v.idx) { fillSets(v.idx); active.lastIdx = v.idx; }
    renderSheet(el, sheetSet(v.idx));
  }
}

on('set-adj', (el) => {
  const k = active?.sheetKey;
  if (!k || !active.sets[k]) return;
  const v = active.sets[k];
  const d = Number(el.dataset.d);
  if (el.dataset.f === 'reps') v.reps = Math.max(0, (v.reps ?? 0) + d * (v.timed ? 5 : 1));
  else if (v.kg == null) v.kg = d > 0 ? Math.min(...state.settings.dumbbellPairs) : null; // first tap: lightest pair
  else v.kg = d > 0 ? (P.nextWeight(v.kg) ?? v.kg + 2.5) : (P.prevWeight(v.kg) || null);
  const out = document.querySelector(`[data-r="sv-${el.dataset.f}"]`);
  if (out) out.textContent = el.dataset.f === 'reps' ? v.reps : v.kg ?? '-';
});

// ---- completion -----------------------------------------------------------------------------------------
function guidedSummaryData() {
  const t = active.timer;
  const reached = t.finished ? active.segs.length : t.idx;
  fillSets(reached);
  const byEx = new Map();
  for (const sg of active.segs) {
    if (sg.k !== 'work' || sg.ex == null || byEx.has(sg.ex)) continue;
    byEx.set(sg.ex, { id: sg.exId, name: sg.name, unit: sg.unit, load: sg.load, reps: [], weight: null });
  }
  let rounds = 0, totalReps = 0, volume = 0;
  for (const [k, v] of Object.entries(active.sets)) {
    const [ex, round] = k.split(':').map(Number);
    const e = byEx.get(ex);
    if (!e) continue;
    e.reps[round - 1] = v.reps;
    if (v.kg != null) e.weight = v.kg;
    rounds = Math.max(rounds, round);
    if (!v.timed) {
      const reps = (v.reps || 0) * (e.unit === 'each' ? 2 : 1);
      totalReps += reps;
      volume += reps * (v.kg || 0);
    }
  }
  const exercises = [...byEx.values()].map((e) => ({ ...e, reps: Array.from({ length: e.reps.length }, (_, i) => e.reps[i] ?? null) }));
  let lastFin = -1;
  active.segs.forEach((sg, i) => { if (sg.fin) lastFin = i; });
  const date = active.meta.date || U.today();
  let pbs = 0;
  for (const e of exercises) {
    if (!e.weight) continue;
    const best = Math.max(0, ...P.exerciseHistory(e.name).filter((h) => h.date < date).map((h) => h.weight || 0));
    if (best && e.weight > best) pbs++;
  }
  return { exercises, rounds, totalReps, volume, pbs, fin: lastFin >= 0 && reached > lastFin, sec: Math.round(t.totalElapsed), date };
}

function renderDone(el, v) {
  if (active.doneShown) return;
  active.doneShown = true;
  el.className = 'timer dn';
  const guided = active.meta?.guided;
  const mobilityDate = active.meta?.mobilityDate;
  if (mobilityDate) { day(mobilityDate).mobility = true; saveState(); }
  const hasThisWeek = state.activities.some((a) => ['strength', 'run', 'cardio'].includes(a.type) && U.mondayOf(a.date) === U.mondayOf(U.today()));
  const streak = weekStreak() + (hasThisWeek ? 0 : 1);
  const title = active.title.replace(/ - \d+ rounds?$/, '');
  const tile = (b, s, cls = '') => `<div class="${cls}"><b>${b}</b><span>${s}</span></div>`;
  let stats, extra = '', ctas;
  if (guided) {
    const d = active.summaryData = guidedSummaryData();
    const vol = d.volume >= 1000 ? `${U.round1(d.volume / 1000)}k` : String(Math.round(d.volume));
    stats = `<div class="wide"><p><b>${U.fmtDuration(d.sec)}</b><span>Total time</span></p><p><b>${d.rounds}/${active.segs.find((x) => x.rounds)?.rounds || d.rounds}</b><span>Rounds</span></p></div>`
      + tile(vol, 'Kg lifted') + tile(d.totalReps, 'Reps') + (active.segs.some((x) => x.fin) ? tile(d.fin ? '&#10003;' : '-', 'Finisher') : tile(d.exercises.filter((e) => e.reps.some((r) => r != null)).length, 'Exercises')) + tile(d.pbs ? `+${d.pbs}` : '0', 'Heavier lifts', d.pbs ? 'hi' : '');
    extra = `<div class="dn-effort">
        <div class="dn-q"><span>How hard was it?</span><b data-r="eff">${EFFORT[active.effort]}</b></div>
        <div class="effort">${[5, 6, 7, 8, 9].map((n) => `<button class="${n === active.effort ? 'on' : ''}" data-act="done-effort" data-v="${n}">${n}</button>`).join('')}</div>
        <div class="dn-scale"><span>Comfortable</span><span>All out</span></div>
      </div>`;
    ctas = '<button class="cta cta-block" data-act="done-save">Save session</button><button class="dn-link" data-act="timer-log">Edit details first</button>';
  } else if (mobilityDate) {
    stats = tile(U.fmtDuration(v.totalElapsed), 'Total time') + tile('&#10003;', 'Mobility ticked');
    ctas = '<button class="cta cta-block" data-act="timer-close">Done</button>';
  } else if (active.meta?.engine) {
    active.engineSec = Math.round(v.totalElapsed);
    stats = tile(U.fmtDuration(v.totalElapsed), 'Total time') + tile(streak, 'Week streak');
    ctas = '<button class="cta cta-block" data-act="done-engine">Save session</button><button class="dn-link" data-act="timer-log">Add details first</button>';
  } else {
    stats = tile(U.fmtDuration(v.totalElapsed), 'Total time') + tile(streak, 'Week streak');
    ctas = active.onDoneHash ? '<button class="cta cta-block" data-act="timer-log">Log it</button>' : '<button class="cta cta-block" data-act="timer-close">Done</button>';
  }
  const confetti = Array.from({ length: 14 }, (_, i) => `<i style="--a:${i * 360 / 14}deg;--d:${70 + (i % 3) * 18}px;--c:${['#ffb23f', '#9ccc65', '#fff6e9', '#ffd58a'][i % 4]}"></i>`).join('');
  el.innerHTML = `
    <div class="dn-hero">
      ${active.bgImg ? `<div class="pl2-photo">${flip(active.bgImg, 'flip-bg')}</div>` : ''}
      <div class="dn-fade"></div>
      <div class="pl2-top"><button class="pl2-x" data-act="timer-close" aria-label="Close">&#10005;</button></div>
      <div class="dn-badge">
        <div class="dn-burst">${confetti}</div>
        <svg viewBox="0 0 120 120" aria-hidden="true"><circle class="rt" cx="60" cy="60" r="52"/><circle class="rp" cx="60" cy="60" r="52" pathLength="100"/><path class="ck" d="M40 61 54 75 81 46" pathLength="100"/></svg>
      </div>
    </div>
    <div class="dn-body">
      <span class="ss-kind">${mobilityDate ? 'Mobility done' : 'Session complete'} <em>${U.fmtDateLong(active.meta?.date || mobilityDate || (active.planId ? active.planId.slice(0, 10) : U.today()))}</em></span>
      <div class="disp dn-title">${U.esc(title)}</div>
      ${mobilityDate ? '' : `<div class="dn-streak"><span>&#9889; ${streak} week streak</span><span class="dn-dots">${Array.from({ length: 6 }, (_, i) => `<i class="${i < streak ? 'on' : ''}"></i>`).join('')}</span></div>`}
      <div class="dn-stats${guided ? '' : ' two'}">${stats}</div>
      ${extra}
    </div>
    <div class="ss-cta">${ctas}</div>`;
}
const EFFORT = { 5: 'Comfortable', 6: 'Steady', 7: 'Solid work', 8: 'Hard', 9: 'Very hard' };
on('done-effort', (el) => {
  active.effort = Number(el.dataset.v);
  el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
  const lbl = document.querySelector('[data-r="eff"]');
  if (lbl) lbl.textContent = EFFORT[active.effort];
});
on('done-save', () => {
  const d = active.summaryData;
  const m = active.meta;
  const info = P.sessionInfo(m.key, m.n);
  state.activities.push({
    id: U.uid(), date: d.date, type: 'strength', title: info.title, sessionKey: m.key, planId: active.planId,
    exercises: d.exercises.map((e) => ({ id: e.id, name: e.name, weight: e.weight, reps: e.reps, unit: e.unit })),
    rounds: d.rounds, effort: active.effort, finisherDone: d.fin, finisher: info.finisher?.label || null,
    durationSec: d.sec, avgHr: null, notes: '', source: 'manual', externalId: null, created: new Date().toISOString(),
  });
  if (active.planId) delete state.skips[active.planId];
  closeTimer();
  toast('Session saved. Nice work.');
  commit(false);
  go('#/today');
});

// Fitness sessions save in one tap: time only, details can be added later.
on('done-engine', () => {
  state.activities.push({
    id: U.uid(), date: active.meta.date, type: 'cardio', title: active.meta.logTitle || 'Fitness - rower and bike', sessionKey: active.meta.key || 'engine', planId: active.planId,
    machine: 'RowErg and BikeErg', durationSec: active.engineSec, distanceM: null, avgHr: null, felt: null, notes: '', source: 'manual', externalId: null, created: new Date().toISOString(),
  });
  if (active.planId) delete state.skips[active.planId];
  closeTimer();
  toast('Session saved. Nice work.');
  commit(false);
  go('#/today');
});

on('open-music', () => {
  const url = String(state.settings.musicUrl || '').trim();
  if (/^https:\/\//i.test(url)) window.open(url, '_blank');
  else toast('Paste a playlist link starting with https:// in Settings');
});
on('timer-start', () => {
  active.timer = new IntervalTimer(active.segs, { onTick: renderRunning });
  active.timer.start();
});
on('timer-pause', () => { const t = active?.timer; if (!t) return; t.pausedAt == null ? t.pause() : t.resume(); });
on('timer-next', () => active?.timer?.next());
on('timer-prev', () => active?.timer?.prev());
on('timer-close', () => {
  const t = active?.timer;
  if (t && t.running && !t.finished) {
    // Guided sessions: stopping early shows the completion screen with what you did.
    if (active.meta?.guided) {
      if (!confirm('Finish the session here? You can save what you did.')) return;
      t.stop();
      return renderDone(document.getElementById('timer'), t.view());
    }
    if (active.onDoneHash) {
      if (!confirm('Stop here? You can log what you did.')) return;
      return timerLog();
    }
    if (!confirm('Stop the timer?')) return;
  }
  closeTimer();
});
function timerLog() {
  const t = active.timer;
  const reached = t.finished ? active.segs.length : t.idx;
  let rounds = 0, lastFin = -1;
  active.segs.forEach((sg, i) => { if (sg.fin) lastFin = i; });
  for (let i = 0; i < reached; i++) {
    const sg = active.segs[i];
    if (sg.k === 'work' && sg.round) rounds = Math.max(rounds, sg.round);
  }
  if (active.meta?.guided) fillSets(reached);
  ui.timerResult = { ...(active.meta || {}), planId: active.planId, sec: Math.round(t.totalElapsed), rounds, fin: lastFin >= 0 && reached > lastFin, sets: active.sets };
  const hash = active.onDoneHash;
  closeTimer();
  if (hash) go(hash);
}
on('timer-log', timerLog);
function closeTimer() {
  active?.timer?.stop();
  active = null;
  const el = document.getElementById('timer');
  el.hidden = true;
  el.className = '';
  el.innerHTML = '';
  document.body.classList.remove('no-scroll');
}

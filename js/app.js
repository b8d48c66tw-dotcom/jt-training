// Bootstrap, router and event delegation.
import { loadState, state, switchBlock } from './store.js';
import { actions, setRenderer } from './core.js';
import { hydrateCharts } from './charts.js';
import { unlockAudio } from './timer.js';
import { renderToday } from './screens/today.js';
import { renderWeek } from './screens/week.js';
import { renderSession, renderNewLog, renderActivity } from './screens/session.js';
import { renderLog } from './screens/log.js';
import { renderProgress, renderCheckin, renderJournal } from './screens/progress.js';
import { renderFood } from './screens/food.js';
import { renderSettings, renderEditor } from './screens/settings.js';

const routes = {
  today: () => renderToday(),
  day: (d) => renderToday(d),
  week: (n) => renderWeek(n),
  session: (id, mode) => renderSession(decodeURIComponent(id), mode),
  new: (k) => renderNewLog(k),
  activity: (id) => renderActivity(id),
  log: () => renderLog(),
  progress: () => renderProgress(),
  food: () => renderFood(),
  settings: () => renderSettings(),
  checkin: (n) => renderCheckin(n),
  edit: (k) => renderEditor(k),
  journal: (n) => renderJournal(n),
};
const TAB_FOR = { today: 'today', day: 'today', session: 'today', week: 'week', log: 'log', new: 'log', activity: 'log', progress: 'progress', checkin: 'progress', journal: 'progress', food: 'food' };

function render() {
  const [name, arg, arg2] = (location.hash.replace(/^#\/?/, '') || 'today').split('/');
  const fn = routes[name] || routes.today;
  const { title, html } = fn(arg, arg2);
  document.getElementById('title').textContent = title;
  const view = document.getElementById('view');
  view.innerHTML = html;
  hydrateCharts(view);
  document.querySelectorAll('.tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === (TAB_FOR[name] ?? (['settings', 'edit'].includes(name) ? '' : 'today'))));
}

function applyTheme() {
  const t = state.settings.theme;
  if (t === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.dataset.theme = t;
}

// First tap anywhere unlocks audio and speech on iPhone.
for (const ev of ['touchend', 'click']) document.addEventListener(ev, () => unlockAudio(), { once: true, passive: true });
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el && actions[el.dataset.act]) { e.preventDefault(); actions[el.dataset.act](el, e); }
});
document.addEventListener('submit', (e) => {
  const f = e.target;
  if (f.dataset.submit && actions[f.dataset.submit]) { e.preventDefault(); actions[f.dataset.submit](f, e); }
});
document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-change]');
  if (el && actions[el.dataset.change]) actions[el.dataset.change](el, e);
});
document.addEventListener('input', (e) => {
  const el = e.target.closest('[data-input]');
  if (el && actions[el.dataset.input]) actions[el.dataset.input](el, e);
});

await loadState();
applyTheme();
setRenderer(render);
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
render();

// The new block starts on its date even if the app was left open; a new day also refreshes the page.
let shownDay = new Date().toDateString();
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !document.getElementById('timer').hidden) return;
  const now = new Date().toDateString();
  if (switchBlock() || now !== shownDay) { shownDay = now; render(); }
});

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

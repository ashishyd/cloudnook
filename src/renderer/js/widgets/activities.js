import * as store from '../store.js';
import { scoreActivities } from '../activityscore.js';
import { fmtClock } from '../util.js';

const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONS = {
  run: svg('<circle cx="15" cy="5" r="2"/><path d="M8 21l3-6 3 2v4M11 15l-1-5 4-2 3 3h3M10 10l-3 2"/>'),
  cycle: svg('<circle cx="6" cy="16" r="3.5"/><circle cx="18" cy="16" r="3.5"/><path d="M6 16l4-8h5l3 8M10 8l2 8M9.5 5.5h2"/>'),
  laundry: svg('<path d="M8 4l-5 4 3 3 2-1v10h8V10l2 1 3-3-5-4a4 4 0 0 1-8 0z"/>'),
  stars: svg('<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6L3.3 9.3l6.1-.7z"/>'),
};
const word = (s) => (s >= 8 ? 'Great' : s >= 6 ? 'Good' : s >= 4 ? 'Fair' : 'Poor');

export default {
  id: 'activities', title: 'Activities', keys: ['weather', 'settings'],
  mount(root) {
    root.innerHTML = '<div class="acts"></div>';
    const box = root.querySelector('.acts');

    function draw() {
      const { weather: w, settings: s } = store.get();
      const rows = scoreActivities(w);
      if (!rows) { box.innerHTML = '<div class="empty">Set a location and Cloudnook will score the next 24 hours for running, cycling, drying laundry and stargazing.</div>'; return; }
      const hr = (t, add = 0) => fmtClock((+t.slice(11, 13) + add) % 24, 0, s.clock24);
      const today = w.current.time.slice(0, 10);
      box.innerHTML = rows.map((r) => {
        const b = r.best;
        const when = b ? `Best ${b.start.slice(0, 10) === today ? '' : 'tomorrow '}${hr(b.start)}–${hr(b.end, 1)}` : 'No good window in the next 24 hours';
        return `<div class="act" role="group" aria-label="${r.label}, ${r.now} out of 10">
          <div class="ah"><span class="ai">${ICONS[r.id]}</span><b>${r.label}</b></div>
          <div class="as"><span class="sc">${r.now}</span><small>/10 · ${word(r.now)}</small></div>
          <p class="dim">${when}</p>
          <div class="astrip" aria-hidden="true">${r.hours.map((h) => `<i style="height:${Math.max(8, h.score * 10)}%;opacity:${(0.25 + h.score * 0.075).toFixed(2)}"></i>`).join('')}</div>
        </div>`;
      }).join('');
    }
    return { update: draw };
  },
};

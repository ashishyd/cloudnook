// Longest run (>= 2 h) of dry daylight hours from the current hour, up to the task's due date.
// Times are Open-Meteo naive strings in the location's zone, so they are compared as strings.
export function bestWindow(weather, due = '') {
  const now = weather?.current?.time;
  if (!now || !Array.isArray(weather.hourly)) return null;
  const from = `${now.slice(0, 13)}:00`;
  let best = null, run = [];
  const close = () => {
    if (run.length >= 2 && (!best || run.length > best.length)) best = run;
    run = [];
  };
  for (const h of weather.hourly) {
    const ok = h.t >= from && h.day && !(h.precip > 0) && h.pop <= 30 && (!due || h.t.slice(0, 10) <= due);
    if (ok) run.push(h); else close();
  }
  close();
  if (!best) return null;
  const temps = best.map((h) => h.temp).filter(Number.isFinite);
  return {
    start: best[0].t, end: best[best.length - 1].t, hours: best.length,
    temp: temps.length ? Math.round(temps.reduce((a, b) => a + b, 0) / temps.length) : null,
  };
}

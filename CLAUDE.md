# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Cloudnook is an Electron desktop app (macOS, Windows, Linux): weather, tasks, reminders and sticky notes shown as themeable widgets in a dashboard, each of which can also pop out as a frameless desktop widget window. Published by Kitium AI, app id `ai.kitium.cloudnook`.

How it is built:

- **Plain JavaScript, no build step.** No TypeScript, no bundler, no framework, no linter, no formatter. The renderer is native ES modules loaded straight from disk by `src/renderer/index.html`. What you write is what ships.
- **Three packages in total**: `electron` and `electron-builder` (dev), `electron-updater` (runtime). Everything else is the platform: `fetch`, Canvas 2D, inline SVG, CSS custom properties, `node:test`.
- **No backend, no account, no API keys.** Weather is Open-Meteo, radar is RainViewer over OpenStreetMap tiles, US alerts are NWS, IP location is ipwho.is, reverse geocoding is Nominatim. All are free and keyless.
- **All user data is one local file**, `cloudnook.json` in Electron's `userData` folder, encrypted with the OS keychain (`safeStorage`) when available.

`../cloudnook-android` is a separate native Android project. It is not part of this repo and shares no code with it.

## Folder map

```
src/main.js            Main process: windows, tray, menu, IPC handlers, notifications,
                       due-item timer, updater, backup, all network calls that need Node
src/preload.js         The only bridge. Exposes window.cloudnook (contextBridge)
src/shared/*.cjs       Main-process-only CommonJS, kept free of window/DOM so node:test can load it
  schedule.cjs         Which reminders/tasks are due, repeat and snooze maths
  ics.cjs              iCalendar generation
  store-file.cjs       Read/write cloudnook.json, encrypted or plain
src/renderer/
  index.html           Empty shell + the Content-Security-Policy
  styles.css           The single stylesheet for every window
  js/app.js            Boot, dashboard grid, search, location bar, toasts, pop-out host
  js/store.js          Renderer state cache, DEFAULTS, migration on load (merge)
  js/weather.js        Open-Meteo fetch + normalisation into the `weather` object
  js/alerts.js         Locally derived severe-weather alerts
  js/theme.js          Themes and the CSS variables they set
  js/scene.js          Canvas weather animation
  js/icons.js          Weather code -> kind, description, SVG icon
  js/settings.js       Settings and privacy dialogs
  js/util.js           $, esc, uid, debounce, date/number formatters
  js/widgets/*.js      One file per widget; index.js is the registry
test/*.test.cjs        node:test suites for src/shared
scripts/               dist.js (package + install), make-icons.js, notarize.js
assets/                icon.svg is the source; icon.png and icon.icns are generated
build/                 macOS entitlements
```

## Commands

```bash
npm install
npm start                    # run the app (electron .)
npm test                     # node --test test/*.test.cjs
node --test test/schedule.test.cjs                              # one file
node --test --test-name-pattern="snoozeMs" test/schedule.test.cjs   # one test
npm run icons                # regenerate assets/icon.png + icon.icns from icon.svg
npm run dist:win             # electron-builder --win  -> dist/
npm run dist:linux           # electron-builder --linux -> dist/
```

`npm run dist` (and its alias `dist:mac`) on macOS is **not** a plain build: it quits the running Cloudnook, deletes `/Applications/Cloudnook.app`, copies the new build there, then deletes `dist/`. Never run it without the user asking for exactly that. To only build on macOS use `npx electron-builder --mac --dir`.

There is no lint, typecheck or format command. Do not invent one or claim one passed.

### Seeing a change without touching the user's real data

`main.js` reads three env vars made for this:

- `CN_USERDATA=<dir>` uses that folder instead of the real profile and skips the single-instance lock, so it runs next to an already-open Cloudnook.
- `CN_SHOT=<file.png>` captures the main window to that file after `CN_SHOT_DELAY` ms (default 5000) and quits. In this mode the tray, pop-out widgets, global hotkey and updater are not started.
- `CN_ZOOM=<factor>` sets the zoom before capture.

```bash
mkdir -p /tmp/cn && echo '{"settings":{"privacyAccepted":true},"location":{"name":"Lisbon","region":"Lisbon","country":"Portugal","lat":38.72,"lon":-9.14,"source":"search"}}' > /tmp/cn/cloudnook.json
CN_USERDATA=/tmp/cn CN_SHOT=/tmp/cn/shot.png npx electron .
```

Seed `privacyAccepted: true` or the screenshot is of the privacy dialog. Seed a `location` or it is of the empty state. A plain-JSON `cloudnook.json` is accepted. The line `Unable to set login item: Operation not permitted` on stderr is expected in a sandbox. Then open the PNG and look at it.

## Architecture you need before editing

### Two processes, one bridge

Windows run with `contextIsolation: true` and `sandbox: true`. Renderer code has no Node and no `require`. Its only route to the system is `window.cloudnook`, defined in `src/preload.js`, each method mapping to one `ipcMain` handler in `src/main.js`.

A new system capability therefore always touches three places: the `ipcMain.handle` in `main.js`, the method in `preload.js`, and the renderer caller.

### State

The main process owns the truth: one in-memory `state` object, written to disk 200 ms after the last change (`persist`).

Each window holds a copy in `store.js`. The flow of one change:

1. Renderer calls `store.set(key, value)`. It updates its copy, sends `store:set` to main, and notifies its own subscribers.
2. Main sets `state[key] = value`, schedules a save, and broadcasts `store:changed` to every *other* window.
3. Other windows update their copy and notify their subscribers.

Consequences:

- **A key is replaced whole.** There are no partial updates. To change one setting write `store.set('settings', { ...store.get().settings, x })`. Passing only `{ x }` wipes every other setting.
- **Main also writes.** `checkDue` (every 10 s), notification actions and backup import mutate `reminders` and `tasks` in main and broadcast them. Always read `store.get()` at the moment of the click; never keep a list captured at mount time.
- `store.set(key, value, { silent: true })` skips re-rendering in the calling window only (used by notes so typing does not rebuild the textarea). Other windows still re-render.
- `merge()` in `store.js` is the migration layer. It runs on every load, fills defaults, repairs tasks that lack `listId` / `tags` / `subtasks`, and drops layout entries whose id is not in `WIDGET_IDS`.
- `weather` is a cached key in the same state. It is persisted but deliberately absent from `BACKUP_KEYS`, and import resets it to `null`.

Adding a persisted top-level key: add it to `DEFAULTS` in `store.js`, add it to `BACKUP_KEYS` in `main.js` if a backup should carry it, handle old files in `merge()`, and list it in the `keys` of every widget that draws from it.

### Data shapes

- Task: `{ id, title, done, prio: 0|1|2, due: 'YYYY-MM-DD' | '', created, listId, tags: [], subtasks: [{ id, title, done }], notifiedOn? }`. `due` is a **local date string**, compared as a string.
- Reminder: `{ id, title, due: <epoch ms>, repeat: 'none'|'daily'|'weekdays'|'weekly', fired, done }`. `due` is a **number**.
- Note: `{ id, text, color, pinned, updated }`.
- Location: `{ name, region, country, lat, lon, source: 'gps'|'ip'|'search'|'manual' }`. Only an `ip` (or missing) source is silently upgraded to GPS.
- `weather`: built in `weather.js`. Open-Meteo times are naive strings in the *location's* timezone (`"2026-10-05T14:00"`). Parse them with `parseLocal` or slice them (`fmtTimeStr`, `fmtHourStr`). `weather.units` records the units it was fetched in; a units change refetches rather than converts.

### Widgets

A widget is a default export:

```js
export default {
  id: 'tasks', title: 'Tasks', keys: ['tasks', 'taskLists', 'activeTaskList'],
  bare: false,                       // true = no card chrome (now, summary)
  mount(root) { /* build DOM once, attach listeners once */ return { update: draw }; },
};
```

`mount` runs once. `update()` runs whenever a key in `keys` changes, and on every `settings` change. The same module serves both the dashboard card and the pop-out window (`index.html?widget=<id>`, `bootSolo` in `app.js`), so a widget must not reach outside its `root` or assume the top bar exists.

Widgets talk to the host through window events, not imports: `cn:toast` (`detail: { msg, kind }`), `cn:day` (hourly jumps to a day index), `cn:focus-search`, `cn:reload-weather`.

Adding a widget touches all of these, and missing one fails silently:

| File | What |
|---|---|
| `src/renderer/js/widgets/<id>.js` | the widget |
| `src/renderer/js/widgets/index.js` | import + add to the array |
| `src/renderer/js/store.js` | `WIDGET_IDS` and `DEFAULTS.layout` (omit both for pop-out-only, like `summary`) |
| `src/main.js` | `WIDGET_SIZES` and `WIDGET_LABELS` (tray menu) |
| `src/renderer/js/app.js` | `DESKTOP_WIDGETS` (in-app pop-out menu) |
| `src/renderer/styles.css` | styles under `.wid-<id>` |

### Network

The CSP in `index.html` is the allow-list for the renderer: `connect-src` covers the three Open-Meteo hosts and `api.rainviewer.com`; `img-src` covers OSM and RainViewer tiles. Anything else (NWS, ipwho.is, Nominatim, the RainViewer index) goes through main with `net.fetch` behind an IPC handler, and sends the `Cloudnook/<version> (ai.kitium.cloudnook)` User-Agent where the service requires one.

For a new host choose one: add it to the CSP (renderer `fetch`), or proxy it through main. Do not loosen the CSP with wildcards or `unsafe-eval`. Any new third-party host must also be added to the privacy dialog text in `settings.js`.

### Windows and lifecycle

Closing the main window hides it; the app lives in the tray until Quit. `window-all-closed` is intentionally a no-op. Pop-out windows are frameless and transparent, remember their bounds in `widgetBounds`, and are reopened at launch from `openWidgets`. `summary` is fixed-size.

## Coding rules

- Match the file you are in: 2-space indent, single quotes, semicolons, arrow functions, template-literal HTML, early returns. Dense but readable; no JSDoc blocks, comments only for a non-obvious why.
- Renderer files are ESM `.js`. `src/shared` and `test` are CommonJS `.cjs` with `'use strict'`. `main.js` and `preload.js` are CommonJS. Do not mix them, and do not import `src/shared` from the renderer: it cannot load there.
- No new dependencies, no framework, no TypeScript, no bundler, no build step. If a few lines of platform code do it, write those lines.
- **Every piece of user or network text that goes into an HTML string passes through `esc()`**: task and note text, tags, list names, place names, alert headlines, error messages. Numbers and values from our own constants do not need it.
- Render by setting `innerHTML` on a container and handle events by **delegation on that container** with `e.target.closest('[data-…]')`. Do not attach listeners to elements that a redraw replaces. Use `data-*` attributes as hooks, not classes that also carry style.
- Reuse `util.js` (`$`, `esc`, `uid`, `debounce`, `pad`, `parseLocal`, `fmtClock`, `fmtDateTime`, `deg`, `round`, `UNIT_SYM`, `compass`) and `icons.js` (`kindOf`, `describe`, `icon`) before writing a formatter.
- Logic that can be tested without a DOM or Electron (date maths, formats, parsing) belongs in `src/shared/*.cjs` with a test in `test/`. `store-file.cjs` is the exception: it requires `electron` and cannot be loaded by `node --test`.
- IPC handlers that can fail for a user-visible reason return `{ ok: true, … }` or `{ ok: false, error }` / `{ ok: false, canceled: true }`. The renderer turns `error` into a `cn:toast` with `kind: 'warn'` and stays quiet on `canceled`.
- Platform-only features are gated on both sides: `process.platform` in main, `api.platform` in the renderer (see "Add to Reminders", macOS only).
- Validate what crosses the bridge in main. `app:openExternal` only opens `http(s)` URLs; keep that standard for any new handler that takes a path, URL or script fragment from the renderer.
- Keep `webPrefs()` as it is: `contextIsolation: true`, `sandbox: true`, no `nodeIntegration`.

## Design rules

The look is glass cards over a three-stop gradient, with one accent colour. All of it is driven by variables that `theme.js` sets on `:root` from the user's settings.

- **Colour comes from tokens only**: `--bg1 --bg2 --bg3 --accent --accent-fg --fg --fg-dim --card --card-hover --line --field --shadow --danger --ok`. Derive tints with `color-mix(in srgb, var(--accent) 25%, transparent)`. A hard-coded hex in a widget breaks on at least one of the nine themes, the custom theme, or light tone. The existing exceptions are deliberate and fixed-meaning: sticky-note paper colours, the AQI scale, the sky gradients in `scene.js`, and white text over the weather scene.
- **Two tones.** `html[data-tone]` is `dark` or `light`. Check anything new in both; `daylight` and `paper` are the light themes. Text on the accent uses `--accent-fg`, which `theme.js` computes from the accent's luminance.
- **User-adjustable geometry**: corner radius is `var(--radius)`, glass blur is `var(--blur)`, card fill is `var(--card)` (its alpha is the opacity setting). Font sizes are in `rem`, because the root size is `15px * var(--fs)`. A `px` font size ignores the text-size setting.
- **Motion** must go quiet under `body.noanim` (the Animations setting). CSS animations and transitions are already killed there by one rule; anything driven from JS has to check `settings.animations` itself, as `Scene.set` does.
- **Reuse the primitives** in `styles.css` before adding a class: `.btn`, `.btn.primary`, `.btn.sq`, `.link`, `.chip`, `.seg`, `.switch`, `.slider`, `.srow`, `.empty`, `.iconish`, `.dim`, `.modal-wrap` / `.modal`, `.toast`. Selected state is the class `on`.
- **Layout.** The dashboard is a 12-column grid; a widget is `w4`, `w6`, `w8` or `w12` and collapses at 1180 px and 760 px. A widget must also work as a pop-out between 260×180 and whatever the user drags it to.
- **Drag regions.** `.topbar` and `.solo-bar` are `-webkit-app-region: drag`. Any control placed in them needs `no-drag` or it cannot be clicked. On macOS the top bar and location bar leave 92 px on the left for the traffic lights (`body.mac`).
- **Every widget has an empty state** (`.empty`) for no location, no weather and no items, written as a short friendly sentence that says what to do.
- **Accessibility as the existing code does it**: icon-only buttons get `aria-label` and `title`, toggles get `aria-pressed`, dialogs get `role="dialog" aria-modal="true"`, a focus trap and Escape, decorative SVG gets `aria-hidden="true"`, form fields get `aria-label`.
- **Copy** is sentence case, warm and brief ("No reminders. Add one above and Cloudnook will nudge you."). British spelling in UI strings ("colour"). Units and clock format always come from settings (`UNIT_SYM`, `clock24`), never hard-coded.
- Icons are inline SVG: 24-unit viewBox, stroked with `currentColor`, no fill. Weather icons come from `icon(code, isDay, size)`. No icon fonts, no image files, no emoji as icons.

## Mistakes a weaker model makes here

1. **Calling Node from the renderer** (`require`, `fs`, `path`, `process`). It is sandboxed. Add an IPC handler in `main.js` and expose it in `preload.js`.
2. **Adding a handler in `main.js` and forgetting `preload.js`**, or the reverse. The call is then `undefined is not a function` or hangs forever. Change both in the same edit and grep the channel name to confirm it appears in both files.
3. **Partial `store.set`.** `store.set('settings', { theme: 'ocean' })` deletes every other setting. Spread the current value first.
4. **Mutating a store array in place and expecting a save.** Nothing is sent until `store.set` is called. Build a new array with `map` / `filter` and set it. (Notes mutates then calls a debounced silent `set`; that is the one deliberate exception, do not copy it elsewhere.)
5. **Interpolating user text into HTML without `esc()`.** Task titles, tags, note text and place names are stored XSS in a window that holds the IPC bridge. Check every `${…}` you add.
6. **Attaching listeners inside `draw()`.** `update()` runs on every relevant store change and on every settings change, so listeners pile up or are lost when `innerHTML` replaces the nodes. Attach once in `mount`, on the container.
7. **Fetching a new host from the renderer.** The CSP blocks it and the only sign is a console error. Add the host to the CSP or proxy through main, then check the console.
8. **Treating Open-Meteo time strings as UTC or as the user's timezone.** `new Date("2026-10-05T14:00")` gives the wrong moment for any city in another zone. Use `parseLocal` and the string-slicing formatters; for a live clock in the location's zone use `Intl.DateTimeFormat` with `timeZone: weather.tz`, as `now.js` does.
9. **Confusing the two `due` types.** Task `due` is a `'YYYY-MM-DD'` string; reminder `due` is epoch milliseconds. Sorting, comparing or exporting one with the other's logic runs without error and silently misbehaves.
10. **Building "today" with `toISOString().slice(0, 10)`.** That is the UTC date and is wrong for part of every day outside UTC. Use local parts (`todayStr` in `schedule.cjs`).
11. **Hard-coding colours, radii or `px` font sizes.** It looks right on the default theme and breaks on light tone, custom themes or the text-size slider. Use the tokens and `rem`.
12. **Adding a widget in one or two of its six places.** It then fails to appear in the grid, the tray menu or the pop-out menu, or gets filtered out of the saved layout on next launch by `merge()`. Use the table above as the list.
13. **Adding a state key without `DEFAULTS`, `merge()` or `BACKUP_KEYS`.** Existing users get `undefined` on upgrade, or the data is silently left out of backups.
14. **Running `npm run dist` to "check the build".** On macOS it replaces the installed app in `/Applications` and deletes `dist/`. Use `npx electron-builder --mac --dir`, and ask first.
15. **Testing against the real profile.** A plain `npm start` reads and writes the user's actual tasks and notes, and refuses to start if the installed app is already running. Use `CN_USERDATA`.
16. **Reporting a UI change as done from the diff alone.** There are no UI tests and no types. Take a `CN_SHOT` screenshot and look at it, in a dark and a light theme when colour is involved, and at pop-out size when a widget is involved.
17. **Reaching for a dependency or a refactor.** No React, Tailwind, lodash, date library, state library, TypeScript conversion or bundler. No splitting `main.js` or `app.js` into modules unless asked. The small codebase is the feature.
18. **Putting user strings into AppleScript or shell commands unescaped.** `reminders:add` builds an `osascript` source string. Use `execFile` with an argument array (never `exec` with a joined string), and escape both `\` and `"` in anything embedded in the script.
19. **Changing the store file format casually.** `CNENC1:` + base64 is the encrypted form and plain JSON is the fallback; both must stay readable, or existing users lose their data on update.
20. **Breaking the "runs unsigned" path.** Local builds must succeed with no signing or Apple env vars set; `dist.js` and `notarize.js` both skip cleanly. Do not make credentials required, and never read or print `CSC_*` / `APPLE_*` values.
21. **Assuming the updater runs in development.** `electron-updater` is only loaded when `app.isPackaged`. In dev the status is `dev`; it cannot be exercised with `npm start`.
22. **Forgetting the second window.** A change that works in the dashboard can break the pop-out (no top bar, no grid, transparent body, `height: 100vh`) or leave it stale because the widget's `keys` do not list the key that changed.

## Working agreement

- Before non-trivial work, state in two or three lines what will change and how it will be proven. Then start, unless something is ambiguous or cannot be undone.
- Make the smallest complete change. No refactors, renames, new dependencies or new abstractions that were not asked for. The neighbouring code wins over general best practice.
- Ask before: committing, pushing, running `npm run dist` / `dist:*`, publishing a release, deleting files, running `npm run icons` (it overwrites committed assets), or anything that reads or writes the real `userData` folder or `/Applications`.
- Do not open `.env` files, certificates or key files.
- When two approaches are both reasonable, give each in one line and say which you would pick. Do not choose silently on the data model, the file format, the CSP, or anything that sends user data to a new host.
- If the same fix fails twice, stop and report what was learned instead of trying a third variation.

## Before saying a task is done

- [ ] `npm test` was run and the pass/fail counts are quoted. New logic in `src/shared` has a test.
- [ ] For any renderer or main change: the app was launched with `CN_USERDATA` (and `CN_SHOT` for visual changes), the screenshot was opened and looked at, and no new errors appeared on the terminal or in the DevTools console.
- [ ] Visual change: checked on one dark theme and one light theme (`daylight` or `paper`), and with a non-default text size if text was added.
- [ ] Widget change: checked in the dashboard and as a pop-out, with data and in its empty state.
- [ ] Every new `${…}` in an HTML string that can carry user or network text goes through `esc()`.
- [ ] New IPC channel: handler in `main.js`, method in `preload.js`, input validated in main, failure returned as `{ ok: false, error }`.
- [ ] New state key or field: `DEFAULTS`, `merge()` for old files, `BACKUP_KEYS` if it should be backed up, widget `keys`.
- [ ] New network host: CSP or main-process proxy, plus the privacy dialog text.
- [ ] New widget: all six places in the table.
- [ ] No new dependency, no build step, no change to `webPrefs()`, no loosened CSP.
- [ ] `git status` shows only the files meant to change; nothing was committed or packaged without being asked.
- [ ] The report leads with the outcome, then lists files changed, commands run with their results, what was **not** run or verified in plain words ("I did not run X"; never "should work"), what the user must do next, and anything noticed but not fixed, one line each.

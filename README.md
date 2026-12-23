# Device Health Check

A Windows desktop app that scans a PC/laptop's real hardware — battery wear,
drive health, RAM, CPU generation, device age, CPU temperature — and gives a
plain-language, percentage-based "buy / don't buy" verdict. Built for
checking a used laptop or PC before paying for it.

No API keys, no internet connection, and no paid service are used anywhere
in this app. Every reading comes straight from Windows and the hardware
itself (via the `systeminformation` library and built-in Windows
PowerShell/WMI commands).

## Important, read this first

A browser can never read real hardware internals (CPU model, SSD health,
battery wear, temperatures, etc.) — that is a security restriction of every
browser, not something a paid tool fixes. That is why this had to be built
as an installable Windows app instead of a website. Some readings also
depend on what the specific laptop's manufacturer exposes to Windows; where
a value genuinely isn't available, the app says so plainly instead of
guessing — it will never silently invent a number.

## 1. Requirements (one-time, on your Windows PC)

- Install **Node.js LTS** from https://nodejs.org (this gives you `npm`).
- Windows 10 or 11 (battery wear and disk health checks are Windows-only;
  on macOS/Linux those specific rows will show "not available").

## 2. Set up the project

Open a terminal (Command Prompt / PowerShell) inside this folder and run:

```
npm install
```

This downloads Electron and the `systeminformation` library (both free,
open-source, no account or key needed). It only needs to be done once.

## 3. Run it while developing

```
npm start
```

This opens the app window directly — good for testing changes.

## 4. Build the final installable .exe

```
npm run dist:win
```

This produces two files inside the `dist/` folder:
- `Device Health Check Setup <version>.exe` — a normal installer
- `Device Health Check <version>.exe` (portable) — a single file that runs
  with no installation, good for handing to someone else or running from a
  USB stick while standing in front of the laptop you're about to buy

## How the score is calculated

See `src/modules/scorer.js` — every factor and its weight is documented in
comments there. In short: battery health (25%), storage health (20%), RAM
(15%), CPU generation (15%), device age (15%), CPU temperature (10%). If a
factor can't be measured on a given machine, it's dropped and the remaining
weights are rescaled — the app never fills a gap with an assumed value.

## Project structure

```
src/
  main.js                 Electron main process, window + IPC
  preload.js               Safe bridge exposed to the UI
  modules/
    data-collector.js      Gathers every raw hardware reading
    win-extra.js            Windows-only PowerShell/WMI probes (battery wear, disk health, install date)
    scorer.js                Turns raw data into the 0-100 verdict
  renderer/
    index.html, style.css, renderer.js    The UI
```

## Honest limitations

- Some laptops (especially many consumer/OEM models) don't expose battery
  wear data or SMART disk health to software at all — this is a
  manufacturer restriction, not a bug in this app.
- CPU temperature sometimes needs a kernel-level sensor driver some laptops
  don't ship; when that's the case the row will say so.
- "Device age" uses the Windows install date as the best available signal;
  a factory reset or reinstalled OS will make a machine look newer than it
  physically is. The app discloses this in the detail text for that row.

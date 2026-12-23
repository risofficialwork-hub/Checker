/**
 * Turns the raw hardware snapshot into a 0-100 score and a plain verdict.
 *
 * Design rule: a factor only contributes if we actually measured it.
 * If a reading is unavailable (sensor missing, needs admin rights, OEM
 * blocks it, etc.) that factor's weight is dropped and the remaining
 * weights are rescaled to 100%, instead of guessing a value. The UI
 * always shows which factors were skipped and why.
 */

const CURRENT_YEAR = new Date().getFullYear();

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

// --- Individual factor scorers (each returns 0-100 or null if unknown) ---

function scoreBatteryHealth(raw) {
  const pct = raw.batteryWear?.healthPercent;
  if (typeof pct !== 'number') return { score: null, detail: 'Battery wear data not exposed by this device/Windows edition.' };
  let score;
  if (pct >= 85) score = 100;
  else if (pct >= 70) score = 80;
  else if (pct >= 55) score = 55;
  else if (pct >= 40) score = 30;
  else score = 10;

  const cycles = raw.batteryWear?.cycleCount;
  let cycleNote = '';
  if (typeof cycles === 'number') {
    if (cycles > 1000) { score = clamp(score - 15, 0, 100); cycleNote = ` High cycle count (${cycles}).`; }
    else if (cycles > 600) { score = clamp(score - 7, 0, 100); cycleNote = ` Moderate cycle count (${cycles}).`; }
  }
  return { score, detail: `Battery capacity is ${pct}% of its original design capacity.${cycleNote}` };
}

function scoreStorageHealth(raw) {
  const disks = raw.physicalDiskHealth;
  if (!disks || disks.length === 0) return { score: null, detail: 'Disk health status not exposed by this device/Windows edition.' };
  let worst = 100;
  const parts = [];
  for (const d of disks) {
    const status = (d.HealthStatus || '').toLowerCase();
    let s = 100;
    if (status === 'warning') s = 50;
    else if (status === 'unhealthy') s = 5;
    else if (status !== 'healthy') s = 70; // unknown status, mild caution
    worst = Math.min(worst, s);
    parts.push(`${d.FriendlyName || 'Disk'}: ${d.HealthStatus || 'Unknown'}`);
  }
  return { score: worst, detail: parts.join(', ') };
}

function scoreRam(raw) {
  const totalGb = raw.mem?.total ? raw.mem.total / (1024 ** 3) : null;
  if (!totalGb) return { score: null, detail: 'Memory size not detected.' };
  let score;
  if (totalGb >= 16) score = 100;
  else if (totalGb >= 12) score = 85;
  else if (totalGb >= 8) score = 65;
  else if (totalGb >= 4) score = 35;
  else score = 15;
  return { score, detail: `${totalGb.toFixed(1)} GB RAM installed.` };
}

function extractCpuGeneration(cpu) {
  if (!cpu) return null;
  const brand = `${cpu.brand || ''} ${cpu.model || ''}`;
  // Intel Core: e.g. "i5-10400", "i7-1165G7" -> first 1-2 digits before the rest is the generation
  const intelMatch = brand.match(/i[3579]-(\d{4,5})/i);
  if (intelMatch) {
    const digits = intelMatch[1];
    // 4-digit models starting with 1 (e.g. 1165G7, 1235U) are 10th gen or newer.
    const gen = digits.length === 5 || digits.startsWith('1') ? parseInt(digits.slice(0, 2), 10) : parseInt(digits.slice(0, 1), 10);
    return { vendor: 'Intel', generation: gen };
  }
  // AMD Ryzen: e.g. "Ryzen 5 5600U" -> first digit is the series/generation
  const amdMatch = brand.match(/Ryzen\s+[3579]\s+(\d{4})/i);
  if (amdMatch) {
    const gen = parseInt(amdMatch[1].slice(0, 1), 10);
    return { vendor: 'AMD', generation: gen };
  }
  return null;
}

function scoreCpuGeneration(raw) {
  const info = extractCpuGeneration(raw.cpu);
  if (!info) return { score: null, detail: 'Could not reliably parse a generation number from the CPU model string.' };

  // Rough, generously-rounded mapping of "how many generations old" to a score.
  // Intel generation numbers run ~1/gen; AMD Ryzen series numbers too.
  const approxGenerationsPerYear = 1; // both vendors ship ~1 numbered gen/series per year
  const estimatedAge = info.vendor === 'Intel'
    ? (14 - info.generation) // 14th gen was current around 2024
    : (7 - info.generation); // Ryzen 7000 series was current around 2023

  let score;
  if (estimatedAge <= 1) score = 100;
  else if (estimatedAge <= 3) score = 80;
  else if (estimatedAge <= 5) score = 55;
  else if (estimatedAge <= 8) score = 30;
  else score = 10;

  return { score, detail: `${info.vendor} CPU, generation/series ${info.generation} (${raw.cpu.brand || raw.cpu.model}).` };
}

function scoreDeviceAge(raw) {
  // Prefer the OS install date (actual service history); fall back to the
  // BIOS release date (manufacturing-era proxy) only if the former is missing.
  const installDate = raw.osInstallDate ? new Date(raw.osInstallDate) : null;
  const biosDate = raw.bios?.releaseDate ? new Date(raw.bios.releaseDate) : null;
  const refDate = (installDate && !isNaN(installDate)) ? installDate : (biosDate && !isNaN(biosDate) ? biosDate : null);
  if (!refDate) return { score: null, detail: 'Could not determine install date or BIOS build date.' };

  const ageYears = (Date.now() - refDate.getTime()) / (1000 * 60 * 60 * 24 * 365.25);
  let score;
  if (ageYears <= 1.5) score = 100;
  else if (ageYears <= 3) score = 80;
  else if (ageYears <= 5) score = 55;
  else if (ageYears <= 7) score = 30;
  else score = 10;

  const basis = (installDate && !isNaN(installDate)) ? 'Windows install date' : 'BIOS build date';
  return { score, detail: `~${ageYears.toFixed(1)} years old, based on ${basis} (${refDate.toDateString()}). A factory reset or reinstall can make this look newer than the physical hardware really is.` };
}

function scoreCpuTemperature(raw) {
  const main = raw.cpuTemp?.main;
  if (typeof main !== 'number' || main <= 0) {
    return { score: null, detail: 'No hardware temperature sensor exposed to software on this device.' };
  }
  let score;
  if (main <= 55) score = 100;
  else if (main <= 70) score = 80;
  else if (main <= 80) score = 55;
  else if (main <= 90) score = 30;
  else score = 10;
  return { score, detail: `CPU is currently at ${main}°C (idle/light-load reading).` };
}

function computeVerdict(raw) {
  const factors = [
    { key: 'battery', label: 'Battery health', weight: 25, ...scoreBatteryHealth(raw) },
    { key: 'storage', label: 'Storage (SSD/HDD) health', weight: 20, ...scoreStorageHealth(raw) },
    { key: 'ram', label: 'Memory (RAM)', weight: 15, ...scoreRam(raw) },
    { key: 'cpuGen', label: 'CPU generation', weight: 15, ...scoreCpuGeneration(raw) },
    { key: 'deviceAge', label: 'Device age', weight: 15, ...scoreDeviceAge(raw) },
    { key: 'cpuTemp', label: 'CPU temperature', weight: 10, ...scoreCpuTemperature(raw) }
  ];

  const known = factors.filter(f => typeof f.score === 'number');
  const unavailable = factors.filter(f => typeof f.score !== 'number');

  let finalScore = null;
  if (known.length > 0) {
    const totalWeight = known.reduce((sum, f) => sum + f.weight, 0);
    const weightedSum = known.reduce((sum, f) => sum + (f.score * f.weight), 0);
    finalScore = Math.round(weightedSum / totalWeight);
  }

  let label, advice;
  if (finalScore === null) {
    label = 'Not enough data';
    advice = 'Too few readings were available on this device to produce a verdict. Run this on the actual Windows machine you plan to buy, ideally plugged in and after it has been on for a few minutes.';
  } else if (finalScore >= 80) {
    label = 'Good to buy';
    advice = 'Hardware checks out well across the board. Still worth a short physical check (hinges, keyboard, ports) before paying.';
  } else if (finalScore >= 65) {
    label = 'Buy, minor concerns';
    advice = 'Mostly healthy, with one or two things below ideal. Fine to buy, but use the weaker factor(s) below to negotiate the price.';
  } else if (finalScore >= 50) {
    label = 'Proceed with caution';
    advice = 'Mixed results. Only buy at a meaningfully reduced price, and budget for a likely battery or storage replacement soon.';
  } else if (finalScore >= 35) {
    label = 'Not recommended';
    advice = 'Multiple weak factors. Only worth it if the price is very low and you accept near-term repair costs.';
  } else {
    label = 'Do not buy';
    advice = 'Core components are in poor shape. Walk away unless it is essentially being given away for parts.';
  }

  return {
    score: finalScore,
    buyPercent: finalScore,
    notBuyPercent: finalScore === null ? null : 100 - finalScore,
    label,
    advice,
    factors: factors.map(f => ({
      key: f.key,
      label: f.label,
      weight: f.weight,
      score: f.score,
      detail: f.detail,
      available: typeof f.score === 'number'
    })),
    unavailableCount: unavailable.length
  };
}

module.exports = { computeVerdict };

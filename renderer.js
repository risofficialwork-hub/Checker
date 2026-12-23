const idleState = document.getElementById('idleState');
const scanningState = document.getElementById('scanningState');
const resultState = document.getElementById('resultState');
const scanBtn = document.getElementById('scanBtn');
const scanBtnCenter = document.getElementById('scanBtnCenter');
const scanTimestamp = document.getElementById('scanTimestamp');

function gb(bytes) {
  if (typeof bytes !== 'number') return null;
  return (bytes / (1024 ** 3)).toFixed(1) + ' GB';
}

function fallback(value, unit = '') {
  if (value === null || value === undefined || value === '') return 'Not available';
  return `${value}${unit}`;
}

async function runScan() {
  idleState.classList.add('hidden');
  resultState.classList.add('hidden');
  scanningState.classList.remove('hidden');
  scanBtn.disabled = true;

  try {
    const { raw, verdict, scannedAt } = await window.deviceHealth.runFullScan();
    renderVerdict(verdict);
    renderFactors(verdict);
    renderRawData(raw);
    scanTimestamp.textContent = 'Last scanned ' + new Date(scannedAt).toLocaleTimeString();
    scanningState.classList.add('hidden');
    resultState.classList.remove('hidden');
  } catch (e) {
    scanningState.classList.add('hidden');
    idleState.classList.remove('hidden');
    alert('Scan failed: ' + (e?.message || e));
  } finally {
    scanBtn.disabled = false;
  }
}

function renderVerdict(verdict) {
  const gaugeFill = document.getElementById('gaugeFill');
  const gaugeNumber = document.getElementById('gaugeNumber');
  const verdictLabel = document.getElementById('verdictLabel');
  const verdictAdvice = document.getElementById('verdictAdvice');
  const verdictSplit = document.getElementById('verdictSplit');

  const score = verdict.score;
  const TOTAL_LEN = 251.2;

  if (score === null) {
    gaugeFill.style.strokeDashoffset = TOTAL_LEN;
    gaugeNumber.textContent = '—';
  } else {
    gaugeFill.style.strokeDashoffset = String(TOTAL_LEN * (1 - score / 100));
    gaugeFill.style.stroke = score >= 80 ? 'var(--good)' : score >= 50 ? 'var(--warn)' : 'var(--bad)';
    gaugeNumber.textContent = String(score);
  }

  verdictLabel.textContent = verdict.label;
  verdictAdvice.textContent = verdict.advice;
  verdictSplit.textContent = score === null
    ? ''
    : `Recommended to buy: ${verdict.buyPercent}%  ·  Not recommended: ${verdict.notBuyPercent}%`;
}

function pillClass(score) {
  if (typeof score !== 'number') return 'pill-unknown';
  if (score >= 80) return 'pill-good';
  if (score >= 50) return 'pill-warn';
  return 'pill-bad';
}

function renderFactors(verdict) {
  const list = document.getElementById('factorsList');
  list.innerHTML = '';
  verdict.factors.forEach((f) => {
    const row = document.createElement('div');
    row.className = 'factor-row';
    row.innerHTML = `
      <div>
        <div class="factor-name">${f.label}</div>
        <div class="factor-weight">${f.weight}% of score</div>
      </div>
      <div class="factor-score-pill ${pillClass(f.score)}">${typeof f.score === 'number' ? f.score : 'N/A'}</div>
      <div class="factor-detail">${f.detail}</div>
    `;
    list.appendChild(row);
  });
}

function section(title, rows) {
  const filtered = rows.filter(r => r[1] !== undefined);
  if (filtered.length === 0) return '';
  const body = filtered.map(([k, v]) => `
    <div class="raw-grid-key">${k}</div>
    <div class="raw-grid-value">${fallback(v)}</div>
  `).join('');
  return `
    <div class="raw-section">
      <div class="raw-section-title">${title}</div>
      <div class="raw-grid">${body}</div>
    </div>
  `;
}

function renderRawData(raw) {
  const container = document.getElementById('rawSections');
  const html = [];

  html.push(section('System', [
    ['Manufacturer', raw.system?.manufacturer],
    ['Model', raw.system?.model],
    ['Motherboard', raw.baseboard ? `${raw.baseboard.manufacturer || ''} ${raw.baseboard.model || ''}`.trim() : undefined],
    ['BIOS version', raw.bios?.version],
    ['BIOS build date', raw.bios?.releaseDate],
    ['Windows install date', raw.osInstallDate ? new Date(raw.osInstallDate).toDateString() : undefined],
    ['OS', raw.osInfo ? `${raw.osInfo.distro} ${raw.osInfo.release}` : undefined],
    ['Architecture', raw.osInfo?.arch]
  ]));

  html.push(section('CPU', [
    ['Model', raw.cpu ? `${raw.cpu.manufacturer || ''} ${raw.cpu.brand || raw.cpu.model || ''}`.trim() : undefined],
    ['Physical cores', raw.cpu?.physicalCores],
    ['Logical cores (threads)', raw.cpu?.cores],
    ['Base speed', raw.cpu?.speed ? raw.cpu.speed + ' GHz' : undefined],
    ['Current speed', raw.cpuSpeed?.avg ? raw.cpuSpeed.avg + ' GHz' : undefined],
    ['Temperature (main)', (typeof raw.cpuTemp?.main === 'number' && raw.cpuTemp.main > 0) ? raw.cpuTemp.main + ' °C' : undefined]
  ]));

  html.push(section('Memory', [
    ['Total RAM', gb(raw.mem?.total)],
    ['Used', gb(raw.mem?.used)],
    ['Free', gb(raw.mem?.free)],
    ['Modules', raw.memLayout && raw.memLayout.length
      ? raw.memLayout.map(m => `${gb(m.size)} ${m.type || ''} @ ${m.clockSpeed || '?'}MHz`).join(' + ')
      : undefined]
  ]));

  if (raw.diskLayout && raw.diskLayout.length) {
    raw.diskLayout.forEach((d, i) => {
      html.push(section(`Storage ${i + 1}: ${d.name || d.type || 'Drive'}`, [
        ['Type', d.type],
        ['Vendor', d.vendor],
        ['Size', gb(d.size)],
        ['Interface', d.interfaceType]
      ]));
    });
  }

  if (raw.physicalDiskHealth && raw.physicalDiskHealth.length) {
    raw.physicalDiskHealth.forEach((d, i) => {
      html.push(section(`Storage ${i + 1} health (Windows)`, [
        ['Health status', d.HealthStatus],
        ['Operational status', d.OperationalStatus],
        ['Media type', d.MediaType]
      ]));
    });
  }

  const hasBattery = raw.battery && raw.battery.hasBattery;
  if (hasBattery) {
    html.push(section('Battery', [
      ['Current charge', raw.battery.percent !== undefined ? raw.battery.percent + '%' : undefined],
      ['Charging', raw.battery.isCharging !== undefined ? (raw.battery.isCharging ? 'Yes' : 'No') : undefined],
      ['Design capacity', raw.batteryWear?.designedCapacity ? raw.batteryWear.designedCapacity + ' mWh' : undefined],
      ['Full charge capacity', raw.batteryWear?.fullChargedCapacity ? raw.batteryWear.fullChargedCapacity + ' mWh' : undefined],
      ['Health', raw.batteryWear?.healthPercent !== null && raw.batteryWear?.healthPercent !== undefined ? raw.batteryWear.healthPercent + '%' : undefined],
      ['Cycle count', raw.batteryWear?.cycleCount]
    ]));
  }

  if (raw.graphics?.displays?.length) {
    raw.graphics.displays.forEach((disp, i) => {
      html.push(section(`Display ${i + 1}`, [
        ['Resolution', disp.resolutionX && disp.resolutionY ? `${disp.resolutionX} x ${disp.resolutionY}` : undefined],
        ['Size (diagonal)', disp.sizeX && disp.sizeY ? `${Math.sqrt(disp.sizeX ** 2 + disp.sizeY ** 2) / 25.4 | 0} inch (approx)` : undefined],
        ['Refresh rate', disp.currentRefreshRate ? disp.currentRefreshRate + ' Hz' : undefined]
      ]));
    });
  }

  if (raw.graphics?.controllers?.length) {
    raw.graphics.controllers.forEach((gpu, i) => {
      html.push(section(`GPU ${i + 1}`, [
        ['Model', gpu.model],
        ['VRAM', gpu.vram ? gpu.vram + ' MB' : undefined]
      ]));
    });
  }

  container.innerHTML = html.join('');
}

scanBtn.addEventListener('click', runScan);
scanBtnCenter.addEventListener('click', runScan);

// Scan automatically as soon as the app opens.
runScan();

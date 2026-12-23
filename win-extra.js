const { exec } = require('child_process');
const os = require('os');

const IS_WINDOWS = process.platform === 'win32';

/**
 * Runs a PowerShell command and parses its ConvertTo-Json output.
 * Resolves to null instead of throwing if PowerShell, the cmdlet, or the
 * permission isn't available — the caller must treat null as
 * "not available on this device", never fill it with a guess.
 */
function runPowerShellJson(command, timeoutMs = 8000) {
  return new Promise((resolve) => {
    if (!IS_WINDOWS) return resolve(null);
    const full = `powershell -NoProfile -NonInteractive -Command "${command} | ConvertTo-Json -Depth 4"`;
    exec(full, { timeout: timeoutMs, windowsHide: true }, (err, stdout) => {
      if (err || !stdout || !stdout.trim()) return resolve(null);
      try {
        resolve(JSON.parse(stdout));
      } catch {
        resolve(null);
      }
    });
  });
}

// Battery wear: FullChargedCapacity / DesignedCapacity from the WMI
// battery static-data classes. These two numbers are the same ones
// Windows' own "powercfg /batteryreport" is built from.
async function getBatteryWear() {
  const design = await runPowerShellJson(
    'Get-CimInstance -Namespace root\\wmi -ClassName BatteryStaticData | Select-Object -First 1 DesignedCapacity'
  );
  const full = await runPowerShellJson(
    'Get-CimInstance -Namespace root\\wmi -ClassName BatteryFullChargedCapacity | Select-Object -First 1 FullChargedCapacity'
  );
  const cycle = await runPowerShellJson(
    'Get-CimInstance -Namespace root\\wmi -ClassName BatteryCycleCount | Select-Object -First 1 CycleCount'
  );

  const designedCapacity = design?.DesignedCapacity ?? null;
  const fullChargedCapacity = full?.FullChargedCapacity ?? null;
  const cycleCount = cycle?.CycleCount ?? null;

  let healthPercent = null;
  if (designedCapacity && fullChargedCapacity && designedCapacity > 0) {
    healthPercent = Math.round((fullChargedCapacity / designedCapacity) * 1000) / 10;
    // Clamp - a battery can briefly report >100% right after calibration
    if (healthPercent > 100) healthPercent = 100;
  }

  return { designedCapacity, fullChargedCapacity, cycleCount, healthPercent };
}

// Storage health via the built-in Storage module (Windows 8/Server 2012+).
// HealthStatus is Windows' own verdict: "Healthy" / "Warning" / "Unhealthy".
async function getPhysicalDiskHealth() {
  const result = await runPowerShellJson(
    'Get-PhysicalDisk | Select-Object FriendlyName,MediaType,HealthStatus,OperationalStatus,Size'
  );
  if (!result) return null;
  return Array.isArray(result) ? result : [result];
}

// When the device's Windows install happened — the closest free, reliable
// proxy we have for "how long has this machine actually been in service"
// (a factory reset or OS reinstall will reset this, which is disclosed to
// the user rather than silently treated as the device's true age).
async function getOsInstallDate() {
  const result = await runPowerShellJson(
    "(Get-CimInstance -ClassName Win32_OperatingSystem).InstallDate.ToString('o')"
  );
  if (!result) return null;
  const d = new Date(result);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

module.exports = {
  IS_WINDOWS,
  getBatteryWear,
  getPhysicalDiskHealth,
  getOsInstallDate
};

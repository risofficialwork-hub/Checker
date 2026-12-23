const si = require('systeminformation');
const winExtra = require('./win-extra');

/**
 * Pulls every data point the app shows. Every field is either a real
 * measurement from the OS/hardware or explicitly null — nothing here is
 * invented or defaulted to make the report look more complete than the
 * machine actually allows.
 */
async function collectAllData() {
  const [
    system,
    bios,
    baseboard,
    osInfo,
    cpu,
    cpuTemp,
    cpuSpeed,
    mem,
    memLayout,
    diskLayout,
    fsSize,
    battery,
    graphics
  ] = await Promise.all([
    si.system().catch(() => null),
    si.bios().catch(() => null),
    si.baseboard().catch(() => null),
    si.osInfo().catch(() => null),
    si.cpu().catch(() => null),
    si.cpuTemperature().catch(() => null),
    si.cpuCurrentSpeed().catch(() => null),
    si.mem().catch(() => null),
    si.memLayout().catch(() => null),
    si.diskLayout().catch(() => null),
    si.fsSize().catch(() => null),
    si.battery().catch(() => null),
    si.graphics().catch(() => null)
  ]);

  let time = null;
  try { time = si.time(); } catch { time = null; }

  const [batteryWear, physicalDiskHealth, osInstallDate] = await Promise.all([
    winExtra.getBatteryWear().catch(() => null),
    winExtra.getPhysicalDiskHealth().catch(() => null),
    winExtra.getOsInstallDate().catch(() => null)
  ]);

  return {
    platform: process.platform,
    isWindows: winExtra.IS_WINDOWS,
    system,
    bios,
    baseboard,
    osInfo,
    cpu,
    cpuTemp,
    cpuSpeed,
    mem,
    memLayout,
    diskLayout,
    fsSize,
    battery,
    batteryWear,
    physicalDiskHealth,
    graphics,
    time,
    osInstallDate
  };
}

module.exports = { collectAllData };

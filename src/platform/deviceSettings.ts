// Settings that belong to this device, not to a save slot (☰ › THIS DEVICE): kept in the
// browser's localStorage, so every slot on this phone shares them and an exported save doesn't
// carry them. (Like a small JSON config file next to a Python program.)

export interface DeviceSettings {
  /** Show the frame time and frames per second (for checking the budgets in design/data/performance.csv). */
  showFrameTime: boolean;
}

const KEY = 'astrofarmer.device';
const DEFAULTS: DeviceSettings = { showFrameTime: false };

export function loadDeviceSettings(): DeviceSettings {
  try {
    const raw = localStorage.getItem(KEY);
    return { ...DEFAULTS, ...(raw ? (JSON.parse(raw) as Partial<DeviceSettings>) : {}) };
  } catch {
    // Storage blocked or the value damaged: the defaults.
    return { ...DEFAULTS };
  }
}

export function saveDeviceSettings(s: DeviceSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Not kept (private browsing): it still applies until the page closes.
  }
}

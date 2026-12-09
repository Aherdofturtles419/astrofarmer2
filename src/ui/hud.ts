import { formatDuration } from '../sim/clock';

/** "12 s", "4 m 12 s", then hours as formatDuration gives them: a countdown that ticks every second. */
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} m ${String(s % 60).padStart(2, '0')} s`;
  return formatDuration(s);
}

function byId(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el;
}

/** Metres, switching to kilometres for big numbers: "1,234 m", "12.3 km". */
export function formatDistance(m: number): string {
  if (!Number.isFinite(m)) return '∞';
  if (Math.abs(m) >= 10000) return `${(m / 1000).toFixed(1)} km`;
  return `${Math.round(m).toLocaleString('en-US')} m`;
}

export function formatSpeed(v: number, signed = false): string {
  const text = `${Math.abs(v).toFixed(1)} m/s`;
  if (!signed || Math.abs(v) < 0.05) return text;
  return `${v > 0 ? '+' : '−'}${text}`;
}

/** Seconds for a message to fade in or out. */
const MESSAGE_FADE = 0.35;

export interface HudValues {
  altitude: number;
  speed: number;
  /** True when speed and horizontal are relative to the stars (in orbit), false when relative to the ground. */
  orbital: boolean;
  vertical: number;
  horizontal: number;
  /** Heights of the high and low points above the base radius, or null when not flying. */
  apoapsis: number | null;
  periapsis: number | null;
}

/** What the fuel panel shows. */
export interface FuelValues {
  /** Fuel the lit engines can reach, as a share of what the vessel holds when full (0..1). */
  share: number;
  /** Speed change that fuel gives (m/s), or Infinity with infinite fuel. */
  deltaV: number;
}

/** What the power readout shows. */
export interface PowerValues {
  /** Electricity stored, as a share of what the vessel can hold (0..1), or null with no batteries. */
  share: number | null;
  /** Seconds until flat at the current drain (Infinity when charging or steady). */
  left: number;
  infinite: boolean;
}

/** What the SAS button shows. */
export interface SasValues {
  /** The mode, as the button says it, e.g. "HOLD". */
  mode: string;
  /** False with no part that has SAS (debris): the button is hidden. */
  shown: boolean;
  /** False when out of power. */
  works: boolean;
}

/** What the time bar shows. */
export interface TimeBarValues {
  /** Universe time as text, e.g. "T+ 0:12:34". */
  clock: string;
  /** Warp speed (1, 5, … 1000), or 0 while paused. */
  rate: number;
  physics: boolean;
  paused: boolean;
  /** Whether a time skip is possible right now (coasting on rails or landed). */
  canSkip: boolean;
}

/** The text on top of the game: flight numbers, status badge, messages, throttle bar, time bar and build stamp. */
export class Hud {
  private readonly fields = {
    alt: byId('h-alt'),
    spd: byId('h-spd'),
    spdKey: byId('h-spd-k'),
    vs: byId('h-vs'),
    ap: byId('h-ap'),
    pe: byId('h-pe'),
    hs: byId('h-hs'),
  };
  private readonly status = byId('status');
  private readonly message = byId('message');
  private readonly fill = byId('throttle-fill');
  private readonly knob = byId('throttle-knob');
  private readonly throttleLabel = byId('throttle-label');
  private readonly throttleEl = byId('throttle');
  private readonly mapButton = byId('b-map');
  private mapPick: string | null = null;
  private readonly fuel = {
    pct: byId('fuel-pct'),
    fill: byId('fuel-fill'),
    dv: byId('fuel-dv'),
  };
  private lastFuel = -1;
  private readonly stage = {
    button: byId('b-stage'),
    fill: byId('stage-fill'),
    label: byId('stage-label'),
    what: byId('stage-what'),
  };
  private lastStageFill = -1;
  private readonly power = {
    pct: byId('power-pct'),
    fill: byId('power-fill'),
    left: byId('power-left'),
  };
  private lastPower = -1;
  private readonly sasButton = byId('b-sas');
  private readonly chuteButton = byId('b-chute');
  private readonly time = {
    label: byId('time-label'),
    warp: byId('warp-label'),
    pause: byId('b-pause'),
    skip: byId('b-skip') as HTMLButtonElement,
    menu: byId('skip-menu'),
  };
  private messageTime = 0;
  private messageAlpha = 0;
  private lastThrottle = -1;

  /** Only touch the page when the text really changes (cheaper for the browser). */
  private set(el: HTMLElement, text: string): void {
    if (el.textContent !== text) el.textContent = text;
  }

  update(v: HudValues): void {
    this.set(this.fields.alt, formatDistance(v.altitude));
    this.set(this.fields.spd, formatSpeed(v.speed));
    this.set(this.fields.spdKey, v.orbital ? 'ORBIT SPEED' : 'SURFACE SPEED');
    this.set(this.fields.vs, formatSpeed(v.vertical, true));
    this.set(this.fields.hs, formatSpeed(v.horizontal));
    this.set(this.fields.ap, v.apoapsis === null ? '—' : formatDistance(v.apoapsis));
    this.set(this.fields.pe, v.periapsis === null ? '—' : formatDistance(v.periapsis));
  }

  setFuel(v: FuelValues): void {
    const infinite = !Number.isFinite(v.deltaV);
    this.set(this.fuel.pct, infinite ? '∞' : `${Math.round(v.share * 100)}%`);
    this.set(this.fuel.dv, infinite ? '∞' : `${Math.round(v.deltaV).toLocaleString('en-US')} m/s`);
    const w = Math.round((infinite ? 1 : v.share) * 1000);
    if (w !== this.lastFuel) {
      this.lastFuel = w;
      this.fuel.fill.style.width = `${w / 10}%`;
      const cls = infinite ? '' : v.share <= 0.0005 ? 'empty' : v.share < 0.15 ? 'low' : '';
      if (this.fuel.fill.className !== cls) this.fuel.fill.className = cls;
    }
  }

  setPower(v: PowerValues): void {
    const none = v.share === null;
    this.set(this.power.pct, v.infinite ? '∞' : none ? '—' : `${Math.round(v.share! * 100)}%`);
    const w = Math.round((v.infinite ? 1 : (v.share ?? 0)) * 1000);
    if (w !== this.lastPower) {
      this.lastPower = w;
      this.power.fill.style.width = `${w / 10}%`;
      const share = v.share ?? 0;
      const cls = v.infinite ? '' : share <= 0.0005 ? 'empty' : share < 0.2 ? 'low' : '';
      if (this.power.fill.className !== cls) this.power.fill.className = cls;
    }
    // A countdown when the batteries are draining, so running flat is never a surprise.
    const left = !v.infinite && v.left < 3600 && v.left > 0 ? `flat in ${formatDuration(v.left)}` : '';
    this.set(this.power.left, left);
  }

  setSas(v: SasValues): void {
    const el = this.sasButton;
    const hide = !v.shown;
    if (el.classList.contains('hidden') !== hide) el.classList.toggle('hidden', hide);
    this.set(el, v.works ? `SAS · ${v.mode}` : 'SAS · NO POWER');
    el.classList.toggle('on', v.works && v.mode !== 'OFF');
    el.classList.toggle('dead', !v.works);
  }

  /** The CHUTES button: shown while there are packed parachutes (`packed`) to open. */
  setChutes(packed: number): void {
    const el = this.chuteButton;
    const hide = packed <= 0;
    if (el.classList.contains('hidden') !== hide) el.classList.toggle('hidden', hide);
    this.set(el, packed > 1 ? `CHUTES · ${packed}` : 'CHUTE');
  }

  private readonly actButton = byId('b-act');
  private readonly phone = byId('phone');

  /** The context button (ENTER VAB, BOARD ..., GET OUT): hidden when there is nothing to do here. */
  setAction(label: string | null): void {
    const el = this.actButton;
    const hide = label === null;
    if (el.classList.contains('hidden') !== hide) el.classList.toggle('hidden', hide);
    if (label !== null) this.set(el, label);
  }

  private readonly nodePanel = byId('node-panel');
  private readonly nodeText = byId('node-text');
  private lastNodeHtml = '';

  /**
   * The maneuver node panel: the node's number, Δv left, burn time and countdown, or hidden (null).
   * `late` colours the countdown when the burn should already have started.
   */
  setNode(v: { index: number; count: number; deltaV: number; burn: number | null; startsIn: number } | null): void {
    const hide = v === null;
    if (this.nodePanel.classList.contains('hidden') !== hide) this.nodePanel.classList.toggle('hidden', hide);
    if (!v) return;
    const of = v.count > 1 ? ` ${v.index + 1}/${v.count}` : '';
    const burn = v.burn === null ? 'no engine lit' : `burn ${formatCountdown(Math.max(1, v.burn))}`;
    const when = v.startsIn > 0 ? `<span class="k">BURN IN</span> ${formatCountdown(v.startsIn)}` : `<span class="late">BURN NOW${v.startsIn < -1 ? ` · late ${formatCountdown(-v.startsIn)}` : ''}</span>`;
    const html = `<span class="k">NODE${of}</span> Δv ${v.deltaV.toFixed(1)} m/s · ${burn}<br>${when}`;
    if (html !== this.lastNodeHtml) {
      this.lastNodeHtml = html;
      this.nodeText.innerHTML = html;
    }
  }

  /** On foot: the walking controls replace the flight controls. */
  setWalking(on: boolean): void {
    if (this.phone.classList.contains('walking') !== on) this.phone.classList.toggle('walking', on);
  }

  /** The STAGE button: how many stages are left (hidden at 0), and how far the hold has got (0..1). */
  /** The STAGE button: stages left, what the next one does ("ENGINE · DECOUPLER"), and the hold so far (0..1). */
  setStage(left: number, progress: number, what = ''): void {
    const hide = left <= 0;
    if (this.stage.button.classList.contains('hidden') !== hide) this.stage.button.classList.toggle('hidden', hide);
    this.set(this.stage.label, `STAGE · ${left} LEFT`);
    this.set(this.stage.what, what);
    const w = Math.round(progress * 100);
    if (w !== this.lastStageFill) {
      this.lastStageFill = w;
      this.stage.fill.style.width = `${w}%`;
    }
  }

  setStatus(text: string, kind: '' | 'good' | 'warn' | 'bad'): void {
    this.set(this.status, text);
    const cls = kind ? kind : '';
    if (this.status.className !== cls) this.status.className = cls;
  }

  showMessage(text: string, kind: 'good' | 'bad', seconds: number): void {
    this.message.textContent = text;
    this.message.className = kind;
    this.messageTime = seconds;
  }

  /** Fade the message out (or hide it at once with `instant`). */
  clearMessage(instant = false): void {
    this.messageTime = 0;
    if (instant) this.setMessageAlpha(0);
  }

  private setMessageAlpha(alpha: number): void {
    if (alpha === this.messageAlpha) return;
    this.messageAlpha = alpha;
    this.message.style.opacity = alpha.toFixed(3);
  }

  setThrottle(value: number): void {
    const pct = Math.round(value * 100);
    if (pct === this.lastThrottle) return;
    this.lastThrottle = pct;
    this.fill.style.height = `${pct}%`;
    this.knob.style.bottom = `${pct}%`;
    this.throttleLabel.textContent = `${pct}%`;
    this.throttleEl.setAttribute('aria-valuenow', String(pct));
  }

  setTime(v: TimeBarValues): void {
    this.set(this.time.label, v.clock);
    this.set(this.time.warp, v.paused ? 'PAUSED' : `${v.rate.toLocaleString('en-US')}×`);
    const cls = v.paused ? 'paused' : v.physics && v.rate > 1 ? 'physics' : '';
    if (this.time.warp.className !== cls) this.time.warp.className = cls;
    // A play triangle while paused, two bars while running (U+FE0E keeps ▶ from turning into an emoji).
    this.set(this.time.pause, v.paused ? '\u25B6\uFE0E' : 'II');
    this.time.pause.classList.toggle('active', v.paused);
    if (this.time.skip.disabled === v.canSkip) this.time.skip.disabled = !v.canSkip;
    if (!v.canSkip) this.showSkipMenu(false);
  }

  /** Show or hide the row of skip presets under the time bar (toggles when `on` is left out). */
  showSkipMenu(on?: boolean): void {
    const show = on ?? this.time.menu.classList.contains('hidden');
    this.time.menu.classList.toggle('hidden', !show);
    this.time.skip.classList.toggle('active', show);
  }

  setMapActive(on: boolean): void {
    this.mapButton.classList.toggle('active', on);
  }

  /** The SWITCH TO button on the map for the vessel or astronaut picked there (null hides it). */
  setMapPick(name: string | null): void {
    if (name === this.mapPick) return;
    this.mapPick = name;
    const b = byId('b-map-switch');
    b.classList.toggle('hidden', name === null);
    b.textContent = name === null ? '' : `SWITCH TO ${name.toUpperCase()}`;
  }

  /** The frame-time readout (☰ › SETTINGS); null hides it. */
  setPerf(text: string | null): void {
    const el = byId('perf');
    el.classList.toggle('hidden', text === null);
    if (text !== null) el.textContent = text;
  }

  setStamp(text: string): void {
    byId('stamp').textContent = text;
  }

  hideLoading(): void {
    byId('loading').classList.add('done');
  }

  tick(dt: number): void {
    this.messageTime = Math.max(0, this.messageTime - dt);
    // The fade is done here instead of with a CSS transition: the page's first CSS transition
    // froze the game for about 50 ms, and the first message appears right at liftoff.
    const target = this.messageTime > 0 ? 1 : 0;
    const step = dt / MESSAGE_FADE;
    this.setMessageAlpha(Math.min(this.messageAlpha + step, Math.max(this.messageAlpha - step, target)));
  }
}

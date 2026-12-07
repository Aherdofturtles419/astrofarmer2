import { MAX_PIXEL_RATIO, PHONE_HEIGHT, PHONE_WIDTH } from '../config';

export interface ViewSize {
  /** Size of the game area in CSS pixels. */
  width: number;
  height: number;
  /** Canvas pixels per CSS pixel. */
  dpr: number;
}

/**
 * Decides how big the game is on screen.
 *
 * - **fill**: the game fills the whole window. Used on phones, in the phone-sized dev
 *   window (`?window=phone`) and with `?fill`.
 * - **frame**: in an ordinary desktop browser window, a 360×780 "phone" sits in the middle,
 *   shrunk to fit if the window is too small. The game always sees 360×780 either way.
 */
export class Viewport {
  readonly fill: boolean;
  private readonly phone: HTMLElement;
  private readonly onChange: (size: ViewSize) => void;
  private readonly probe: HTMLElement;
  private last = '';

  constructor(phone: HTMLElement, onChange: (size: ViewSize) => void) {
    this.phone = phone;
    this.onChange = onChange;
    const params = new URLSearchParams(location.search);
    const phoneWindow = params.get('window') === 'phone';
    const touchPhone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
    this.fill = phoneWindow || params.has('fill') || touchPhone;

    // An invisible element that tells us how much of the bottom edge is reserved (gesture bar).
    this.probe = document.createElement('div');
    this.probe.style.cssText =
      'position:fixed;left:0;bottom:0;width:0;height:0;visibility:hidden;padding-bottom:env(safe-area-inset-bottom,0px)';
    document.body.appendChild(this.probe);

    window.addEventListener('resize', () => this.update());
    if (phoneWindow) this.fixWindowSize();
  }

  /** Bottom safe-area inset in CSS pixels. */
  get safeBottom(): number {
    return parseFloat(getComputedStyle(this.probe).paddingBottom) || 0;
  }

  update(): void {
    const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    const style = this.phone.style;
    let width: number;
    let height: number;
    let scale = 1;
    if (this.fill) {
      width = window.innerWidth;
      height = window.innerHeight;
      style.transform = '';
      this.phone.classList.remove('framed');
    } else {
      width = PHONE_WIDTH;
      height = PHONE_HEIGHT;
      scale = Math.min(1, (window.innerWidth - 24) / width, (window.innerHeight - 24) / height);
      style.transform = scale < 1 ? `scale(${scale})` : '';
      this.phone.classList.add('framed');
    }
    style.width = `${width}px`;
    style.height = `${height}px`;
    const dpr = Math.max(0.5, ratio * scale);
    const key = `${width}x${height}@${dpr}`;
    if (key !== this.last) {
      this.last = key;
      this.onChange({ width, height, dpr });
    }
  }

  /**
   * The dev launcher opens a window of roughly the right size; window borders and the title
   * bar make the inside a bit smaller. Nudge the window until the inside is exactly 360×780.
   */
  private fixWindowSize(): void {
    const fix = (): void => {
      const dw = PHONE_WIDTH - window.innerWidth;
      const dh = PHONE_HEIGHT - window.innerHeight;
      if (dw !== 0 || dh !== 0) window.resizeBy(dw, dh);
    };
    fix();
    setTimeout(fix, 250);
    setTimeout(fix, 1000);
  }
}

import './style.css';
import { Game } from './game';
import { Designs } from './designs';
import { Slots } from './slots';

declare global {
  interface Window {
    /** Exposed for the screenshot script and for poking at the game from the browser console. */
    __game?: { game: Game; ready: boolean; debug: Game['debug']; slots: Slots; designs: Designs };
  }
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
}

async function start(): Promise<void> {
  const canvas = document.getElementById('game') as HTMLCanvasElement | null;
  const phone = document.getElementById('phone');
  if (!canvas || !phone) throw new Error('Page is missing #game or #phone');

  // Let the "Building planet…" screen appear before the heavy work of generating the world.
  await nextFrame();
  const game = new Game(canvas, phone);
  game.prepareFirstScreen();
  // Draw each warm-up scene in its own frame, behind the loading screen (see Game.warmUpScenes).
  for (const scene of game.warmUpScenes()) {
    scene();
    await nextFrame();
  }
  game.endWarmUp();
  // Into the slot played last, caught up to now (or a new game the first time).
  const slots = await Slots.start(game);
  // The design library, in the same device storage, shared by every slot.
  const designs = await Designs.start(game, slots.store);
  game.draw();
  game.hud.hideLoading();
  window.__game = { game, ready: true, debug: game.debug, slots, designs };

  let last = performance.now();
  const loop = (now: number): void => {
    requestAnimationFrame(loop);
    // Time away (a hidden tab) is caught up by the game itself (Game.frame), not by one long frame.
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    game.frame(dt);
  };
  requestAnimationFrame(loop);
}

start().catch((err: unknown) => {
  console.error(err);
  const loading = document.getElementById('loading');
  if (loading) loading.textContent = `Something went wrong: ${String(err)}`;
});

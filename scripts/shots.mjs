// `npm run shots`: open the game in a headless browser at the Galaxy S23's portrait size
// (360×780 CSS px at 3× density), take screenshots of a few situations and report any
// errors from the browser console. Screenshots go to the screenshots/ folder.

import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const OUT = 'screenshots';
mkdirSync(OUT, { recursive: true });

function findBrowser() {
  const env = process.env;
  const pf = env.ProgramFiles ?? 'C:\\Program Files';
  const pf86 = env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)';
  return [
    env.PHONE_BROWSER,
    join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  ].find((p) => p && existsSync(p));
}

const only = process.argv.slice(2);
const server = await createServer({ server: { port: 5199, strictPort: false }, logLevel: 'warn' });
await server.listen();
const base = server.resolvedUrls?.local[0] ?? 'http://localhost:5199/';

const browser = await chromium.launch({ executablePath: findBrowser(), headless: true });
const context = await browser.newContext({
  viewport: { width: 360, height: 780 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
});
const page = await context.newPage();
const errors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(msg.text());
  // A shot can report a check with console.info; it is printed here.
  else if (msg.type() === 'info') console.log(`  ${msg.text()}`);
});
page.on('pageerror', (err) => errors.push(String(err)));

const t0 = Date.now();
await page.goto(base);
await page.waitForFunction(() => window.__game?.ready === true, null, { timeout: 60000 });
console.log(`game ready after ${Date.now() - t0} ms`);
await page.evaluate(() => window.__game.debug.paintAllClouds());


// Each shot starts at a set universe time, so its light is the same every run: by default
// mid-morning at the launch site (see debug.at in src/game.ts for the times of day).
const shot = async (name, setup, time = 400) => {
  if (only.length && !only.includes(name)) return;
  await page.evaluate((t) => window.__game.debug.at(t), time);
  await page.evaluate(setup);
  await page.waitForTimeout(150);
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  const state = await page.evaluate(() => window.__game.debug.state());
  console.log(`${name}.png  ${JSON.stringify(state)}`);
};

await shot('pad', () => window.__game.debug.advance(2));
await shot('launch', () => {
  window.__game.debug.setThrottle(1);
  window.__game.debug.advance(5);
});
await shot('ascent', () => {
  const d = window.__game.debug;
  const g = window.__game.game;
  d.setThrottle(1);
  // Lean right a little after clearing the tower, like the start of a gravity turn.
  for (let i = 0; i < 60 * 30; i++) {
    const r = g.rocket;
    const up = Math.atan2(r.y, r.x);
    const pitch = Math.min(1, Math.max(0, (r.altitude - 300) / 1700)) * 1.2;
    const err = up - pitch - r.angle;
    g.controls.held.delete('left');
    g.controls.held.delete('right');
    if (err > 0.03) g.controls.held.add('left');
    if (err < -0.03) g.controls.held.add('right');
    g.update(1 / 60);
  }
  g.controls.held.clear();
  g.draw();
});
await shot('flameout', () => {
  // Straight up at full throttle until the tanks run dry (about 41 s), then a moment of coasting.
  const d = window.__game.debug;
  const g = window.__game.game;
  d.setThrottle(1);
  for (let i = 0; i < 60 * 45 && g.rocket.parts.reachableFuel > 0; i++) g.update(1 / 60);
  d.advance(1.5);
});
await shot('moon-rocket-pad', () => {
  window.__game.debug.rollOut('Moon rocket');
  window.__game.debug.advance(2);
});
// The two-stage Moon rocket: climb with a gentle lean until the first stage runs dry, then stage.
const climbAndStage = () => {
  const d = window.__game.debug;
  const g = window.__game.game;
  d.rollOut('Moon rocket');
  d.setThrottle(1);
  for (let i = 0; i < 60 * 90 && g.rocket.parts.reachableFuel > 0; i++) {
    const r = g.rocket;
    const up = Math.atan2(r.y, r.x);
    const err = up - Math.min(1, Math.max(0, (r.altitude - 300) / 1700)) * 1.1 - r.angle;
    g.controls.held.delete('left');
    g.controls.held.delete('right');
    if (err > 0.03) g.controls.held.add('left');
    if (err < -0.03) g.controls.held.add('right');
    g.update(1 / 60);
  }
  g.controls.held.clear();
  d.stage();
};
await page.evaluate((src) => (window.__shots = { climbAndStage: src }), climbAndStage.toString());
await shot('staged', () => {
  const d = window.__game.debug;
  (0, eval)(`(${window.__shots.climbAndStage})`)();
  d.zoom(40);
  d.advance(2);
});
await shot('dropped-stage', () => {
  const d = window.__game.debug;
  (0, eval)(`(${window.__shots.climbAndStage})`)();
  d.advance(3);
  // Fly the dropped first stage (second in the list) and watch it fall.
  d.switchTo(1);
  d.zoom(40);
  d.advance(4);
});
await shot('vessels', () => {
  const d = window.__game.debug;
  (0, eval)(`(${window.__shots.climbAndStage})`)();
  d.advance(1);
  d.vessels(true);
  d.advance(0.5);
});

await shot('orbit', () => {
  window.__game.debug.orbit();
  window.__game.debug.advance(1.5);
});
await shot('map', () => {
  window.__game.debug.orbit();
  window.__game.debug.map(true);
  window.__game.debug.advance(2);
});
await shot('warp', () => {
  // Coasting in orbit at the top on-rails warp (1,000×), with the skip presets open.
  const g = window.__game.game;
  window.__game.debug.orbit();
  window.__game.debug.advance(0.5);
  for (let i = 0; i < 10; i++) g.clock.warpUp(g.rocket.canJump);
  g.hud.showSkipMenu(true);
  window.__game.debug.advance(1);
});
await shot('rain', () => {
  window.__game.debug.rainAll();
  window.__game.debug.zoom(0.7);
  window.__game.debug.advance(2);
});
await shot('crash', () => {
  const d = window.__game.debug;
  d.crash();
  for (let i = 0; i < 400 && !d.state().crashed; i++) window.__game.game.update(1 / 60);
  d.advance(0.35);
});
await shot('transfer', () => {
  // Just after the burn for the Moon, then 25 minutes along, nearly there.
  window.__game.debug.moonTransfer();
  window.__game.debug.advance(1);
  const g = window.__game.game;
  g.skip(1500);
  window.__game.debug.advance(1);
});
await shot('map-transfer', () => {
  // The map just after the burn for the Moon: three patches, the encounter and its ghost.
  window.__game.debug.moonTransfer();
  window.__game.debug.map(true);
  window.__game.debug.advance(2);
});
await shot('map-moon', () => {
  // The same trip with the map centred on the Moon (as a tap on it does).
  window.__game.debug.moonTransfer();
  window.__game.debug.map(true);
  window.__game.debug.focus('moon');
  window.__game.debug.advance(2);
});
await shot('map-system', () => {
  // Pinched all the way out: the Sun, Earth's orbit and the Moon's.
  window.__game.debug.orbit();
  window.__game.debug.map(true);
  window.__game.debug.focus('sun');
  window.__game.debug.advance(2);
});
await shot('moon', () => {
  window.__game.debug.landOnMoon();
  window.__game.debug.advance(1);
});
await shot('moon-edge', () => {
  // Where the near-side mare meets the highlands: dark flat plain, light cratered hills.
  const g = window.__game.game;
  const sea = g.home.moonTerrain.maria[0];
  window.__game.debug.landOnMoon(sea.s + sea.width / 2 + 200);
  window.__game.debug.zoom(0.25);
  window.__game.debug.advance(1.5);
});
await shot('moon-orbit', () => {
  window.__game.debug.orbit(undefined, 'moon');
  window.__game.debug.advance(1);
});
await shot('zoomed', () => {
  window.__game.debug.zoom(4);
  window.__game.debug.advance(1.5);
});

// Light and sky colours (milestone 1 steps 7 and 8): times of day and eclipses at the launch site.
await shot('sunrise', () => window.__game.debug.advance(1), 5);
await shot('sunset', () => window.__game.debug.advance(1), 1930);
await shot('dusk', () => window.__game.debug.advance(1), 2060);
await shot('night', () => window.__game.debug.advance(1), 2980);
await shot('moonlit', () => window.__game.debug.advance(1), 19270);
await shot('night-launch', () => {
  window.__game.debug.setThrottle(1);
  window.__game.debug.advance(6);
}, 2980);
// A small probe in orbit on the night side, nearly flat: it runs out of power and can't be controlled.
await shot('probe-night', () => {
  const d = window.__game.debug;
  d.rollOut('Probe');
  d.orbit();
  d.setCharge(0.6);
  d.zoom(60);
  d.advance(9);
}, 2980);
// The same probe in daylight, holding prograde with its panels charging it.
await shot('probe-day', () => {
  const d = window.__game.debug;
  d.rollOut('Probe');
  d.orbit();
  d.sas('prograde');
  d.zoom(60);
  d.advance(4);
}, 900);
// Step 12: a hard Moon landing snaps a leg, and a capsule comes down under parachutes into a lake.
await shot('leg-snap', () => {
  const d = window.__game.debug;
  d.drop('Lander', 'moon', 2, 15);
  d.zoom(40);
  d.advance(1.5);
}, 900);
await shot('chutes', () => {
  const d = window.__game.debug;
  d.drop('Moon rocket', 'earth', 1500, 100);
  d.stage();
  d.stage();
  d.zoom(40);
  d.advance(10);
}, 900);
await shot('splashdown', () => {
  const d = window.__game.debug;
  const g = window.__game.game;
  d.drop('Moon rocket', 'earth', 1500, 100);
  d.stage();
  d.stage();
  d.zoom(40);
  for (let i = 0; i < 60 * 300 && !g.rocket.landed; i++) g.update(1 / 60);
  d.advance(1);
}, 900);
await shot('eclipse', () => window.__game.debug.advance(1), 82610);
await shot('blood-moon', () => window.__game.debug.advance(1), 88630);
await shot('terminator', () => {
  // In orbit over the launch site at sunset: day on one side of Earth, night on the other.
  window.__game.debug.orbit();
  window.__game.debug.zoom(0.12);
  window.__game.debug.advance(1);
}, 1960);
await shot('map-night', () => {
  window.__game.debug.orbit();
  window.__game.debug.map(true);
  window.__game.debug.advance(2);
}, 1960);

// Step 14: a day away. The Moon rocket's upper stage is climbing with its engine on and the
// dropped first stage falling when the game "closes"; on return the stage is gone and the upper
// stage's flight has ended (in orbit, or back on the ground).
await shot('away-day', () => {
  const d = window.__game.debug;
  (0, eval)(`(${window.__shots.climbAndStage})`)();
  d.advance(1);
  d.away(86400);
  d.vessels(true);
  d.advance(0.5);
  console.log(`after a day away: ${JSON.stringify(d.rows())}`);
});

// Step 16: the astronaut. On foot by the VAB, at the pad, out of the lander on the Moon, mid-jump.
await shot('astronaut', () => {
  const d = window.__game.debug;
  d.walk();
  d.walkFor(1.2, 1);
});
await shot('astronaut-pad', () => {
  const d = window.__game.debug;
  d.walk(-40 - 6);
  d.walkFor(0.4, 1);
  console.log(`at the pad, the context button says ${d.action()}`);
});
await shot('moon-walk', () => {
  const d = window.__game.debug;
  d.drop('Lander', 'moon', 0.5, 0);
  d.advance(2);
  console.log(`landed on the Moon, the context button says ${d.action(true)}`);
  d.walkFor(1.5, 1);
  d.walkFor(0.9, 1, false, true);
});
// Step 18: a new game's opening shot of the launch site, before it eases in to the astronaut.
await shot('intro', () => {
  const d = window.__game.debug;
  d.walk();
  d.intro(0);
  d.advance(0.5);
});
await shot('astronaut-far', () => {
  const d = window.__game.debug;
  d.walk();
  d.zoom(0.1);
  d.advance(1);
});

// Step 17: maneuver nodes. A node on a low orbit slid round until its plan meets the Moon (the
// step's try-it), seen on the map with its handles; then a burn done with SAS NODE.
await shot('node-map', () => {
  const d = window.__game.debug;
  const g = window.__game.game;
  d.orbit();
  d.map(true);
  const { earth, moon } = g.home;
  const r = g.rocket;
  const r1 = Math.hypot(r.x, r.y);
  const a = (r1 + moon.def.orbit.semiMajorAxis) / 2;
  const dv = Math.sqrt(earth.mu * (2 / r1 - 1 / a)) - Math.sqrt(earth.mu / r1);
  const period = 2 * Math.PI * Math.sqrt(r1 ** 3 / earth.mu);
  for (let t = 30; t < period; t += period / 90) {
    r.nodes.length = 0;
    d.node(t, dv);
    g.update(1 / 60);
    if (d.nodes().encounter) break;
  }
  d.advance(1);
  console.info(`moon transfer node: ${JSON.stringify(d.nodes())}`);
});
await shot('node-burn', () => {
  const d = window.__game.debug;
  const g = window.__game.game;
  d.orbit();
  d.node(60, 40);
  d.advance(0.2);
  const plan = d.nodes().planApoapsis;
  d.sas('node');
  d.pointAtNode();
  // Coast to the start of the burn, then full throttle with SAS on the node until it is done.
  while (g.rocket.nodes.length && g.rocket.nodes[0].time - g.time > 5) g.update(1 / 60);
  d.setThrottle(1);
  for (let i = 0; i < 60 * 40 && g.rocket.nodes.length; i++) g.update(1 / 60);
  d.setThrottle(0);
  d.advance(0.5);
  const got = d.nodes().apoapsis;
  console.info(`node burn: planned Ap ${Math.round(plan)} m, flown Ap ${Math.round(got)} m, nodes left ${g.rocket.nodes.length}`);
});
await shot('node-burning', () => {
  const d = window.__game.debug;
  const g = window.__game.game;
  d.orbit();
  d.node(40, 60);
  d.advance(0.2);
  d.sas('node');
  d.pointAtNode();
  while (g.rocket.nodes[0].time - g.time > 4) g.update(1 / 60);
  d.setThrottle(1);
  d.advance(2);
});

// Real input, with the game running in real time: keyboard first, then touch.
const problems = [];
const state = () => page.evaluate(() => window.__game.debug.state());
const extra = () =>
  page.evaluate(() => {
    const g = window.__game.game;
    return { throttle: g.controls.throttle, angle: g.rocket.angle, map: document.getElementById('b-map').classList.contains('active') };
  });
if (!only.length || only.includes('controls')) {
  await page.evaluate(() => {
    // Aboard the rocket on the pad (the shots before may have left the astronaut walking).
    window.__game.debug.at(400);
    window.__game.debug.vessels(false);
  });
  const start = await extra();
  const onPad = (await state()).altitude;
  await page.keyboard.press('KeyZ');
  await page.waitForTimeout(2500);
  const climbing = await state();
  // Thrust is about 1.4 times the weight, so the rocket climbs at about 3 m/s²: some 9 m in the first 2.5 s.
  if (climbing.altitude < onPad + 4) problems.push(`Z (full throttle) did not lift off: altitude ${onPad.toFixed(1)} -> ${climbing.altitude.toFixed(1)}`);
  await page.keyboard.down('KeyD');
  // Long enough to turn well past the threshold even when the headless browser draws slowly.
  await page.waitForTimeout(1000);
  await page.keyboard.up('KeyD');
  const turned = await extra();
  if (!(turned.angle < start.angle - 0.2)) problems.push(`D did not turn right: angle ${start.angle} -> ${turned.angle}`);
  await page.keyboard.press('KeyX');
  if ((await extra()).throttle !== 0) problems.push('X did not cut the throttle');
  const box = await page.locator('#throttle').boundingBox();
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height * 0.5);
  const tapped = await extra();
  if (Math.abs(tapped.throttle - 0.5) > 0.06) problems.push(`tapping the middle of the throttle bar gave ${tapped.throttle}`);
  await page.locator('#b-map').tap();
  await page.waitForTimeout(800);
  if (!(await extra()).map) problems.push('MAP button did not switch to the map');
  await page.screenshot({ path: join(OUT, 'controls-map.png') });
  await page.locator('#b-reset').tap();
  await page.waitForTimeout(300);
  const after = await state();
  if (!after.landed || after.status !== 'READY') problems.push(`RESET did not put the rocket back: ${JSON.stringify(after)}`);

  // STAGE: a quick tap does nothing; holding it half a second fires the stage. (The Moon rocket's
  // first stage hangs below a decoupler, so staging on the pad drops it as a second vessel.)
  await page.evaluate(() => window.__game.debug.rollOut('Moon rocket'));
  await page.locator('#b-stage').tap();
  await page.waitForTimeout(700);
  if ((await state()).vessels !== 1) problems.push('a quick tap on STAGE fired the stage');
  const sb = await page.locator('#b-stage').boundingBox();
  await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(800);
  await page.mouse.up();
  if ((await state()).vessels !== 2) problems.push(`holding STAGE did not split the vessel: ${(await state()).vessels} vessel(s)`);
  await page.keyboard.press('KeyV');
  await page.waitForTimeout(700);
  if ((await page.locator('#vessels .vessel').count()) !== 2) problems.push('V did not open the vessel list with both vessels');
  await page.locator('#vessels button', { hasText: 'DELETE ALL DEBRIS' }).tap();
  await page.waitForTimeout(700);
  if ((await state()).vessels !== 1) problems.push('DELETE ALL DEBRIS left the dropped stage');
  await page.locator('#vessels button', { hasText: 'CLOSE' }).tap();
  await page.locator('#b-reset').tap();
  await page.waitForTimeout(300);

  // T cycles SAS: hold → prograde; the SAS button cycles on.
  await page.keyboard.press('KeyT');
  if ((await state()).sas !== 'prograde') problems.push(`T did not switch SAS to prograde: ${(await state()).sas}`);
  await page.locator('#b-sas').tap();
  if ((await state()).sas !== 'retrograde') problems.push(`the SAS button did not switch to retrograde: ${(await state()).sas}`);

  // The time bar: pause, warp and skip, by touch and by keyboard.
  await page.locator('#b-pause').tap();
  const t0 = (await state()).time;
  await page.waitForTimeout(400);
  if ((await state()).time !== t0) problems.push('PAUSE did not stop universe time');
  await page.keyboard.press('KeyP');
  await page.waitForTimeout(300);
  if (!((await state()).time > t0)) problems.push('P did not unpause');
  await page.locator('#b-faster').tap();
  await page.keyboard.press('Period');
  if ((await state()).warp !== 10) problems.push(`two steps of warp on the pad gave ${(await state()).warp}×, not 10×`);
  await page.keyboard.press('Comma');
  if ((await state()).warp !== 5) problems.push('comma did not slow the warp');
  await page.keyboard.press('Slash');
  if ((await state()).warp !== 1) problems.push('slash did not stop the warp');
  const beforeSkip = (await state()).time;
  await page.locator('#b-skip').tap();
  await page.locator('#skip-menu button', { hasText: '+1 h' }).tap();
  const skipped = (await state()).time - beforeSkip;
  if (skipped < 3600 || skipped > 3602) problems.push(`skipping 1 h moved universe time by ${skipped} s`);
  console.log(problems.length ? `controls: ${problems.length} problem(s)` : 'controls: keyboard, touch and buttons all work');
  for (const p of problems) console.log(`  ${p}`);
}

// Step 13: saving. Save a staged Moon rocket, reload the page and find the same vessels; then the
// save-picker: a second slot, and back to the first, caught up.
if (!only.length || only.includes('saves')) {
  const already = problems.length;
  const rows = () => page.evaluate(() => window.__game.debug.rows().map((r) => r.split(' · ')[0]));
  await page.evaluate(async () => {
    const d = window.__game.debug;
    d.at(400);
    (0, eval)(`(${window.__shots.climbAndStage})`)();
    d.advance(2);
    await window.__game.slots.save();
  });
  const before = await rows();
  await page.reload();
  await page.waitForFunction(() => window.__game?.ready === true, null, { timeout: 60000 });
  const after = await rows();
  console.log(`saved ${JSON.stringify(before)}, reloaded ${JSON.stringify(after)}`);
  if (JSON.stringify(before) !== JSON.stringify(after)) problems.push(`reloading the page changed the vessels: ${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
  // Esc opens the ☰ menu; SAVE SLOTS opens the save-picker.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  if (!(await page.locator('#menu').isVisible())) problems.push('Esc did not open the menu');
  await page.locator('#menu button', { hasText: 'SAVE SLOTS' }).tap();
  await page.waitForTimeout(500);
  if ((await page.locator('#saves .slot').count()) !== 1) problems.push('SAVE SLOTS did not open the save-picker with one slot');
  await page.locator('#saves button', { hasText: 'NEW GAME' }).tap();
  await page.waitForTimeout(500);
  const fresh = await state();
  if (fresh.vessels !== 1 || fresh.time > 5 || !fresh.landed) problems.push(`NEW GAME did not start at the epoch on the pad: ${JSON.stringify(fresh)}`);
  await page.locator('#b-menu').tap();
  await page.locator('#menu button', { hasText: 'SAVE SLOTS' }).tap();
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(OUT, 'saves.png') });
  if ((await page.locator('#saves .slot').count()) !== 2) problems.push('the save-picker does not list two slots');
  await page.locator('#saves .slot', { hasText: 'Game 1' }).locator('button', { hasText: 'PLAY' }).tap();
  await page.waitForTimeout(500);
  const back = await rows();
  if (JSON.stringify(back) !== JSON.stringify(before)) problems.push(`back in Game 1, the vessels are ${JSON.stringify(back)}`);
  const found = problems.length - already;
  console.log(found ? `saves: ${found} problem(s)` : 'saves: reload, new game and switching slots all work');
  for (const p of problems.slice(already)) console.log(`  ${p}`);
}

// The rocket editor (step 15): build from an empty design by dragging tray cards, remove a part
// by long-pressing it and dropping it on the tray, the staging panel, the library, and Launch.
if (!only.length || only.includes('editor')) {
  const already = problems.length;
  await page.evaluate(async () => {
    window.__game.debug.at(400);
    await window.__game.designs.debugOpen();
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(OUT, 'editor-empty.png') });
  const count = () => page.evaluate(() => window.__game.designs.editor?.parts.length ?? -1);
  /** Drag the tray card for a part (under tab `tab`) to the screen point (x, y), lifted as the editor lifts it. */
  const dragCard = async (tab, name, x, y) => {
    await page.locator('.ed-tabs button', { hasText: tab }).click();
    await page.waitForTimeout(100);
    const card = page.locator('.ed-card', { hasText: name }).first();
    await card.scrollIntoViewIfNeeded();
    const box = await card.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(box.x + (x - box.x) * (i / 8), box.y + (y + 46 - box.y) * (i / 8));
    await page.waitForTimeout(80);
    await page.mouse.up();
    await page.waitForTimeout(80);
  };
  /** Screen point of the design's lowest point (just under it), or of a stack part's middle. */
  const bottom = (extra = 0) =>
    page.evaluate((extra) => {
      const ed = window.__game.designs.editor;
      const placed = [...ed.placedById().values()];
      const b = Math.min(...placed.map((p) => p.b0));
      return window.__game.designs.debugScreen.screenOf(0, b - extra);
    }, extra);
  const r0 = await page.evaluate(() => document.querySelector('.ed-canvas').getBoundingClientRect().toJSON());
  await dragCard('Control', 'Crew capsule', r0.x + r0.width / 2, r0.y + r0.height / 2);
  if ((await count()) !== 1) problems.push('dragging the capsule card onto the empty editor did not place it');
  const stackUnder = async (tab, name, len) => {
    const [x, y] = await bottom(len / 2);
    await dragCard(tab, name, x, y);
  };
  await stackUnder('Tanks', 'medium, long', 6);
  await stackUnder('Engines', 'medium', 2.5);
  if ((await count()) !== 3) problems.push(`stacking a tank and an engine under the capsule gave ${await count()} parts`);
  // Fins on the tank's right side: mirror symmetry adds the left pair.
  const [fx, fy] = await page.evaluate(() => {
    const ed = window.__game.designs.editor;
    const tank = [...ed.placedById().values()].find((p) => p.def.kind === 'tank');
    return window.__game.designs.debugScreen.screenOf(tank.a1 + 0.8, tank.b0 + 1.2);
  });
  await dragCard('Side', 'Fins', fx, fy);
  if ((await count()) !== 5) problems.push(`fins with mirror symmetry gave ${await count()} parts (expected 5)`);
  await page.screenshot({ path: join(OUT, 'editor-built.png') });
  // Long-press the engine and drop it on the tray: removed.
  const [ex, ey] = await bottom(-1.2);
  await page.mouse.move(ex, ey);
  await page.mouse.down();
  await page.waitForTimeout(600);
  const tray = await page.locator('.ed-cards').boundingBox();
  for (let i = 1; i <= 6; i++) await page.mouse.move(ex, ey + (tray.y + 30 - ey) * (i / 6));
  await page.mouse.up();
  await page.waitForTimeout(100);
  if ((await count()) !== 4) problems.push(`long-pressing the engine and dropping it on the tray left ${await count()} parts`);
  await page.locator('.ed-top button[aria-label="Undo"]').click();
  if ((await count()) !== 5) problems.push('undo did not bring the engine back');
  // The Moon rocket in the editor, with the staging panel and the centre-of-mass overlay.
  await page.evaluate(async () => {
    await window.__game.designs.debugOpen('Moon rocket');
    window.__game.designs.debugScreen.debugPanels(true, true);
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(OUT, 'editor.png') });
  const stages = await page.locator('.ed-stage').count();
  if (stages !== 3) problems.push(`the Moon rocket's staging panel shows ${stages} stages (expected 3)`);
  // Launch: the pad has a prototype on it, so the editor asks first.
  await page.locator('.ed-launch').click();
  await page.waitForTimeout(200);
  if (!(await page.locator('.ed-ask').isVisible())) problems.push('LAUNCH with the pad taken did not ask first');
  await page.screenshot({ path: join(OUT, 'editor-pad-taken.png') });
  await page.locator('.ed-ask button', { hasText: 'RECOVER IT' }).click();
  await page.waitForTimeout(400);
  const launched = await state();
  if (!launched.name.startsWith('Moon rocket') || !launched.landed || launched.vessels !== 1) problems.push(`after LAUNCH: ${JSON.stringify(launched)}`);
  await page.screenshot({ path: join(OUT, 'launched-design.png') });
  // The library.
  await page.locator('#b-build').click();
  await page.waitForTimeout(300);
  await page.locator('.ed-back').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(OUT, 'design-library.png') });
  const designs = await page.locator('#designs .design').count();
  if (designs < 4) problems.push(`the design library lists ${designs} designs`);
  await page.locator('#designs button', { hasText: 'CLOSE' }).click();
  await page.evaluate(() => window.__game.designs.close());
  const found = problems.length - already;
  console.log(found ? `editor: ${found} problem(s)` : 'editor: drag to build, mirror, remove, undo, staging, launch and the library all work');
  for (const p of problems.slice(already)) console.log(`  ${p}`);
}

// Step 16: walking with the real buttons, entering the VAB, boarding, getting out, and a new
// astronaut after a crash.
if (!only.length || only.includes('walking')) {
  const already = problems.length;
  const astro = () => page.evaluate(() => window.__game.debug.astronaut());
  await page.evaluate(() => {
    window.__game.debug.at(400);
    window.__game.debug.walk();
  });
  const start = await astro();
  await page.locator('#b-walk-right').waitFor({ state: 'visible', timeout: 3000 });
  const right = await page.locator('#b-walk-right').boundingBox();
  await page.mouse.move(right.x + right.width / 2, right.y + right.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(900);
  await page.mouse.up();
  const walked = await astro();
  if (!(walked.s > start.s + 0.5)) problems.push(`holding ▶ did not walk right: ${start.s} -> ${walked.s}`);
  await page.locator('#b-jump').tap();
  await page.waitForTimeout(80);
  if ((await astro()).grounded) problems.push('JUMP did not leave the ground');
  await page.waitForTimeout(900);
  if ((await page.locator('#b-act').textContent()) !== 'ENTER VAB') problems.push(`in front of the VAB the context button says ${await page.locator('#b-act').textContent()}`);
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(400);
  if (!(await page.evaluate(() => window.__game.designs.isOpen))) problems.push('E in front of the VAB did not open the editor');
  await page.evaluate(() => window.__game.designs.close());
  // To the pad and aboard; then out again.
  await page.evaluate(() => window.__game.debug.walk(-40 - 5));
  await page.waitForTimeout(200);
  await page.locator('#b-act').tap();
  await page.waitForTimeout(200);
  const aboard = await astro();
  if (aboard.inside !== 'Prototype' || aboard.walking) problems.push(`BOARD did not put the astronaut in the rocket: ${JSON.stringify(aboard)}`);
  if (!(await page.locator('#throttle').isVisible())) problems.push('the throttle is not back after boarding');
  await page.locator('#b-act', { hasText: 'GET OUT' }).tap();
  await page.waitForTimeout(200);
  const out = await astro();
  if (out.inside !== null || !out.walking) problems.push(`GET OUT did not put the astronaut on the ground: ${JSON.stringify(out)}`);
  // A crash with the astronaut aboard: a new astronaut appears at the VAB, on foot.
  await page.evaluate(() => {
    const d = window.__game.debug;
    d.crash();
    d.advance(9);
  });
  const next = await astro();
  if (next.serial !== out.serial + 1 || !next.walking) problems.push(`no new astronaut after the crash: ${JSON.stringify(next)}`);
  await page.screenshot({ path: join(OUT, 'new-astronaut.png') });
  const found = problems.length - already;
  console.log(found ? `walking: ${found} problem(s)` : 'walking: buttons, jump, VAB, board, get out and a new astronaut all work');
  for (const p of problems.slice(already)) console.log(`  ${p}`);
}

// Step 17: placing a node by tapping the path on the map, pulling its prograde handle, deleting it.
if (!only.length || only.includes('nodes')) {
  const already = problems.length;
  const nodes = () => page.evaluate(() => window.__game.debug.nodes());
  await page.evaluate(() => {
    window.__game.debug.orbit();
    window.__game.debug.map(true);
  });
  await page.waitForTimeout(1500);
  // A point a third of the way round the path, on screen.
  const at = await page.evaluate(() => {
    const g = window.__game.game;
    const p = g.viewPaths[0];
    const i = Math.floor(p.times.length / 3);
    return g.renderer.cam.toScreen(p.points[2 * i], p.points[2 * i + 1]);
  });
  await page.touchscreen.tap(at[0], at[1]);
  await page.waitForTimeout(300);
  if ((await nodes()).nodes.length !== 1) problems.push(`tapping the path did not place a node: ${JSON.stringify(await nodes())}`);
  const handle = await page.evaluate(() => {
    const g = window.__game.game;
    const m = g.nodeMarks[0];
    const [x0, y0] = g.renderer.cam.toScreen(m.x, m.y);
    const len = Math.hypot(m.px, m.py);
    // The prograde handle sits 46 px out along the path's direction on screen.
    const [x1, y1] = g.renderer.cam.toScreen(m.x + m.px / g.renderer.cam.zoom, m.y + m.py / g.renderer.cam.zoom);
    const k = Math.hypot(x1 - x0, y1 - y0) || 1;
    return { x: x0 + ((x1 - x0) / k) * 46, y: y0 + ((y1 - y0) / k) * 46, dx: (x1 - x0) / k, dy: (y1 - y0) / k, len };
  });
  await page.mouse.move(handle.x, handle.y);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.dx * 60, handle.y + handle.dy * 60, { steps: 5 });
  await page.waitForTimeout(1000);
  await page.screenshot({ path: join(OUT, 'node-handles.png') });
  await page.mouse.up();
  const pulled = (await nodes()).nodes[0];
  if (!pulled || !(pulled.prograde > 3)) problems.push(`pulling the prograde handle did not add Δv: ${JSON.stringify(pulled)}`);
  await page.locator('#b-node-delete').tap();
  await page.waitForTimeout(200);
  if ((await nodes()).nodes.length !== 0) problems.push('DELETE did not remove the node');
  const found = problems.length - already;
  console.log(found ? `nodes: ${found} problem(s)` : 'nodes: tap the path, pull a handle and delete all work');
  for (const p of problems.slice(already)) console.log(`  ${p}`);
}

// Step 18: the ☰ menu and its settings, the map's vessel icons and SWITCH TO, dragging the map,
// and a pinch taking the zoom over from the automatic zoom until the next vessel.
if (!only.length || only.includes('screens')) {
  const already = problems.length;
  // (The saves check reloads the page, which forgets the helper.)
  await page.evaluate((src) => (window.__shots = { climbAndStage: src }), climbAndStage.toString());
  await page.evaluate(() => window.__game.debug.at(400));
  await page.locator('#b-menu').tap();
  await page.waitForTimeout(200);
  if (!(await page.locator('#menu').isVisible())) problems.push('☰ did not open the menu');
  const setting = (name) => page.locator('#menu .setting', { hasText: name }).locator('button');
  if ((await setting('Auto-delete debris').textContent()) !== 'OFF') problems.push('auto-delete debris is not off to start with');
  await setting('Auto-delete debris').tap();
  await setting('Infinite fuel and power').tap();
  await setting('Show frame time').tap();
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(OUT, 'menu.png') });
  if ((await setting('Auto-delete debris').textContent()) !== 'ON') problems.push('the auto-delete debris switch did not turn on');
  if (!(await page.evaluate(() => window.__game.game.rocket.infiniteFuel))) problems.push('infinite fuel and power did not reach the rocket');
  if (!(await page.locator('#perf').isVisible())) problems.push('show frame time did not show the frame time');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  if (await page.locator('#menu').isVisible()) problems.push('Esc did not close the menu');
  // With auto-delete on, a dropped stage is gone once it is out of the physics bubble.
  const debrisLeft = await page.evaluate(() => {
    const d = window.__game.debug;
    (0, eval)(`(${window.__shots.climbAndStage})`)();
    const g = window.__game.game;
    const n0 = g.fleet.vessels.length;
    // About half a minute after staging it is 2.5 km away.
    let t = 0;
    while (t < 60 && g.fleet.vessels.length > 1) {
      d.advance(2);
      t += 2;
    }
    return { n0, n1: g.fleet.vessels.length, seconds: t };
  });
  if (!(debrisLeft.n0 >= 2 && debrisLeft.n1 === 1)) problems.push(`auto-delete debris left the dropped stage: ${JSON.stringify(debrisLeft)}`);
  // Put everything back as it was.
  await page.locator('#b-menu').tap();
  await setting('Auto-delete debris').tap();
  await setting('Infinite fuel and power').tap();
  await setting('Show frame time').tap();
  await page.locator('#menu button', { hasText: 'CLOSE' }).tap();

  // The map: the astronaut standing by the VAB while the player flies the rocket shows as an icon;
  // tap it, then SWITCH TO walks them.
  await page.evaluate(() => {
    const d = window.__game.debug;
    d.at(400);
    d.walk();
    d.switchTo(1);
    d.map(true);
    d.advance(1.5);
  });
  const marks = await page.evaluate(() => window.__game.debug.marks());
  const me = marks.find((m) => m.name === marks[0]?.name);
  if (!me) problems.push(`the map shows no icons: ${JSON.stringify(marks)}`);
  else {
    await page.touchscreen.tap(me.x, me.y);
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(OUT, 'map-pick.png') });
    if (!(await page.locator('#b-map-switch').isVisible())) problems.push('tapping the astronaut on the map did not show SWITCH TO');
    else {
      await page.locator('#b-map-switch').tap();
      await page.waitForTimeout(200);
      if (!(await page.evaluate(() => window.__game.game.walking))) problems.push('SWITCH TO on the map did not walk the astronaut');
    }
  }
  // Drag the map with one finger: its centre moves.
  await page.evaluate(() => {
    window.__game.debug.orbit();
    window.__game.debug.map(true);
    window.__game.debug.advance(1.5);
  });
  const c0 = await page.evaluate(() => [window.__game.game.renderer.cam.x, window.__game.game.renderer.cam.y]);
  await page.mouse.move(180, 400);
  await page.mouse.down();
  await page.mouse.move(260, 460, { steps: 6 });
  await page.mouse.up();
  await page.evaluate(() => window.__game.debug.advance(0.5));
  const c1 = await page.evaluate(() => [window.__game.game.renderer.cam.x, window.__game.game.renderer.cam.y]);
  if (Math.hypot(c1[0] - c0[0], c1[1] - c0[1]) < 1) problems.push('dragging the map did not move it');
  // A pinch in flight takes the zoom over; switching vessel gives it back.
  const zoom = await page.evaluate(() => {
    const d = window.__game.debug;
    d.map(false);
    d.setThrottle(1);
    d.advance(1);
    const before = d.camera();
    d.pinch(2);
    d.advance(2);
    const pinned = d.camera();
    d.at(400);
    return { before, pinned, after: d.camera() };
  });
  if (zoom.before.pinned || !zoom.pinned.pinned || zoom.after.pinned) problems.push(`the pinch did not take over the zoom until the next vessel: ${JSON.stringify(zoom)}`);
  const found = problems.length - already;
  console.log(found ? `screens: ${found} problem(s)` : 'screens: menu, settings, auto-delete, map icons, SWITCH TO, map drag and pinch all work');
  for (const p of problems.slice(already)) console.log(`  ${p}`);
}

// Rough speed check: time 120 frames of update + draw.
const ms = await page.evaluate(() => {
  const g = window.__game.game;
  g.reset();
  g.update(1 / 60);
  const start = performance.now();
  for (let i = 0; i < 120; i++) g.frame(1 / 60);
  return (performance.now() - start) / 120;
});
console.log(`average frame time (headless, software drawing): ${ms.toFixed(1)} ms`);

await browser.close();
await server.close();
if (errors.length) {
  console.log(`\n${errors.length} console error(s):`);
  for (const e of errors) console.log(`  ${e}`);
}
if (errors.length || problems.length) process.exit(1);
console.log('no console errors');

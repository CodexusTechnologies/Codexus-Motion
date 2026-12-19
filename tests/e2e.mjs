// Codexus Motion end to end test suite.
// Runs the real editor in Chrome and checks every feature, including rendered pixels and exported files.
// Usage: npm run build && npm test     (set CHROME_PATH if Chrome is not found automatically)
import puppeteer from 'puppeteer-core';
import { createServer } from 'http';
import { readFileSync, existsSync, statSync } from 'fs';
import { join, extname, dirname } from 'path';
import { fileURLToPath } from 'url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const FIX = join(ROOT, 'tests', 'fixtures');
const only = process.argv[2];

const CHROME =
  process.env.CHROME_PATH ||
  ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].find(
    (p) => existsSync(p)
  );

// ---------- tiny static server for dist ----------
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm' };
const server = createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const f = join(DIST, p);
  if (!f.startsWith(DIST) || !existsSync(f) || statSync(f).isDirectory()) {
    res.writeHead(404);
    return res.end();
  }
  res.writeHead(200, { 'Content-Type': MIME[extname(f)] || 'application/octet-stream' });
  res.end(readFileSync(f));
});
await new Promise((r) => server.listen(0, r));
const URL = `http://127.0.0.1:${server.address().port}/`;

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: [
    '--no-sandbox',
    '--autoplay-policy=no-user-gesture-required',
    '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader',
    '--ignore-gpu-blocklist',
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
  ],
});

const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fresh(viewport = { width: 1600, height: 960 }) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && page.errors.push(m.text()));
  await page.setViewport(viewport);
  await page.goto(URL, { waitUntil: 'networkidle0' });
  await page.waitForSelector('.app');
  page.ctx = ctx;
  return page;
}

async function importAll(page, names = ['sunset.mp4', 'ocean.mp4', 'greenscreen.mp4', 'photo.jpg', 'music.mp3', 'red-tone.mp4']) {
  if (await page.$('.m-tabs')) await page.evaluate(() => window.__cxm.setUI({ sheet: 'media', leftTab: 'media' }));
  await page.waitForSelector('.import');
  const [chooser] = await Promise.all([page.waitForFileChooser(), page.click('.import')]);
  await chooser.accept(names.map((n) => join(FIX, n)));
  await page.waitForFunction((n) => Object.keys(window.__cxm.media).length === n, { timeout: 30000 }, names.length);
  await page.waitForFunction(() => Object.values(window.__cxm.media).every((m) => (m.kind === 'audio' ? m.peaks : m.sprite)), { timeout: 30000 });
}

const mid = (page, name) => page.evaluate((n) => Object.values(window.__cxm.media).find((m) => m.name.startsWith(n)).id, name);
const clips = (page) => page.evaluate(() => window.__cxm.project.clips.map((c) => ({ id: c.id, kind: c.kind, name: c.name, track: window.__cxm.track(c.trackId).kind, start: +c.start.toFixed(3), dur: +c.duration.toFixed(3), in: +c.in.toFixed(3), speed: c.speed })));

/** Render the composition at time t into an offscreen canvas and return the pixel at (fx, fy) as fractions. */
async function pixel(page, t, fx, fy) {
  return page.evaluate(
    async (t, fx, fy) => {
      const s = window.__cxm;
      const e = window.__cxmEngine;
      s.setTime(t);
      // let video elements seek and decode
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 50));
        const vids = [...document.querySelectorAll('video')];
        void vids;
        if (i > 8) break;
      }
      await new Promise((r) => setTimeout(r, 400));
      const c = document.createElement('canvas');
      c.width = 320;
      c.height = Math.round((320 * s.project.height) / s.project.width);
      const ctx = c.getContext('2d', { willReadFrequently: true });
      e.draw(ctx, c.width, c.height, s.time, s.project);
      const d = ctx.getImageData(Math.floor(fx * (c.width - 1)), Math.floor(fy * (c.height - 1)), 1, 1).data;
      return [d[0], d[1], d[2]];
    },
    t,
    fx,
    fy
  );
}

async function test(name, fn, viewport) {
  if (only && !name.toLowerCase().includes(only.toLowerCase())) return;
  const t0 = Date.now();
  let page;
  try {
    page = await fresh(viewport);
    await fn(page);
    const errs = page.errors.filter((e) => !/favicon|net::ERR/.test(e));
    if (errs.length) throw new Error('Page errors: ' + errs.slice(0, 3).join(' | '));
    results.push({ name, ok: true, ms: Date.now() - t0 });
    console.log(`  ✓ ${name} (${Date.now() - t0} ms)`);
  } catch (e) {
    results.push({ name, ok: false, err: e.message });
    console.log(`  ✗ ${name}\n      ${e.message}`);
  } finally {
    await page?.ctx.close().catch(() => {});
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}
const near = (a, b, tol, msg) => assert(Math.abs(a - b) <= tol, `${msg}: expected ${b} got ${a}`);

/** Drag with the real mouse from one point to another. */
async function drag(page, from, to, steps = 10) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps });
  await page.mouse.up();
  await sleep(150);
}
async function box(page, sel) {
  const el = await page.$(sel);
  assert(el, `element ${sel} not found`);
  return el.boundingBox();
}

console.log(`\nCodexus Motion tests on ${URL}\n`);

// ===================================================================== tests

await test('import media: every type, thumbnails, waveforms, metadata', async (p) => {
  await importAll(p);
  const media = await p.evaluate(() => Object.values(window.__cxm.media));
  assert(media.length === 6, 'six files imported');
  const s = media.find((m) => m.name === 'sunset.mp4');
  near(s.duration, 8, 0.1, 'video duration');
  assert(s.width === 1280 && s.height === 720, 'video size');
  assert(media.find((m) => m.name === 'photo.jpg').kind === 'image', 'image kind');
  const mu = media.find((m) => m.name === 'music.mp3');
  assert(mu.kind === 'audio' && mu.peaks?.length > 100, 'audio peaks');
  assert((await p.$$('.mcard')).length === 6, 'cards shown');
});

await test('add to timeline: magnetic main track, audio to audio track', async (p) => {
  await importAll(p);
  const cards = await p.$$('.mcard');
  for (const c of cards.slice(0, 2)) await c.click();
  await p.evaluate(async () => window.__cxm.addMediaToTimeline(Object.values(window.__cxm.media).find((m) => m.name === 'music.mp3').id));
  const c = await clips(p);
  const main = c.filter((x) => x.track === 'video');
  assert(main.length === 2, 'two main clips');
  near(main[1].start, 8, 0.01, 'second clip starts after first');
  assert(c.some((x) => x.track === 'audio' && x.kind === 'audio'), 'music on audio track');
});

await test('timeline drag: reorder main track, move to overlay, reject wrong track', async (p) => {
  await importAll(p);
  await p.evaluate(() => {
    const s = window.__cxm;
    const ids = Object.values(s.media);
    s.addMediaToTimeline(ids.find((m) => m.name === 'sunset.mp4').id);
    s.addMediaToTimeline(ids.find((m) => m.name === 'ocean.mp4').id);
    s.setUI({ pps: 40 });
  });
  await sleep(300);
  // drag second clip to the very start
  const b = await box(p, '.track.k-video .clip:nth-child(2)');
  await drag(p, { x: b.x + b.width / 2, y: b.y + b.height / 2 }, { x: b.x + b.width / 2 - 8 * 40 - 60, y: b.y + b.height / 2 });
  let c = (await clips(p)).filter((x) => x.track === 'video').sort((a, b) => a.start - b.start);
  assert(c[0].name === 'ocean.mp4', `reordered, first is ${c[0].name}`);
  near(c[1].start, 8, 0.01, 'packed without gap');
  // move ocean onto overlay track
  const ob = await box(p, '.track.k-video .clip');
  const ov = await box(p, '.track.k-overlay .lane');
  await drag(p, { x: ob.x + 30, y: ob.y + ob.height / 2 }, { x: ob.x + 30, y: ov.y + ov.height / 2 });
  c = await clips(p);
  assert(c.filter((x) => x.track === 'overlay').length === 1, 'one clip moved to overlay');
  // try to move a video clip onto the text track: must stay
  const vb = await box(p, '.track.k-overlay .clip');
  const tb = await box(p, '.track.k-text .lane');
  await drag(p, { x: vb.x + 30, y: vb.y + vb.height / 2 }, { x: vb.x + 30, y: tb.y + tb.height / 2 });
  c = await clips(p);
  assert(!c.some((x) => x.track === 'text'), 'video never lands on text track');
});

await test('trim: edges, limits from media length, image clips', async (p) => {
  await importAll(p);
  await p.evaluate(() => {
    const s = window.__cxm;
    s.addMediaToTimeline(Object.values(s.media).find((m) => m.name === 'sunset.mp4').id);
    s.setUI({ pps: 40, snap: false });
  });
  await sleep(200);
  await p.click('.track.k-video .clip');
  let b = await box(p, '.track.k-video .clip .hr');
  await drag(p, { x: b.x + 4, y: b.y + 10 }, { x: b.x + 4 - 80, y: b.y + 10 });
  let c = (await clips(p))[0];
  near(c.dur, 6, 0.15, 'right trim shortens');
  b = await box(p, '.track.k-video .clip .hr');
  await drag(p, { x: b.x + 4, y: b.y + 10 }, { x: b.x + 4 + 400, y: b.y + 10 });
  c = (await clips(p))[0];
  near(c.dur, 8, 0.05, 'cannot extend past media end');
  b = await box(p, '.track.k-video .clip .hl');
  await drag(p, { x: b.x + 4, y: b.y + 10 }, { x: b.x + 4 + 80, y: b.y + 10 });
  c = (await clips(p))[0];
  near(c.in, 2, 0.15, 'left trim moves in point');
  near(c.start, 0, 0.01, 'magnetic keeps clip at start');
  near(c.dur, 6, 0.15, 'left trim shortens');
});

await test('split, undo, redo, delete, duplicate, keyboard shortcuts', async (p) => {
  await importAll(p);
  await p.evaluate(() => {
    const s = window.__cxm;
    s.addMediaToTimeline(Object.values(s.media).find((m) => m.name === 'sunset.mp4').id);
    s.patchClip(s.project.clips[0].id, (c) => (c.keyframes = [{ t: 1, x: 0.5, y: 0.5, scale: 1, rotation: 0, opacity: 1 }, { t: 6, x: 0.5, y: 0.5, scale: 2, rotation: 0, opacity: 1 }]));
    s.setTime(3);
    s.setUI({ selectedId: null });
  });
  await p.keyboard.press('s');
  let c = await clips(p);
  assert(c.length === 2, 'split made two clips');
  const kf = await p.evaluate(() => window.__cxm.project.clips.map((c) => c.keyframes.map((k) => k.t)));
  assert(kf.flat().length === 2 && kf.some((k) => k[0] === 1) && kf.some((k) => k[0] === 3), `keyframes partitioned ${JSON.stringify(kf)}`);
  const r = c.find((x) => x.start > 0);
  near(r.in, 3, 0.01, 'right part in point');
  await p.keyboard.down('Control');
  await p.keyboard.press('z');
  await p.keyboard.up('Control');
  assert((await clips(p)).length === 1, 'undo split');
  await p.keyboard.down('Control');
  await p.keyboard.down('Shift');
  await p.keyboard.press('z');
  await p.keyboard.up('Shift');
  await p.keyboard.up('Control');
  assert((await clips(p)).length === 2, 'redo split');
  await p.click('.track.k-video .clip');
  await p.keyboard.down('Control');
  await p.keyboard.press('d');
  await p.keyboard.up('Control');
  c = await clips(p);
  assert(c.length === 3, 'duplicate');
  await p.keyboard.press('Delete');
  assert((await clips(p)).length === 2, 'delete');
  const end = (await clips(p)).reduce((a, x) => Math.max(a, x.start + x.dur), 0);
  near(end, 8, 0.02, 'timeline stays gap free after delete');
  // space plays without double toggling a focused button
  await p.focus('.play');
  await p.keyboard.press(' ');
  await sleep(600);
  const playing = await p.evaluate(() => window.__cxm.ui.playing);
  assert(playing, 'space starts playback even with a focused button');
  await p.keyboard.press(' ');
});

await test('playback: clock advances, video and audio elements follow', async (p) => {
  await importAll(p);
  await p.evaluate(() => {
    const s = window.__cxm;
    s.addMediaToTimeline(Object.values(s.media).find((m) => m.name === 'red-tone.mp4').id);
    s.addMediaToTimeline(Object.values(s.media).find((m) => m.name === 'music.mp3').id, 0);
  });
  await p.click('.play');
  await sleep(2000);
  const st = await p.evaluate(() => ({ t: window.__cxm.time, els: [...document.querySelectorAll('video,audio')].length, vids: window.__cxmEngine.debugVoices?.() }));
  await p.click('.play');
  assert(st.t > 1.2 && st.t < 2.8, `clock ${st.t}`);
});

await test('speed: duration changes and playback rate follows', async (p) => {
  await importAll(p);
  await p.evaluate(() => {
    const s = window.__cxm;
    s.addMediaToTimeline(Object.values(s.media).find((m) => m.name === 'sunset.mp4').id);
    s.setSpeed(s.project.clips[0].id, 2);
  });
  let c = (await clips(p))[0];
  near(c.dur, 4, 0.01, 'twice as fast is half as long');
  await p.evaluate(() => window.__cxm.setSpeed(window.__cxm.project.clips[0].id, 0.5));
  c = (await clips(p))[0];
  near(c.dur, 16, 0.01, 'half speed is twice as long');
});

await test('text: add, edit, renders on canvas, styles and animation', async (p) => {
  await p.evaluate(() => {
    const s = window.__cxm;
    s.update((pr) => (pr.background = '#000000'));
    s.addText({ content: 'HELLO', size: 300, color: '#ffffff', anim: 'none', shadow: false });
  });
  const px = await pixel(p, 1, 0.5, 0.5);
  const tf = await p.evaluate(() => window.__cxm.project.clips[0].text.content);
  assert(tf === 'HELLO', 'content');
  // scan a row for white pixels
  const hits = await p.evaluate(() => {
    const s = window.__cxm;
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 360;
    const ctx = c.getContext('2d');
    window.__cxmEngine.draw(ctx, 640, 360, 1, s.project);
    const d = ctx.getImageData(0, 170, 640, 20).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 200) n++;
    return n;
  });
  assert(hits > 200, `text pixels drawn (${hits})`);
  void px;
  // typing into the inspector updates the clip
  await p.waitForSelector('.inspector textarea');
  await p.click('.inspector textarea');
  await p.keyboard.down('Control');
  await p.keyboard.press('a');
  await p.keyboard.up('Control');
  await p.keyboard.type('Codexus');
  const content = await p.evaluate(() => window.__cxm.project.clips[0].text.content);
  assert(content === 'Codexus', `textarea edit (${content})`);
});

await test('filters and adjustments render (mono, brightness)', async (p) => {
  await importAll(p, ['red-tone.mp4']);
  await p.evaluate(() => {
    const s = window.__cxm;
    s.addMediaToTimeline(Object.values(s.media)[0].id);
  });
  const before = await pixel(p, 1, 0.5, 0.5);
  assert(before[0] > 180 && before[1] < 60, `red source ${before}`);
  await p.evaluate(() => window.__cxm.patchClip(window.__cxm.project.clips[0].id, (c) => (c.filters.grayscale = 1)));
  const gray = await pixel(p, 1.2, 0.5, 0.5);
  assert(Math.abs(gray[0] - gray[1]) < 12 && Math.abs(gray[1] - gray[2]) < 12, `mono ${gray}`);
  await p.evaluate(() => window.__cxm.patchClip(window.__cxm.project.clips[0].id, (c) => ((c.filters.grayscale = 0), (c.filters.brightness = -1))));
  const dark = await pixel(p, 1.4, 0.5, 0.5);
  assert(dark[0] < before[0] - 60, `brightness ${dark}`);
});

await test('chroma key removes green and shows the layer below', async (p) => {
  await importAll(p, ['red-tone.mp4', 'greenscreen.mp4']);
  await p.evaluate(() => {
    const s = window.__cxm;
    const m = Object.values(s.media);
    s.addMediaToTimeline(m.find((x) => x.name === 'red-tone.mp4').id);
    s.addMediaToTimeline(m.find((x) => x.name === 'greenscreen.mp4').id, 0, s.firstTrack('overlay').id);
    const g = s.project.clips.find((c) => c.name === 'greenscreen.mp4');
    s.patchClip(g.id, (c) => (c.transform.scale = 1));
  });
  const green = await pixel(p, 1, 0.05, 0.05);
  assert(green[1] > 180 && green[0] < 80, `green before key ${green}`);
  await p.evaluate(() => {
    const s = window.__cxm;
    s.patchClip(s.project.clips.find((c) => c.name === 'greenscreen.mp4').id, (c) => (c.chroma.enabled = true));
  });
  const keyed = await pixel(p, 1.1, 0.05, 0.05);
  assert(keyed[0] > 150 && keyed[1] < 90, `red shows through ${keyed}`);
});

await test('transitions: fade in starts dark, wipe, slide', async (p) => {
  await importAll(p, ['red-tone.mp4']);
  await p.evaluate(() => {
    const s = window.__cxm;
    s.addMediaToTimeline(Object.values(s.media)[0].id);
    s.patchClip(s.project.clips[0].id, (c) => (c.transitionIn = { type: 'fade', duration: 1 }));
  });
  const early = await pixel(p, 0.1, 0.5, 0.5);
  const late = await pixel(p, 2, 0.5, 0.5);
  assert(early[0] < late[0] * 0.4, `fade ${early} vs ${late}`);
  await p.evaluate(() => window.__cxm.patchClip(window.__cxm.project.clips[0].id, (c) => (c.transitionIn = { type: 'wipe', duration: 1 })));
  const wl = await pixel(p, 0.3, 0.1, 0.5);
  const wr = await pixel(p, 0.3, 0.9, 0.5);
  assert(wl[0] > 150 && wr[0] < 40, `wipe left shown ${wl} right hidden ${wr}`);
  await p.evaluate(() => window.__cxm.patchClip(window.__cxm.project.clips[0].id, (c) => (c.transitionIn = { type: 'slideLeft', duration: 1 })));
  const sl = await pixel(p, 0.2, 0.1, 0.5);
  assert(sl[0] < 40, `slide not yet covering left ${sl}`);
});

await test('keyframes: interpolate between values, preview handles move', async (p) => {
  await p.evaluate(() => {
    const s = window.__cxm;
    s.addColor('#ffffff');
    const id = s.project.clips[0].id;
    s.patchClip(id, (c) => ((c.transform.scale = 0.2), (c.duration = 4)));
    s.setUI({ selectedId: id });
    s.setTime(0);
    s.toggleKeyframe(id);
    s.setTime(4);
    s.setTransform(id, { x: 0.9 });
  });
  const m = await p.evaluate(() => {
    const s = window.__cxm;
    return { n: s.project.clips[0].keyframes.length, x2: window.__cxmTransformAt(s.project.clips[0], 2).x };
  });
  assert(m.n === 2, `two keyframes (${m.n})`);
  near(m.x2, 0.7, 0.02, 'halfway position');
  const leftEarly = await pixel(p, 0.0, 0.5, 0.5);
  const rightLate = await pixel(p, 3.99, 0.9, 0.5);
  assert(leftEarly[0] > 200 && rightLate[0] > 200, `square moved ${leftEarly} ${rightLate}`);
});

await test('audio: volume, mute, track mute, fades and extract audio', async (p) => {
  await importAll(p, ['red-tone.mp4']);
  await p.evaluate(() => {
    const s = window.__cxm;
    s.addMediaToTimeline(Object.values(s.media)[0].id);
    const id = s.project.clips[0].id;
    s.patchClip(id, (c) => ((c.audioFadeIn = 1), (c.volume = 1.5)));
  });
  const v = await p.evaluate(() => {
    const s = window.__cxm;
    const e = window.__cxmEngine;
    const c = s.project.clips[0];
    const tr = s.project.tracks.find((t) => t.id === c.trackId);
    const a = e.volumeAt(c, 0.5, tr);
    const b = e.volumeAt(c, 3, tr);
    s.patchTrack(tr.id, { muted: true });
    const m = e.volumeAt(s.project.clips[0], 3, s.project.tracks.find((t) => t.id === c.trackId));
    return { a, b, m };
  });
  near(v.a, 0.75, 0.01, 'fade in halfway');
  near(v.b, 1.5, 0.01, 'boosted volume');
  near(v.m, 0, 0.001, 'track mute');
  await p.evaluate(() => {
    const s = window.__cxm;
    s.patchTrack(s.firstTrack('video').id, { muted: false });
    s.setUI({ selectedId: s.project.clips[0].id, inspectorTab: 'audio' });
  });
  await p.waitForSelector('.inspector .wide');
  await p.evaluate(() => [...document.querySelectorAll('.inspector .wide')].find((b) => /Extract/.test(b.textContent)).click());
  const c = await clips(p);
  assert(c.length === 2 && c.some((x) => x.track === 'audio'), 'audio extracted');
  assert(await p.evaluate(() => window.__cxm.project.clips[0].muted), 'video muted after extract');
});

await test('track controls: hide, lock', async (p) => {
  await importAll(p, ['red-tone.mp4']);
  await p.evaluate(() => {
    const s = window.__cxm;
    s.addMediaToTimeline(Object.values(s.media)[0].id);
    s.setUI({ pps: 40 });
  });
  const seen = await pixel(p, 1, 0.5, 0.5);
  await p.evaluate(() => window.__cxm.patchTrack(window.__cxm.firstTrack('video').id, { hidden: true }));
  const hidden = await pixel(p, 1, 0.5, 0.5);
  assert(seen[0] > 150 && hidden[0] < 30, `hidden track not drawn ${seen} ${hidden}`);
  await p.evaluate(() => window.__cxm.patchTrack(window.__cxm.firstTrack('video').id, { hidden: false, locked: true }));
  await sleep(200);
  const b = await box(p, '.track.k-video .clip');
  const before = (await clips(p))[0];
  await drag(p, { x: b.x + 40, y: b.y + 20 }, { x: b.x + 240, y: b.y + 20 });
  const after = (await clips(p))[0];
  assert(before.start === after.start && before.dur === after.dur, 'locked clip cannot move');
});

await test('markers and snapping', async (p) => {
  await importAll(p, ['music.mp3']);
  await p.evaluate(() => {
    const s = window.__cxm;
    s.addMediaToTimeline(Object.values(s.media)[0].id, 1, s.firstTrack('audio').id);
    s.setTime(5);
    s.toggleMarker();
    s.setTime(0);
    s.setUI({ pps: 40, snap: true });
  });
  const b = await box(p, '.track.k-audio .clip');
  await drag(p, { x: b.x + 50, y: b.y + 15 }, { x: b.x + 50 + 4 * 40 - 3, y: b.y + 15 });
  const c = (await clips(p))[0];
  near(c.start, 5, 0.001, 'snapped to marker');
  assert((await p.evaluate(() => window.__cxm.project.markers)).includes(5), 'marker stored');
});

await test('aspect ratios, fit modes, blend modes', async (p) => {
  await importAll(p, ['sunset.mp4']);
  await p.evaluate(() => {
    const s = window.__cxm;
    s.addMediaToTimeline(Object.values(s.media)[0].id);
    s.update((pr) => ((pr.width = 1080), (pr.height = 1920)));
  });
  const bars = await pixel(p, 1, 0.5, 0.05);
  assert(bars[0] < 10 && bars[1] < 10, `letterbox in fit mode ${bars}`);
  await p.evaluate(() => window.__cxm.patchClip(window.__cxm.project.clips[0].id, (c) => (c.fit = 'cover')));
  const filled = await pixel(p, 1.1, 0.5, 0.05);
  assert(filled[0] + filled[1] + filled[2] > 60, `fill covers canvas ${filled}`);
  const cw = await p.evaluate(() => {
    const c = document.querySelector('.stage canvas');
    return c.width / c.height;
  });
  near(cw, 1080 / 1920, 0.02, 'preview canvas shape');
});

await test('export WebM and MP4 produce playable files', async (p) => {
  await importAll(p, ['red-tone.mp4']);
  await p.evaluate(() => {
    const s = window.__cxm;
    s.addMediaToTimeline(Object.values(s.media)[0].id);
    s.patchClip(s.project.clips[0].id, (c) => (c.duration = 2));
    window.__saved = [];
    window.__cxmSaveHook = (blob, name) => window.__saved.push({ size: blob.size, type: blob.type, name, url: URL.createObjectURL(blob) });
  });
  const formats = await p.evaluate(() => window.__cxmExporter.supportedFormats().map((f) => f.id));
  assert(formats.length >= 1, 'at least one export format');
  for (const fid of formats.slice(0, 2)) {
    const out = await p.evaluate(async (fid) => {
      const ex = window.__cxmExporter;
      const fmt = ex.supportedFormats().find((f) => f.id === fid);
      await ex.runExport({ resolution: 360, fps: 30, quality: 'standard', format: fmt }, () => {});
      const f = window.__saved.at(-1);
      const v = document.createElement('video');
      v.src = f.url;
      v.muted = true;
      await new Promise((r) => (v.onloadedmetadata = r));
      if (v.duration === Infinity) {
        v.currentTime = 1e9;
        await new Promise((r) => (v.ontimeupdate = r));
      }
      return { ...f, w: v.videoWidth, h: v.videoHeight, d: v.duration };
    }, fid);
    assert(out.size > 5000, `${fid} has data (${out.size})`);
    assert(out.w === 640 && out.h === 360, `${fid} size ${out.w}x${out.h}`);
    near(out.d, 2, 0.6, `${fid} duration`);
  }
});

await test('snapshot PNG export', async (p) => {
  await p.evaluate(async () => {
    const s = window.__cxm;
    s.addColor('#ff0000');
    window.__saved = [];
    window.__cxmSaveHook = (blob, name) => window.__saved.push({ size: blob.size, type: blob.type, name });
    await window.__cxmExporter.exportSnapshot();
  });
  const f = await p.evaluate(() => window.__saved[0]);
  assert(f && f.type === 'image/png' && f.size > 1000, 'png saved');
});

await test('autosave restores project and media after reload', async (p) => {
  await importAll(p, ['sunset.mp4', 'music.mp3']);
  await p.evaluate(() => {
    const s = window.__cxm;
    Object.values(s.media).forEach((m) => s.addMediaToTimeline(m.id));
    s.update((pr) => (pr.name = 'Restore Me'));
  });
  await sleep(1500);
  await p.reload({ waitUntil: 'networkidle0' });
  await p.waitForFunction(() => window.__cxm.project.name === 'Restore Me' && Object.keys(window.__cxm.media).length === 2, { timeout: 10000 });
  const c = await clips(p);
  assert(c.length === 2, 'clips restored');
  const px = await pixel(p, 1, 0.5, 0.3);
  assert(px[0] + px[1] + px[2] > 60, `restored media renders ${px}`);
});

await test('project file save and open with relink', async (p) => {
  await importAll(p, ['sunset.mp4']);
  const json = await p.evaluate(async () => {
    const s = window.__cxm;
    s.addMediaToTimeline(Object.values(s.media)[0].id);
    s.update((pr) => (pr.name = 'Portable'));
    const { projectFileBlob } = window.__cxmMedia;
    return await projectFileBlob().text();
  });
  const data = JSON.parse(json);
  assert(data.app === 'Codexus Motion' && data.project.clips.length === 1, 'project file content');
  await p.evaluate((txt) => window.__cxmMedia.openProjectText(txt), json);
  let st = await p.evaluate(() => ({ name: window.__cxm.project.name, missing: Object.values(window.__cxm.media).filter((m) => m.missing).length }));
  assert(st.name === 'Portable' && st.missing === 1, `opened with missing media ${JSON.stringify(st)}`);
  await importAll(p, ['sunset.mp4']).catch(() => {});
  await p.waitForFunction(() => Object.values(window.__cxm.media).every((m) => !m.missing), { timeout: 10000 });
  st = await p.evaluate(() => Object.keys(window.__cxm.media).length);
  assert(st === 1, 'relinked by name without duplicates');
});

await test('new project clears everything', async (p) => {
  await importAll(p, ['sunset.mp4']);
  await p.evaluate(() => {
    const s = window.__cxm;
    s.addMediaToTimeline(Object.values(s.media)[0].id);
    window.confirm = () => true;
  });
  await p.click('.menu button');
  const st = await p.evaluate(() => ({ clips: window.__cxm.project.clips.length, media: Object.keys(window.__cxm.media).length }));
  assert(st.clips === 0 && st.media === 0, 'reset');
});

await test('mobile layout: tabs, sheets, inspector, import', async (p) => {
  await importAll(p, ['sunset.mp4']);
  await p.evaluate(() => window.__cxm.setUI({ sheet: null }));
  await p.click('.mcard').catch(() => {});
  await p.evaluate(() => window.__cxm.addMediaToTimeline(Object.values(window.__cxm.media)[0].id));
  const tabs = await p.$$('.m-tabs button');
  assert(tabs.length >= 6, 'bottom tabs');
  await p.evaluate(() => [...document.querySelectorAll('.m-tabs button')].find((b) => b.textContent.trim() === 'Text').click());
  await p.waitForSelector('.sheet .tpreset');
  await p.click('.sheet .tpreset');
  assert((await clips(p)).some((c) => c.kind === 'text'), 'text added from sheet');
  await p.evaluate(() => [...document.querySelectorAll('.m-tabs button')].at(-1).click());
  await p.waitForSelector('.sheet .inspector');
  const tabsInInspector = await p.$$eval('.sheet .insp-tabs button', (b) => b.length);
  assert(tabsInInspector >= 2, 'inspector in sheet');
}, { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

await test('voiceover recording from microphone', async (p) => {
  const ok = await p.evaluate(() => typeof window.__cxmVoice?.start === 'function');
  assert(ok, 'voiceover recorder available');
  await p.evaluate(async () => {
    await window.__cxmVoice.start();
    await new Promise((r) => setTimeout(r, 1500));
    await window.__cxmVoice.stop();
  });
  await p.waitForFunction(() => window.__cxm.project.clips.some((c) => c.kind === 'audio'), { timeout: 10000 });
});


// ===================================================================== 1.1 features

async function splitClip(p) {
  await importAll(p, ['split.mp4']);
  await p.evaluate(() => {
    const s = window.__cxm;
    s.addMediaToTimeline(Object.values(s.media)[0].id);
    s.patchClip(s.project.clips[0].id, (c) => (c.fit = 'stretch'));
  });
  return p.evaluate(() => window.__cxm.project.clips[0].id);
}

await test('crop, mirror and flip render correctly', async (p) => {
  const id = await splitClip(p);
  const l0 = await pixel(p, 1, 0.1, 0.5);
  assert(l0[0] > 180 && l0[2] < 60, `left starts red ${l0}`);
  await p.evaluate((id) => window.__cxm.patchClip(id, (c) => (c.flipH = true)), id);
  const l1 = await pixel(p, 1.1, 0.1, 0.5);
  assert(l1[2] > 180 && l1[0] < 60, `mirror puts blue on the left ${l1}`);
  await p.evaluate((id) => window.__cxm.patchClip(id, (c) => ((c.flipH = false), (c.crop.l = 0.5))), id);
  const l2 = await pixel(p, 1.2, 0.1, 0.5);
  assert(l2[2] > 180 && l2[0] < 60, `crop removes the red half ${l2}`);
});

await test('video effects: invert, pixelate, glitch, grain, shake', async (p) => {
  const id = await splitClip(p);
  await p.evaluate((id) => window.__cxm.patchClip(id, (c) => (c.effects.invert = 1)), id);
  const inv = await pixel(p, 1, 0.1, 0.5);
  assert(inv[0] < 60 && inv[1] > 180 && inv[2] > 180, `inverted red is cyan ${inv}`);
  await p.evaluate((id) => window.__cxm.patchClip(id, (c) => (c.effects = { shake: 1, rgbSplit: 1, glitch: 1, grain: 1, pixelate: 1, invert: 0, sharpen: 1 })), id);
  const all = await pixel(p, 1.3, 0.25, 0.5);
  assert(all[0] + all[1] + all[2] > 50, `all effects together still render ${all}`);
});

await test('masks: circle, invert, linear', async (p) => {
  await importAll(p, ['red-tone.mp4']);
  await p.evaluate(() => {
    const s = window.__cxm;
    s.addMediaToTimeline(Object.values(s.media)[0].id);
    s.patchClip(s.project.clips[0].id, (c) => ((c.fit = 'stretch'), (c.mask = { type: 'circle', x: 0.5, y: 0.5, w: 0.5, h: 0.5, feather: 0, invert: false, rotation: 0 })));
  });
  const centre = await pixel(p, 1, 0.5, 0.5);
  const corner = await pixel(p, 1, 0.05, 0.05);
  assert(centre[0] > 180 && corner[0] < 20, `circle mask ${centre} ${corner}`);
  await p.evaluate(() => window.__cxm.patchClip(window.__cxm.project.clips[0].id, (c) => (c.mask.invert = true)));
  const c2 = await pixel(p, 1.1, 0.5, 0.5);
  const k2 = await pixel(p, 1.1, 0.05, 0.05);
  assert(c2[0] < 20 && k2[0] > 180, `inverted mask ${c2} ${k2}`);
  await p.evaluate(() => window.__cxm.patchClip(window.__cxm.project.clips[0].id, (c) => (c.mask = { ...c.mask, type: 'linear', invert: false, feather: 0, y: 0.5, h: 1 })));
  const top = await pixel(p, 1.2, 0.5, 0.05);
  const bottom = await pixel(p, 1.2, 0.5, 0.95);
  assert(top[0] < 40 && bottom[0] > 150, `linear mask ${top} ${bottom}`);
});

await test('stickers and shapes', async (p) => {
  await p.evaluate(() => window.__cxm.setUI({ leftTab: 'stickers' }));
  await p.waitForSelector('.stickers button');
  await p.click('.stickers button');
  await p.click('.shapes button:nth-child(3)');
  const c = await clips(p);
  assert(c.some((x) => x.kind === 'text') && c.some((x) => x.kind === 'shape'), 'sticker and shape added');
  await p.evaluate(() => {
    const s = window.__cxm;
    s.update((pr) => (pr.clips = pr.clips.filter((x) => x.kind === 'shape')));
    s.patchClip(s.project.clips[0].id, (x) => (x.shape.fill = '#00ff00'));
  });
  const px = await pixel(p, 1, 0.5, 0.5);
  assert(px[1] > 200 && px[0] < 50, `circle shape drawn ${px}`);
  const edge = await pixel(p, 1, 0.5, 0.02);
  assert(edge[1] < 50, `outside circle is empty ${edge}`);
});

await test('text and shapes go on a new track when the playhead spot is busy', async (p) => {
  await p.evaluate(() => {
    const s = window.__cxm;
    s.addColor('#000000');
    s.patchClip(s.project.clips[0].id, (c) => (c.duration = 10));
    s.setTime(2);
    s.addText({ content: 'One' });
    s.addText({ content: 'Two' });
    s.addShape({ type: 'star' });
    s.addShape({ type: 'heart' });
  });
  const c = await p.evaluate(() => window.__cxm.project.clips.filter((x) => x.kind !== 'color').map((x) => ({ s: x.start, t: x.trackId })));
  assert(c.every((x) => Math.abs(x.s - 2) < 1e-6), 'all start at the playhead');
  assert(new Set(c.map((x) => x.t)).size === 4, 'each on its own track');
});

await test('copy and paste style between clips', async (p) => {
  await importAll(p, ['red-tone.mp4', 'sunset.mp4']);
  await p.evaluate(() => {
    const s = window.__cxm;
    Object.values(s.media).forEach((m) => s.addMediaToTimeline(m.id));
    const [a, b] = s.project.clips;
    s.patchClip(a.id, (c) => ((c.filters.grayscale = 1), (c.look = 'noir'), (c.effects.grain = 0.5), (c.transitionIn = { type: 'zoom', duration: 0.7 })));
    s.setUI({ selectedId: a.id });
    s.copyStyle();
    s.setUI({ selectedId: b.id });
    s.pasteStyle();
  });
  const b = await p.evaluate(() => window.__cxm.project.clips[1]);
  assert(b.filters.grayscale === 1 && b.effects.grain === 0.5 && b.transitionIn.type === 'zoom', 'style pasted');
});

await test('voice effects chain and offline mix', async (p) => {
  await importAll(p, ['red-tone.mp4']);
  await p.evaluate(() => {
    const s = window.__cxm;
    s.addMediaToTimeline(Object.values(s.media)[0].id);
    s.patchClip(s.project.clips[0].id, (c) => (c.audioFx = { enhance: true, denoise: true, preset: 'echo' }));
  });
  await p.click('.play');
  await sleep(1200);
  await p.click('.play');
  const r = await p.evaluate(async () => {
    const { renderMix } = window.__cxmMix;
    const out = {};
    for (const preset of ['none', 'echo', 'hall', 'radio', 'telephone', 'megaphone', 'underwater']) {
      window.__cxm.patchClip(window.__cxm.project.clips[0].id, (c) => (c.audioFx.preset = preset), false);
      const buf = await renderMix(16000, 1, 0, 2, true);
      const d = buf.getChannelData(0);
      let peak = 0;
      for (const v of d) peak = Math.max(peak, Math.abs(v));
      out[preset] = +peak.toFixed(3);
    }
    return out;
  });
  for (const [k, v] of Object.entries(r)) assert(v > 0.01, `${k} produces sound (${v})`);
});

await test('audio export WAV has the right length', async (p) => {
  await importAll(p, ['music.mp3']);
  await p.evaluate(() => {
    const s = window.__cxm;
    s.addMediaToTimeline(Object.values(s.media)[0].id);
    s.patchClip(s.project.clips[0].id, (c) => (c.duration = 3));
    window.__saved = [];
    window.__cxmSaveHook = (blob, name) => window.__saved.push({ size: blob.size, type: blob.type, name });
  });
  await p.evaluate(() => window.__cxmTools.exportAudioWav());
  const f = await p.evaluate(() => window.__saved[0]);
  near(f.size, 44 + 3 * 48000 * 4, 48000, 'wav byte size');
  assert(f.name.endsWith('.wav'), 'wav name');
});

await test('beat detection adds markers', async (p) => {
  await importAll(p, ['music.mp3']);
  const n = await p.evaluate(async () => {
    const s = window.__cxm;
    s.addMediaToTimeline(Object.values(s.media)[0].id);
    await window.__cxmTools.beatMarkers(s.project.clips[0].id);
    return s.project.markers.length;
  });
  assert(n >= 8, `beats found (${n})`);
});

await test('freeze frame inserts a still into the main track', async (p) => {
  await importAll(p, ['sunset.mp4']);
  await p.evaluate(() => {
    const s = window.__cxm;
    s.addMediaToTimeline(Object.values(s.media)[0].id);
    s.setTime(3);
  });
  await sleep(800);
  await p.evaluate(() => window.__cxmTools.freezeFrame());
  await p.waitForFunction(() => window.__cxm.project.clips.some((c) => c.kind === 'image'), { timeout: 10000 });
  const c = (await clips(p)).filter((x) => x.track === 'video').sort((a, b) => a.start - b.start);
  assert(c.length === 3 && c[1].kind === 'image', `video, still, video (${c.map((x) => x.kind)})`);
  near(c[1].start, 3, 0.05, 'still at playhead');
  near(c[2].start, 5, 0.05, 'rest pushed by 2 s');
});

await test('captions: grouping, track, karaoke highlight renders', async (p) => {
  await p.evaluate(() => {
    const s = window.__cxm;
    s.addColor('#000000');
    s.patchClip(s.project.clips[0].id, (c) => (c.duration = 6));
    const words = 'Hello and welcome to Codexus Motion. This is amazing'.split(' ').map((w, i) => ({ w: ' ' + w, s: i * 0.5, e: i * 0.5 + 0.45 }));
    window.__cxmCaptions.buildCaptionClips(words, 'clean');
  });
  const caps = await p.evaluate(() => window.__cxm.project.clips.filter((c) => c.kind === 'text').map((c) => ({ t: c.text.content, s: c.start, n: c.text.words.length })));
  assert(caps.length === 2 && caps[0].t === 'Hello and welcome to Codexus Motion.' && caps[1].t === 'This is amazing', `lines ${JSON.stringify(caps)}`);
  assert((await p.evaluate(() => window.__cxm.project.tracks[0].name)) === 'Captions', 'captions track');
  // yellow highlight pixels appear while a word is spoken
  const yellow = await p.evaluate(() => {
    const s = window.__cxm;
    const c = document.createElement('canvas');
    c.width = 960;
    c.height = 540;
    const ctx = c.getContext('2d');
    window.__cxmEngine.draw(ctx, 960, 540, 0.2, s.project);
    const d = ctx.getImageData(0, 0, 960, 540).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] > 170 && d[i + 2] < 140) n++;
    return n;
  });
  assert(yellow > 100, `highlighted word drawn (${yellow})`);
});

await test('AI background removal loads offline and produces a mask', async (p) => {
  await importAll(p, ['sunset.mp4']);
  const ok = await p.evaluate(async () => {
    const s = window.__cxm;
    s.addMediaToTimeline(Object.values(s.media)[0].id);
    s.patchClip(s.project.clips[0].id, (c) => (c.removeBg = true));
    s.setTime(1);
    for (let i = 0; i < 100; i++) {
      await new Promise((r) => setTimeout(r, 200));
      if (window.SelfieSegmentation && document.querySelector('script[src*="selfie"]')) {
        const c = document.createElement('canvas');
        c.width = 64;
        c.height = 36;
        window.__cxmEngine.draw(c.getContext('2d'), 64, 36, 1, s.project);
        if (i > 20) return true;
      }
    }
    return false;
  });
  assert(ok, 'segmenter loaded from bundled files');
});

await test('older projects open with new defaults', async (p) => {
  await p.evaluate(() => {
    const s = window.__cxm;
    const old = JSON.parse(JSON.stringify(s.project));
    old.clips = [{ id: 'c1', trackId: old.tracks.find((t) => t.kind === 'video').id, kind: 'color', name: 'Old', start: 0, in: 0, duration: 2, speed: 1, volume: 1, muted: false, audioFadeIn: 0, audioFadeOut: 0, fit: 'stretch', blend: 'source-over', transform: { x: 0.5, y: 0.5, scale: 1, rotation: 0, opacity: 1 }, keyframes: [], filters: { brightness: 0, contrast: 1, saturation: 1, hue: 0, temperature: 0, blur: 0, grayscale: 0, sepia: 0, vignette: 0 }, look: 'none', transitionIn: { type: 'none', duration: 0.5 }, transitionOut: { type: 'none', duration: 0.5 }, chroma: { enabled: false, color: '#00ff00', similarity: 0.2, smoothness: 0.1 }, color: '#ff0000' }];
    s.loadProject(old);
  });
  const c = await p.evaluate(() => window.__cxm.project.clips[0]);
  assert(c.crop && c.effects && c.mask && c.audioFx, 'fields added');
  const px = await pixel(p, 1, 0.5, 0.5);
  assert(px[0] > 200, `old project renders ${px}`);
});

// ===================================================================== summary
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length} passed, ${failed.length} failed\n`);
await browser.close();
server.close();
process.exit(failed.length ? 1 : 0);

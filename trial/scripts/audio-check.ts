// Checks the sound without ears. Bundles src/audio/audio.ts, opens it in
// headless Chromium, and (1) renders every named sound and every room tone
// through the game's own output chain with an OfflineAudioContext, measuring
// peak, RMS and where the energy lies, and (2) plays everything once through
// the live engine to see that it runs, sounds, and stops when told to.
//
//   node scripts/audio-check.ts               print the tables; exit 1 on any failure
//   node scripts/audio-check.ts --wav <dir>   also write each rendered sound as a WAV file to listen to
//   node scripts/audio-check.ts --no-live     skip the live part (it takes about a minute)

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { CUE_NAMES, FAMILIES, PLATE_AMBIENCE } from '../src/audio/audio.ts';
import type { AudioMeasurement, Family } from '../src/audio/audio.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const wavAt = args.indexOf('--wav');
const wavDir = wavAt >= 0 ? resolve(args[wavAt + 1] ?? 'audio-check-wav') : null;
const live = !args.includes('--no-live');

const failures: string[] = [];
const expect = (ok: boolean, message: string): void => {
  if (!ok) failures.push(message);
};

// What runs in the page. It is written here, not kept as a file, so that the
// check needs nothing but the engine itself.
const entry = `
import { createAudio, renderAudio } from './src/audio/audio.ts';

function wav(buffer) {
  const channels = buffer.numberOfChannels, length = buffer.length;
  const bytes = new Uint8Array(44 + length * channels * 2);
  const view = new DataView(bytes.buffer);
  const text = (at, s) => { for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i)); };
  text(0, 'RIFF'); view.setUint32(4, 36 + length * channels * 2, true); text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true); view.setUint32(28, buffer.sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true); view.setUint16(34, 16, true); text(36, 'data');
  view.setUint32(40, length * channels * 2, true);
  const data = []; for (let c = 0; c < channels; c++) data.push(buffer.getChannelData(c));
  let at = 44;
  for (let i = 0; i < length; i++) for (let c = 0; c < channels; c++) {
    view.setInt16(at, Math.max(-1, Math.min(1, data[c][i])) * 32767, true); at += 2;
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

window.__render = async (withWav) => {
  const files = {};
  const results = await renderAudio(withWav ? (name, buffer) => { files[name] = wav(buffer); } : undefined);
  return { results, files };
};

const pause = (ms) => new Promise((done) => setTimeout(done, ms));
/** The loudest sample seen at the speakers over a stretch of time. */
async function listen(engine, ms) {
  let peak = 0;
  const until = performance.now() + ms;
  while (performance.now() < until) { peak = Math.max(peak, engine.probe().peak); await pause(8); }
  return peak;
}

window.__live = async (cues, plates) => {
  const out = { started: false, cues: {}, rooms: {}, notes: [] };
  const engine = createAudio();
  // Before unlock: nothing may exist and nothing may throw.
  engine.cue('knock'); engine.setAmbience('office'); engine.setCloseness(0.5); engine.setVolume(1, 1); engine.setSuspended(false);
  out.beforeUnlock = engine.probe().state;
  engine.setAmbience(null);
  engine.unlock(); engine.unlock();
  for (let i = 0; i < 40 && engine.probe().state !== 'running'; i++) await pause(50);
  out.state = engine.probe().state;
  if (out.state !== 'running') return out;
  out.started = true;
  out.silence = await listen(engine, 400);
  engine.cue('no_such_sound'); engine.cue(''); engine.cue(undefined);
  out.unknown = await listen(engine, 300);
  for (const name of cues) {
    engine.cue(name);
    out.cues[name] = await listen(engine, name === 'faint' ? 4300 : 1200);
    // Let the long ones finish, so that each is heard alone.
    for (let i = 0; i < 100 && engine.probe().voices > 0; i++) await pause(100);
  }
  out.voicesAfterCues = engine.probe().voices;
  for (const [family, plate] of plates) {
    engine.setAmbience(plate);
    await pause(1300);
    out.rooms[family] = { plate, family: engine.probe().family, peak: await listen(engine, 1500) };
  }
  // The Court, closing.
  engine.setAmbience('offices'); engine.setCloseness(0); await pause(2500);
  out.courtOpen = await listen(engine, 2500);
  engine.setCloseness(1); await pause(2000);
  out.courtClosed = await listen(engine, 2500);
  // Volume: effects off means a cue makes nothing new; music off as well stops the clock.
  engine.setAmbience(null); await pause(1500);
  engine.setVolume(1, 0); engine.cue('stamp');
  out.effectsOff = await listen(engine, 500);
  engine.setVolume(1, 1);
  // Suspended: silence at once, for as long as it lasts, whatever is asked for.
  engine.setAmbience('office'); await pause(1500);
  engine.cue('gramophone'); await pause(300);
  out.beforeSuspend = await listen(engine, 300);
  engine.setSuspended(true);
  await pause(150);
  out.suspendedState = engine.probe().state;
  engine.cue('door_slam'); engine.unlock(); engine.setAmbience('street');
  await pause(600);
  out.suspendedStateLater = engine.probe().state;
  out.suspendedPeak = await listen(engine, 300);
  engine.setSuspended(false);
  for (let i = 0; i < 40 && engine.probe().state !== 'running'; i++) await pause(50);
  out.resumedState = engine.probe().state;
  await pause(600);
  out.resumedPeak = await listen(engine, 1500);
  engine.setAmbience(null);
  return out;
};
`;

const bundle = await build({
  stdin: { contents: entry, resolveDir: root, loader: 'js', sourcefile: 'audio-check-entry.js' },
  bundle: true,
  write: false,
  format: 'iife',
  target: 'es2022',
  logLevel: 'silent',
});
const code = bundle.outputFiles[0]?.text ?? '';

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
let exitCode = 0;
try {
  const page = await browser.newPage();
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  await page.setContent('<!doctype html><title>audio check</title><button id="go">go</button>');
  await page.addScriptTag({ content: code });

  // ------------------------------------------------------------ rendered
  const rendered = (await page.evaluate((withWav) => (window as unknown as { __render(w: boolean): Promise<unknown> }).__render(withWav), wavDir !== null)) as {
    results: Record<string, AudioMeasurement>;
    files: Record<string, string>;
  };
  const results = rendered.results;
  if (wavDir) {
    mkdirSync(wavDir, { recursive: true });
    for (const [name, base64] of Object.entries(rendered.files)) {
      writeFileSync(join(wavDir, `${name.replace(/[^a-z0-9_@.()-]+/gi, '_')}.wav`), Buffer.from(base64, 'base64'));
    }
  }

  const num = (value: number, digits = 3): string => value.toFixed(digits);
  const pct = (value: number): string => `${(value * 100).toFixed(1)}%`;
  const db = (value: number): string => (value > 0 ? `${(20 * Math.log10(value)).toFixed(1)}` : '-inf');
  const row = (name: string, m: AudioMeasurement): string =>
    [name.padEnd(30), num(m.peak).padStart(6), db(m.peak).padStart(7), num(m.rms, 4).padStart(7), db(m.rms).padStart(7), num(m.length, 2).padStart(6),
      pct(m.above150).padStart(7), pct(m.above1k).padStart(7), pct(m.above4k).padStart(7), num(m.swing, 2).padStart(6), pct(m.right).padStart(7)].join(' ');
  const head = ['sound'.padEnd(30), '  peak', ' peakdB', '    rms', '  rmsdB', '  secs', ' >150Hz', '  >1kHz', '  >4kHz', ' swing', '  right'].join(' ');
  console.log('RENDERED (OfflineAudioContext, 44.1 kHz stereo, through the game\'s output chain)');
  console.log(head);
  for (const [name, m] of Object.entries(results)) console.log(row(name, m));

  const get = (name: string): AudioMeasurement => {
    const m = results[name];
    if (!m) {
      failures.push(`${name}: was not rendered`);
      return { peak: 0, rms: 0, length: 0, above150: 0, above1k: 0, above4k: 0, swing: 0, right: 0.5, finite: false };
    }
    return m;
  };
  for (const name of CUE_NAMES) {
    const m = get(`cue:${name}`);
    expect(m.finite, `cue ${name}: not finite`);
    expect(m.peak >= 0.08, `cue ${name}: too quiet to hear (peak ${num(m.peak)})`);
    expect(m.rms >= 0.008, `cue ${name}: too quiet to hear (rms ${num(m.rms, 4)})`);
    expect(m.peak < 0.98, `cue ${name}: clips (peak ${num(m.peak)})`);
    expect(m.above150 >= 0.6, `cue ${name}: lives below 150 Hz (${pct(m.above150)} above)`);
    expect(m.length > 0.02 && m.length < 5.9, `cue ${name}: lasts ${num(m.length, 2)} s`);
  }
  for (const family of FAMILIES) {
    const m = get(`ambience:${family}`);
    expect(m.finite, `ambience ${family}: not finite`);
    if (family === 'silence') {
      expect(m.peak === 0, `ambience silence: is not silent (peak ${num(m.peak)})`);
      continue;
    }
    expect(m.peak >= 0.01 && m.rms >= 0.002, `ambience ${family}: too quiet to hear (peak ${num(m.peak)}, rms ${num(m.rms, 4)})`);
    expect(m.peak < 0.98, `ambience ${family}: clips`);
    expect(m.above150 >= 0.6, `ambience ${family}: lives below 150 Hz (${pct(m.above150)} above)`);
  }
  // Particular things the specification asks for.
  const whip = get('cue:whip');
  expect(whip.length < 0.5, `whip: is not one short sound (${num(whip.length, 2)} s)`);
  expect(whip.above4k < 0.02, `whip: is not behind a door (${pct(whip.above4k)} above 4 kHz)`);
  expect(get('cue:applause').right > 0.65, `applause: is not from one side (${pct(get('cue:applause').right)} on the right)`);
  expect(get('cue:shriek').swing < 0.25, `shriek: is not a sustained tone (swing ${num(get('cue:shriek').swing, 2)})`);
  expect(get('cue:spoon').above1k > 0.8, 'spoon: is not bright');
  expect(get('cue:gramophone').above4k < 0.1, 'gramophone: is not band-limited');
  const c0 = get('ambience:court');
  const c5 = get('ambience:court@0.5');
  const c1 = get('ambience:court@1');
  expect(c0.above1k > c5.above1k && c5.above1k > c1.above1k, `court: the low-pass does not close with closeness (${pct(c0.above1k)}, ${pct(c5.above1k)}, ${pct(c1.above1k)} above 1 kHz)`);
  expect(c0.swing < c5.swing && c5.swing < c1.swing, `court: the pulse does not come up with closeness (swing ${num(c0.swing, 2)}, ${num(c5.swing, 2)}, ${num(c1.swing, 2)})`);
  for (const name of ['ambience:court@0.5', 'ambience:court@1', 'ambience:advocate(court)@1', 'ambience:cathedral(court)@1']) {
    const m = get(name);
    expect(m.peak >= 0.01 && m.peak < 0.98 && m.above150 >= 0.6, `${name}: peak ${num(m.peak)}, ${pct(m.above150)} above 150 Hz`);
  }
  const night = get('ambience:night');
  for (const family of FAMILIES) {
    if (family === 'silence' || family === 'night') continue;
    expect(get(`ambience:${family}`).rms > night.rms, `the last night is not the quietest room (${family})`);
  }
  expect(get('pile-up').peak < 0.98 && get('pile-up').finite, `pile-up: clips (peak ${num(get('pile-up').peak)})`);

  // ------------------------------------------------------------ live
  if (live) {
    // One plate for each family, taken from the engine's own list.
    const plates: [Family, string | null][] = FAMILIES.map((family) => {
      const plate = Object.entries(PLATE_AMBIENCE).find(([, ambience]) => ambience.family === family && (family !== 'court' || ambience.court));
      return [family, plate ? plate[0] : null];
    });
    await page.click('#go');
    const heard = (await page.evaluate(
      ([cues, rooms]) => (window as unknown as { __live(c: unknown, r: unknown): Promise<unknown> }).__live(cues, rooms),
      [[...CUE_NAMES], plates] as const,
    )) as {
      started: boolean; state: string; beforeUnlock: string; silence: number; unknown: number; cues: Record<string, number>; voicesAfterCues: number;
      rooms: Record<string, { plate: string | null; family: string; peak: number }>; courtOpen: number; courtClosed: number; effectsOff: number;
      beforeSuspend: number; suspendedState: string; suspendedStateLater: string; suspendedPeak: number; resumedState: string; resumedPeak: number;
    };
    console.log('\nLIVE (the engine itself, a running AudioContext in headless Chromium; peak of what reaches the speakers)');
    expect(heard.beforeUnlock === 'locked', `live: something existed before unlock() (${heard.beforeUnlock})`);
    if (!heard.started) {
      console.log(`  the AudioContext did not start here (state: ${heard.state}); the live part was not run`);
      failures.push('live: the AudioContext did not start');
    } else {
      console.log(`  before unlock: ${heard.beforeUnlock}; after: ${heard.state}; with nothing asked for: peak ${num(heard.silence)}; after three unknown cues: peak ${num(heard.unknown)}`);
      expect(heard.silence === 0, 'live: sound with nothing asked for');
      expect(heard.unknown === 0, 'live: an unknown cue made a sound');
      const line: string[] = [];
      for (const name of CUE_NAMES) {
        const peak = heard.cues[name] ?? 0;
        line.push(`${name} ${num(peak, 2)}`);
        expect(peak >= 0.05, `live: cue ${name} was not heard (peak ${num(peak)})`);
        expect(peak < 0.98, `live: cue ${name} clips`);
      }
      console.log(`  cues: ${line.join(', ')}`);
      console.log(`  voices still sounding after the cues: ${heard.voicesAfterCues}`);
      expect(heard.voicesAfterCues === 0, 'live: voices were left over after the cues');
      for (const [family, room] of Object.entries(heard.rooms)) {
        console.log(`  room ${family.padEnd(10)} (plate ${String(room.plate).padEnd(12)}) peak ${num(room.peak)}`);
        expect(room.family === family, `live: plate ${room.plate} gave ${room.family}, not ${family}`);
        if (family === 'silence') expect(room.peak === 0, 'live: silence is not silent');
        else expect(room.peak >= 0.004 && room.peak < 0.98, `live: room ${family} peak ${num(room.peak)}`);
      }
      console.log(`  the Court: closeness 0 peak ${num(heard.courtOpen)}, closeness 1 peak ${num(heard.courtClosed)}`);
      expect(heard.courtClosed > heard.courtOpen, 'live: the Court does not grow with closeness');
      console.log(`  effects volume 0, then a stamp: peak ${num(heard.effectsOff)}`);
      expect(heard.effectsOff === 0, 'live: a cue sounded with the effects volume at 0');
      console.log(`  suspended: before ${num(heard.beforeSuspend)}; state ${heard.suspendedState}, then ${heard.suspendedStateLater} after a cue, an unlock and a change of room; peak ${num(heard.suspendedPeak)}`);
      expect(heard.beforeSuspend > 0, 'live: nothing was sounding before the suspension');
      expect(heard.suspendedState === 'suspended' && heard.suspendedStateLater === 'suspended' && heard.suspendedPeak === 0, 'live: setSuspended(true) did not silence everything and keep it silent');
      console.log(`  resumed: state ${heard.resumedState}, peak ${num(heard.resumedPeak)}`);
      expect(heard.resumedState === 'running' && heard.resumedPeak > 0, 'live: sound did not come back after setSuspended(false)');
    }
  }
  for (const error of pageErrors) failures.push(`page error: ${error}`);
  if (wavDir) console.log(`\nWAV files written to ${wavDir}`);
} finally {
  await browser.close();
}

if (failures.length > 0) {
  console.log(`\nFAILED (${failures.length})`);
  for (const failure of failures) console.log(`  - ${failure}`);
  exitCode = 1;
} else {
  console.log('\nAll audio checks passed.');
}
process.exit(exitCode);

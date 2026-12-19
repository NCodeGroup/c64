// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The page as Vite builds it, in Chromium (docs/decisions/1035-browser-tests-drive-chromium-through-playwright-core.md):
// it plays a .prg on the Open ROMs on the shared-memory path, where the page is cross-origin isolated, and on the
// transfer path, where it is not, and types a key held down on the screen into the machine on both paths, by its symbol
// where the setting maps keys so, and a key tapped there, which the machine reads and then sees go up, on both paths,
// and lets Shift+Tab move the focus off the screen, as the text below the screen says; it names the path, says what the
// browser lacks, shows the Worker's errors and pauses the machine while the page is hidden unless the setting keeps it
// running; its Sound switch starts the audio on both paths, and the audio clock paces the machine until the switch or a
// hidden page turns the audio off, the page says why where the processor does not load, the AudioContext does not
// resume or suspend or the Worker refuses the audio clock, and its latency slider shows its setting and sends it; its
// ROM manager keeps the images across a reload, names and warns about each, empties a slot, keeps, renames and deletes
// profiles, and shows why where it cannot read its stored index; it keeps the machine running on a profile that lacks
// an image, runs it from power-on again on one that holds the three and powers it on once as the three are chosen one
// after another; it wears NCode's theme, in the brand's typeface from the page's own origin, with the licence of each
// font in the build; its About page links the source at the commit the build was made from and the licences, which the
// build writes into licenses.txt, the texts of the SID module's libraries among them; and its build carries the SID
// module, byte for byte, as an asset that its Worker can fetch, and the page says why where it cannot fetch or compile
// the module.
// Without the SID module the file skips, or fails where CI is true.

import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { crc32 as zlibCrc32 } from 'node:zlib';
import type { Browser, Locator, Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it, type TestContext } from 'vitest';
import { ROM_SIZES } from '../../packages/web/src/lookups/roms.ts';
import { VICE_WINDOW_FIRST_LINE } from '../../docs/lookups/vice-screens.ts';
import {
  AUDIO_TARGET_DEFAULT_MS,
  AUDIO_TARGET_MIN_MS,
  AUDIO_TARGET_TRANSFER_MS,
  MODEL_6569,
} from '../../packages/core/src/protocol/layout.ts';
import { visibleWindow } from '../../packages/core/src/protocol/video.ts';
import { SID_RATE_MAX, SID_RATE_MIN } from '../../packages/core/src/sid/engine.ts';
import { ABOUT_PAGE } from '../../packages/web/src/app/source.ts';
import { LATENCY_STEP_MS } from '../../packages/web/src/audio/output.ts';
import { KEY_MATRIX } from '../../packages/web/src/lookups/keyboard.ts';
import { COLOUR_NAMES, DEFAULT_PALETTE, PALETTES } from '../../packages/web/src/lookups/palettes.ts';
import { letterbox, pixelAspect } from '../../packages/web/src/presenter/geometry.ts';
import { UNREADABLE_INDEX } from '../../packages/web/src/roms/manager.ts';
import { KERNAL_WITHOUT_BASIC } from '../../packages/web/src/roms/warnings.ts';
import {
  FONT_FOLDER,
  FONT_LICENSES,
  ISOLATION_HEADERS,
  LICENSE_FILE,
  LICENSES_FILE,
  licensesText,
  sourceCommit,
} from '../../packages/web/vite.config.ts';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { readOpenRoms } from '../../tools/roms.mjs';
import { REQUIRE_TEST_DATA } from '../cpu/harte-runner.ts';
import { OPEN_ROMS_FETCHED } from '../roms.ts';
import { REQUIRE_SID_MODULE, SID_MODULE } from '../sid/sid-module.ts';
import { BROWSER_TIMEOUT, ORIGIN, ROOT, routeBuild, startChromium, WORKLET_THROUGH_FETCH } from './browser.ts';

const WEB = path.join(ROOT, 'packages', 'web');
/** Building the page and starting Chromium. */
const SITE_TIMEOUT = 60_000;
/** One test: the page boots the machine for 150 frames before it takes a program. */
const PAGE_TIMEOUT = 90_000;
/** How long the page is watched for the red border once the program is loaded. */
const BORDER_WAIT_MS = 30_000;
const VIEWPORT = { width: 1280, height: 1100 };
const ROM_SLOTS = ['kernal', 'basic', 'chargen'] as const;
const FILE_TYPE = 'application/octet-stream';
/** `10 POKE53280,2` as a PRG loaded at $0801: the border turns red. */
const RED_BORDER_PRG = [
  0x01, 0x08, 0x0e, 0x08, 0x0a, 0x00, 0x97, 0x35, 0x33, 0x32, 0x38, 0x30, 0x2c, 0x32, 0x00, 0x00, 0x00,
];
const RED_RGB = PALETTES[DEFAULT_PALETTE].rgb[COLOUR_NAMES.indexOf('red')] as number;
const GREEN_RGB = PALETTES[DEFAULT_PALETTE].rgb[COLOUR_NAMES.indexOf('green')] as number;
const BLUE_RGB = PALETTES[DEFAULT_PALETTE].rgb[COLOUR_NAMES.indexOf('blue')] as number;
/** CIA 1's eight port lines, all at 1: a port A value that selects no key. */
const PORT_LINES = 0xff;
/**
 * The key-wait program's start, a PRG loaded at $0801: `10 SYS2061`, then at 2061 SEI; CIA 1's port A as outputs and
 * port B as inputs; the border green; and `LDA #`, whose value `keyWaitPrg` gives.
 */
const KEY_WAIT_START = [
  0x01, 0x08, 0x0b, 0x08, 0x0a, 0x00, 0x9e, 0x32, 0x30, 0x36, 0x31, 0x00, 0x00, 0x00, 0x78, 0xa9, 0xff, 0x8d, 0x02,
  0xdc, 0xa9, 0x00, 0x8d, 0x03, 0xdc, 0xa9, 0x05, 0x8d, 0x20, 0xd0, 0xa9,
];
/** Its loop: `STA $DC00`, then `LDA $DC01` and `AND #`, whose value `keyWaitPrg` gives. */
const KEY_WAIT_POLL = [0x8d, 0x00, 0xdc, 0xad, 0x01, 0xdc, 0x29];
/** Its end: `BNE` back to `LDA $DC01`, then the border red and a `JMP` to itself. */
const KEY_WAIT_END = [0xd0, 0xf9, 0xa9, 0x02, 0x8d, 0x20, 0xd0, 0x4c, 0x2e, 0x08];

/**
 * The key-wait program for the key at `[pa, pb]`: it puts port A at 0 on the line `pa` only, then loops until port B
 * reads 0 on the line `pb`, as that key does while it is down, and turns the border red.
 */
function keyWaitPrg([pa, pb]: readonly [number, number]): number[] {
  return [...KEY_WAIT_START, PORT_LINES ^ (1 << pa), ...KEY_WAIT_POLL, 1 << pb, ...KEY_WAIT_END];
}
/**
 * The key-release program's middle, after the key-wait program's loop: `BNE` back to `LDA $DC01`, the border red,
 * then `LDA $DC01` and `AND #`, whose value `keyReleasePrg` gives.
 */
const KEY_RELEASE_READ = [0xd0, 0xf9, 0xa9, 0x02, 0x8d, 0x20, 0xd0, 0xad, 0x01, 0xdc, 0x29];
/** Its end: `BEQ` back to that `LDA $DC01`, then the border blue and a `JMP` to itself. */
const KEY_RELEASE_END = [0xf0, 0xf9, 0xa9, 0x06, 0x8d, 0x20, 0xd0, 0x4c, 0x3a, 0x08];

/**
 * The key-release program for the key at `[pa, pb]`: it waits for the key as the key-wait program does and turns the
 * border red, then loops until port B reads 1 again on the line `pb`, as it does once the key is up, and turns the
 * border blue.
 */
function keyReleasePrg([pa, pb]: readonly [number, number]): number[] {
  return [
    ...KEY_WAIT_START,
    PORT_LINES ^ (1 << pa),
    ...KEY_WAIT_POLL,
    1 << pb,
    ...KEY_RELEASE_READ,
    1 << pb,
    ...KEY_RELEASE_END,
  ];
}
/** A KERNAL image of this many bytes is refused. */
const SHORT_KERNAL_BYTES = 100;
/** A PRG of this many bytes is refused: it needs a load address and a byte. */
const SHORT_PRG_BYTES = 2;
/**
 * The frames the machine must run past the count read once the page is hidden: half a second of a PAL machine, more
 * than it runs between the count and a pause that the page would send as it hides.
 */
const FRAMES_WHILE_HIDDEN = 25;
/** How long a machine started in a hidden page is given to run and then take the pause that follows the run. */
const HIDDEN_START_MS = 1_000;
/** How long the frames of a paused machine are watched: a running machine passes `FRAMES_WHILE_HIDDEN` in half of it. */
const HIDDEN_WATCH_MS = 1_000;
/** The frames the machine must run past the count read as a profile is put in use: half a second of a PAL machine. */
const FRAMES_AFTER_SWITCH = 25;
/**
 * The frames the machine runs before a test selects the profile that holds the three images again: two seconds of a PAL
 * machine, so the count a restart starts again from zero stays below it for longer than the page shows a count.
 */
const FRAMES_BEFORE_SWITCH = 100;
const HIDE =
  "Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); " +
  "document.dispatchEvent(new Event('visibilitychange'));";
const SHOW =
  "Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); " +
  "document.dispatchEvent(new Event('visibilitychange'));";
/** The frames the machine must run on the audio clock past the count read: half a second of a PAL machine. */
const FRAMES_ON_AUDIO = 25;
/** The errors of an audio processor that does not load, and of an AudioContext that does not resume or suspend. */
const NO_WORKLET_ERROR = 'the audio processor cannot be loaded';
const NO_RESUME_ERROR = 'the AudioContext cannot be resumed';
const NO_SUSPEND_ERROR = 'the AudioContext cannot be suspended';
/** Refuses each AudioWorklet module with NO_WORKLET_ERROR, as a browser that cannot load the processor does. */
const NO_WORKLET = `AudioWorklet.prototype.addModule = () => Promise.reject(new Error('${NO_WORKLET_ERROR}'));`;
/** Refuses the first AudioWorklet module with NO_WORKLET_ERROR, and loads each later one as before. */
const NO_WORKLET_ONCE =
  '{ const addModuleBefore = AudioWorklet.prototype.addModule; let refused = false; ' +
  'AudioWorklet.prototype.addModule = function (...args) { ' +
  'if (refused) { return addModuleBefore.apply(this, args); } ' +
  `refused = true; return Promise.reject(new Error('${NO_WORKLET_ERROR}')); }; }`;
/** Has every AudioContext refuse to resume with NO_RESUME_ERROR. */
const NO_RESUME = `AudioContext.prototype.resume = () => Promise.reject(new Error('${NO_RESUME_ERROR}'));`;
/** Has every AudioContext refuse to suspend with NO_SUSPEND_ERROR. */
const NO_SUSPEND = `AudioContext.prototype.suspend = () => Promise.reject(new Error('${NO_SUSPEND_ERROR}'));`;
/** The errors of an AudioWorkletNode that cannot be made and of an AudioContext that does not close. */
const NO_NODE_ERROR = 'the AudioWorkletNode cannot be made';
const NO_CLOSE_ERROR = 'the AudioContext cannot be closed';
/** Has every AudioWorkletNode throw NO_NODE_ERROR as it is made. */
const NO_NODE = `globalThis.AudioWorkletNode = class { constructor() { throw new Error('${NO_NODE_ERROR}'); } };`;
/** Has every AudioContext refuse to close with NO_CLOSE_ERROR. */
const NO_CLOSE = `AudioContext.prototype.close = () => Promise.reject(new Error('${NO_CLOSE_ERROR}'));`;
/** Keeps in `audioContexts` each AudioContext the page makes. */
const RECORD_CONTEXTS =
  'globalThis.audioContexts = []; globalThis.AudioContext = class extends AudioContext { ' +
  'constructor(...args) { super(...args); globalThis.audioContexts.push(this); } };';
/** The state of each AudioContext the page made, which RECORD_CONTEXTS keeps. */
const CONTEXT_STATES = 'globalThis.audioContexts.map((made) => made.state)';
/** A rate below SID_RATE_MIN, which the Worker refuses for the SID. */
const REFUSED_RATE = 1;
/** Sends each `audioClock` the page posts to the Worker with REFUSED_RATE as its rate. */
const REFUSE_AUDIO_CLOCK =
  'const postClock = Worker.prototype.postMessage; ' +
  'Worker.prototype.postMessage = function (message, ...rest) { ' +
  `const sent = message.type === 'audioClock' ? { ...message, sampleRate: ${REFUSED_RATE} } : message; ` +
  'return postClock.call(this, sent, ...rest); };';
/** Keeps in `audioTargets` the setting of each `audioTarget` the page posts to the Worker. */
const RECORD_AUDIO_TARGETS =
  'globalThis.audioTargets = []; const postTarget = Worker.prototype.postMessage; ' +
  'Worker.prototype.postMessage = function (message, ...rest) { ' +
  "if (message.type === 'audioTarget') { globalThis.audioTargets.push(message.ms); } " +
  'return postTarget.call(this, message, ...rest); };';
const LAST_AUDIO_TARGET = 'globalThis.audioTargets.at(-1)';
const LATENCY_TEXT = "document.getElementById('latency-label').textContent";
const SOUND_CHECKED = "document.getElementById('sound').checked";
/** The rate the page's AudioContext runs at in the tests of the transfer path's least latency, whatever the device. */
const CONTEXT_RATE = 44_100;
/** The least latency at CONTEXT_RATE: the time of two `audio` messages, rounded up to a millisecond (ADR-1049). */
const TRANSFER_LEAST_MS = 24;
/** Has each AudioContext the page makes run at CONTEXT_RATE. */
const CONTEXT_AT_RATE =
  'globalThis.AudioContext = class extends AudioContext { ' +
  `constructor() { super({ sampleRate: ${CONTEXT_RATE} }); } };`;
/**
 * Holds back the Worker's answer to each `power` command the page sends while `holdingPower` is true, until
 * `RELEASE_POWER` hands the answers on, so that a test can hide the page while a restart waits for its power-on.
 */
const HOLD_POWER_ANSWERS =
  'globalThis.holdingPower = false; globalThis.heldPowerAnswers = []; const held = new Set(); ' +
  'const post = Worker.prototype.postMessage; ' +
  'Worker.prototype.postMessage = function (message, ...rest) { ' +
  "if (globalThis.holdingPower && message.type === 'power') { held.add(message.requestId); } " +
  'return post.call(this, message, ...rest); }; ' +
  "const onmessage = Object.getOwnPropertyDescriptor(Worker.prototype, 'onmessage'); " +
  "Object.defineProperty(Worker.prototype, 'onmessage', { configurable: true, " +
  'get() { return onmessage.get.call(this); }, ' +
  'set(handler) { onmessage.set.call(this, (event) => { ' +
  "if (event.data.type === 'ok' && held.has(event.data.requestId)) { " +
  'globalThis.heldPowerAnswers.push(() => handler(event)); } else { handler(event); } }); } });';
const HOLD_POWER = 'globalThis.holdingPower = true;';
const POWER_HELD = 'globalThis.heldPowerAnswers.length > 0';
const RELEASE_POWER =
  'globalThis.holdingPower = false; for (const deliver of globalThis.heldPowerAnswers.splice(0)) { deliver(); }';
/** Counts in `powerOns` each `power` command that turns the machine on, as the page sends it to the Worker. */
const COUNT_POWER_ONS =
  'globalThis.powerOns = 0; const postToWorker = Worker.prototype.postMessage; ' +
  'Worker.prototype.postMessage = function (message, ...rest) { ' +
  "if (message.type === 'power' && message.on) { globalThis.powerOns++; } " +
  'return postToWorker.call(this, message, ...rest); };';
const POWER_ONS = 'globalThis.powerOns';
/**
 * Holds back the browser's answer to the page's request for persistent storage until `RELEASE_PERSIST` hands it on,
 * as a browser that asks the user waits for the user's answer.
 */
const HOLD_PERSIST =
  'globalThis.releasePersist = () => {}; const persist = StorageManager.prototype.persist; ' +
  'StorageManager.prototype.persist = function () { ' +
  'return new Promise((resolve) => { globalThis.releasePersist = () => resolve(persist.call(this)); }); };';
const RELEASE_PERSIST = 'globalThis.releasePersist();';
/**
 * How long the page is watched for another power-on once `RELEASE_PERSIST` hands on the browser's answer to its request
 * for persistent storage. A restart that the answer releases, as one would were `RomManager.add` to wait for it, still
 * has to read the index and the three images under the ROM manager's lock and have the Worker take the images before
 * it posts the `power` command that `powerOns` counts: reads of the page's storage and one answer of the Worker, with
 * no timer of its own and no wait for the user, the work the restart that ran the machine did before the test saw it
 * running. The page offers no signal that no restart is left to boot, so the test waits out this window.
 */
const POWER_WATCH_MS = 1_000;
const NO_WEBASSEMBLY = 'delete globalThis.WebAssembly;';
/** Leaves every canvas without a WebGL2 context, as a browser without WebGL2 does. */
const NO_WEBGL2 =
  'const getContext = HTMLCanvasElement.prototype.getContext; ' +
  'HTMLCanvasElement.prototype.getContext = function (type, ...rest) { ' +
  "return type === 'webgl2' ? null : getContext.call(this, type, ...rest); };";
const SCREEN_SIZE = "[document.getElementById('screen').width, document.getElementById('screen').height]";
/** The text the page shows below the screen, which the screen names as its description. */
const LEAVE_SCREEN_TEXT =
  "While the screen has the focus, it types the keys on the C64's keyboard; Shift+Tab moves the focus off it.";
/** The text of the element the screen names as its description, or null where it names none. */
const SCREEN_DESCRIPTION =
  "document.getElementById(document.getElementById('screen').getAttribute('aria-describedby'))?.textContent ?? null";
/** The text of the label of the element that has the focus, or null where it sits in no label. */
const FOCUSED_LABEL = "document.activeElement?.closest('label')?.textContent ?? null";
/** Leaves the page without the origin private file system and IndexedDB, as a browser that keeps nothing. */
const NO_STORAGE =
  'delete StorageManager.prototype.getDirectory; ' +
  "Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: undefined });";
/**
 * Writes an index file that holds no JSON where the ROM manager keeps its index in the origin private file system, the
 * file `index.json` of the folder `roms`, as `INDEX_FILE` and `ROM_FOLDER` of `browser-store.ts` name them.
 */
const WRITE_INDEX_NOT_JSON =
  "navigator.storage.getDirectory().then((root) => root.getDirectoryHandle('roms', { create: true }))" +
  ".then((folder) => folder.getFileHandle('index.json', { create: true })).then((file) => file.createWritable())" +
  ".then(async (writable) => { await writable.write('not JSON'); await writable.close(); })";
/** The SHA-1 and the CRC32 of a KERNAL image of zeros, which matches no known dump. */
const ZEROS_SHA1 = createHash('sha1').update(new Uint8Array(ROM_SIZES.kernal)).digest('hex');
const ZEROS_CRC32 = zlibCrc32(new Uint8Array(ROM_SIZES.kernal)).toString(16).padStart(8, '0');
/** The name a test gives the profile in use, and a name of blanks alone, which the ROM manager refuses. */
const PROFILE_NAME = 'Commodore';
const BLANK_NAME = '   ';
/** The brand's typeface for the page's text, as `css/fonts.css` names it. */
const BRAND_FONT = 'Instrument Sans Variable';
/** Loads the brand's typeface for the page's title and returns the family and status of each face it loaded. */
const LOAD_BRAND_FONT =
  `document.fonts.load('600 40px "${BRAND_FONT}"', 'NCode C64')` +
  ".then((faces) => faces.map((face) => [face.family.replaceAll('\"', ''), face.status]))";
const TITLE_FONT = "getComputedStyle(document.querySelector('h1')).fontFamily";
const BODY_BACKGROUND = 'getComputedStyle(document.body).backgroundColor';
/** The brand's page colour, `background.default` of `mui/instrument.json`, in the light and the dark scheme. */
const LIGHT_PAGE = 'rgb(233, 233, 228)';
const DARK_PAGE = 'rgb(10, 10, 8)';
/** The page is built and run only where the SID module is, which its build carries, or where CI requires it. */
const SID_MODULE_ABSENT = SID_MODULE === undefined && !REQUIRE_SID_MODULE;
/** The name the build's output gives the SID module's asset. */
const SID_MODULE_NAME = 'sid.wasm';
/** The licence texts of the wasi-sdk's libraries that the SID module links in, from the repository's root. */
const SID_LIBRARY_LICENSES = [
  'packages/sid-wasm/vendor/wasi-sdk-licenses/musl-COPYRIGHT',
  'packages/sid-wasm/vendor/wasi-sdk-licenses/cloudlibc-LICENSE',
  'packages/sid-wasm/vendor/wasi-sdk-licenses/libcxx-LICENSE.TXT',
  'packages/sid-wasm/vendor/wasi-sdk-licenses/libcxxabi-LICENSE.TXT',
];
const HTTP_NOT_FOUND = 404;

/** The page's script that answers each fetch of a `.wasm` file the page makes with `response`, a `Response`. */
function answerWasm(response: string): string {
  return (
    'const fetchFirst = globalThis.fetch; ' +
    "globalThis.fetch = (input, ...rest) => String(input).endsWith('.wasm') " +
    `? Promise.resolve(${response}) : fetchFirst(input, ...rest);`
  );
}

/** Answers each fetch of a `.wasm` file the page makes with HTTP 404, as an origin that lacks the SID module does. */
const NO_SID_MODULE = answerWasm(`new Response('not found', { status: ${HTTP_NOT_FOUND} })`);
/** Answers each fetch of a `.wasm` file the page makes with text, which is no WebAssembly module and cannot compile. */
const NOT_A_SID_MODULE = answerWasm("new Response('not a module')");
/** How the compiler's error starts, which the page shows as it is: Chromium's words after it vary with its version. */
const COMPILE_ERROR = /^WebAssembly\.compile\(\): \S/;

/** The script that fetches `url` and says whether `WebAssembly.validate` accepts the bytes it answers. */
function validateFetched(url: string): string {
  return `fetch('${url}').then((response) => response.arrayBuffer()).then((bytes) => WebAssembly.validate(bytes))`;
}

/** The file the build's output names for the SID module, or `undefined` where the output holds none. */
function builtSidModule(built: Awaited<ReturnType<typeof build>>): string | undefined {
  for (const bundle of Array.isArray(built) ? built : [built]) {
    if ('output' in bundle) {
      const asset = bundle.output.find((file) => file.type === 'asset' && file.names.includes(SID_MODULE_NAME));
      if (asset !== undefined) {
        return asset.fileName;
      }
    }
  }
  return undefined;
}

interface OpenRoms {
  kernal: Uint8Array;
  basic: Uint8Array;
  chargen: Uint8Array;
}

/** A device pixel of the screen canvas, from its bottom left as `readPixels` counts, in the top border's middle. */
function borderPixel(canvasWidth: number, canvasHeight: number): { x: number; y: number } {
  const window = visibleWindow(MODEL_6569);
  const rect = letterbox(canvasWidth, canvasHeight, window.width, window.height, pixelAspect(MODEL_6569));
  const line = Math.floor((VICE_WINDOW_FIRST_LINE - window.top) / 2);
  const y = rect.y + Math.floor((rect.height * line) / window.height);
  return { x: rect.x + Math.floor(rect.width / 2), y: canvasHeight - 1 - y };
}

/**
 * The page's script that reads one pixel of the screen in each animation frame, after the presenter has drawn it,
 * until it is `want` or `BORDER_WAIT_MS` pass, and returns the last pixel read as 0xRRGGBB.
 */
function readPixelUntil(x: number, y: number, want: number): string {
  return `(async () => {
    const gl = document.getElementById('screen').getContext('webgl2');
    const until = performance.now() + ${BORDER_WAIT_MS};
    let rgb = -1;
    while (rgb !== ${want} && performance.now() < until) {
      rgb = await new Promise((resolve) => requestAnimationFrame(() => {
        const pixel = new Uint8Array(4);
        gl.readPixels(${x}, ${y}, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        resolve((pixel[0] << 16) | (pixel[1] << 8) | pixel[2]);
      }));
    }
    return rgb;
  })()`;
}

describe('the page in Chromium', () => {
  let browser: Browser | string = 'the page was not built';
  let site = '';
  let sidModuleFile: string | undefined;

  beforeAll(async () => {
    if (SID_MODULE_ABSENT) {
      browser = 'the SID module is not built: run node tools/fetch-toolchains.mjs, then node tools/build-sid.mjs';
      return;
    }
    site = await mkdtemp(path.join(tmpdir(), 'c64-page-'));
    // Vite takes NODE_ENV from vitest, which sets it to test, and would build React for development.
    const nodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const built = await build({
        root: WEB,
        mode: 'production',
        logLevel: 'silent',
        build: { outDir: site, emptyOutDir: true },
      });
      sidModuleFile = builtSidModule(built);
    } finally {
      if (nodeEnv === undefined) {
        Reflect.deleteProperty(process.env, 'NODE_ENV');
      } else {
        process.env.NODE_ENV = nodeEnv;
      }
    }
    browser = await startChromium();
  }, SITE_TIMEOUT);

  afterAll(async () => {
    if (typeof browser !== 'string') {
      await browser.close();
    }
    if (site !== '') {
      await rm(site, { recursive: true, force: true });
    }
  }, BROWSER_TIMEOUT);

  /**
   * Opens the built page at `address`, the emulator's by default, with `headers` on every response, running
   * `initScript` first where one is given.
   */
  async function open(
    context: TestContext,
    headers: Readonly<Record<string, string>>,
    initScript = '',
    address = '/',
  ): Promise<Page> {
    const started = browser;
    if (typeof started === 'string') {
      return context.skip(started);
    }
    const page = await started.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
    context.onTestFinished(() => page.close());
    if (initScript !== '') {
      await page.addInitScript(initScript);
    }
    await routeBuild(page, site, { ...headers });
    await page.goto(`${ORIGIN}${address}`);
    return page;
  }

  /** Picks the three ROM images once the Worker is ready, which enables their inputs: before, the page drops them. */
  async function chooseRoms(page: Page, roms: OpenRoms): Promise<void> {
    await page.waitForSelector('#rom-kernal:enabled', { state: 'attached', timeout: PAGE_TIMEOUT });
    for (const slot of ROM_SLOTS) {
      await page.setInputFiles(`#rom-${slot}`, {
        name: `${slot}.rom`,
        mimeType: FILE_TYPE,
        buffer: Buffer.from(roms[slot]),
      });
    }
  }

  /** ROM images of zeros, on which the machine runs a loop of BRK: enough for a test that needs no program to run. */
  function zeroRoms(kernalBytes = ROM_SIZES.kernal): OpenRoms {
    return {
      kernal: new Uint8Array(kernalBytes),
      basic: new Uint8Array(ROM_SIZES.basic),
      chargen: new Uint8Array(ROM_SIZES.chargen),
    };
  }

  /** Picks the image of one slot once the Worker is ready. */
  async function chooseRom(page: Page, slot: string, bytes: Uint8Array): Promise<void> {
    await page.waitForSelector(`#rom-${slot}:enabled`, { state: 'attached', timeout: PAGE_TIMEOUT });
    await page.setInputFiles(`#rom-${slot}`, { name: `${slot}.rom`, mimeType: FILE_TYPE, buffer: Buffer.from(bytes) });
  }

  async function chooseProgram(page: Page, bytes: number[]): Promise<void> {
    await page.waitForSelector('#program:enabled', { state: 'attached', timeout: PAGE_TIMEOUT });
    await page.setInputFiles('#program', { name: 'test.prg', mimeType: FILE_TYPE, buffer: Buffer.from(bytes) });
  }

  /** Plays the red-border program on the Open ROMs and returns the border's colour as 0xRRGGBB. */
  async function playRedBorder(page: Page): Promise<number> {
    await chooseRoms(page, readOpenRoms() as OpenRoms);
    await chooseProgram(page, RED_BORDER_PRG);
    const [width, height] = (await page.evaluate(SCREEN_SIZE)) as [number, number];
    const { x, y } = borderPixel(width, height);
    return (await page.evaluate(readPixelUntil(x, y, RED_RGB))) as number;
  }

  /**
   * Plays the program that waits for the key at `position` on the Open ROMs, mapping keys by symbol where `symbolic`
   * is true; once its border is green, holds the host key `code` down on the screen until the border turns red, as it
   * does once the program has read the key, or BORDER_WAIT_MS pass, and returns the border's colour as 0xRRGGBB.
   */
  async function typeOnScreen(
    page: Page,
    position: readonly [number, number],
    code: string,
    symbolic = false,
  ): Promise<number> {
    await chooseRoms(page, readOpenRoms() as OpenRoms);
    if (symbolic) {
      // The ROM panel above the switch changes as it takes each image, and has taken all three once the machine runs.
      await waitForText(page, 'status-run-state', 'running');
      await page.getByLabel('Map keys by symbol').check();
    }
    await chooseProgram(page, keyWaitPrg(position));
    const [width, height] = (await page.evaluate(SCREEN_SIZE)) as [number, number];
    const { x, y } = borderPixel(width, height);
    await page.evaluate(readPixelUntil(x, y, GREEN_RGB));
    await page.focus('#screen');
    await page.keyboard.down(code);
    const border = (await page.evaluate(readPixelUntil(x, y, RED_RGB))) as number;
    await page.keyboard.up(code);
    return border;
  }

  /**
   * Plays the key-release program for the key at `position` on the Open ROMs; once its border is green, taps the host
   * key `code` on the screen, letting it go at once, then waits until the border turns blue, as it does once the
   * program has read the key and then seen it go up, or BORDER_WAIT_MS pass, and returns the border's colour as
   * 0xRRGGBB.
   */
  async function tapOnScreen(page: Page, position: readonly [number, number], code: string): Promise<number> {
    await chooseRoms(page, readOpenRoms() as OpenRoms);
    await chooseProgram(page, keyReleasePrg(position));
    const [width, height] = (await page.evaluate(SCREEN_SIZE)) as [number, number];
    const { x, y } = borderPixel(width, height);
    await page.evaluate(readPixelUntil(x, y, GREEN_RGB));
    await page.focus('#screen');
    await page.keyboard.press(code);
    return (await page.evaluate(readPixelUntil(x, y, BLUE_RGB))) as number;
  }

  async function waitForText(page: Page, id: string, text: string): Promise<void> {
    await page.locator(`#${id}`, { hasText: new RegExp(`^${text}$`) }).waitFor({ timeout: PAGE_TIMEOUT });
  }

  async function frames(page: Page): Promise<number> {
    return Number(await page.locator('#status-frames').textContent());
  }

  /**
   * Runs the machine on the three images of the first profile, then puts in use a second profile that holds only a
   * KERNAL, and waits until the page shows it.
   */
  async function useKernalOnlyProfile(page: Page): Promise<void> {
    await chooseRoms(page, zeroRoms());
    await waitForText(page, 'status-run-state', 'running');
    await page.click('#rom-new-profile');
    await waitForText(page, 'rom-kernal-identity', 'empty');
    await chooseRom(page, 'kernal', zeroRoms().kernal);
    await waitForText(page, 'rom-kernal-identity', 'unknown dump');
  }

  it.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)(
    'plays a .prg on the shared-memory path',
    { timeout: PAGE_TIMEOUT },
    async (context) => {
      const page = await open(context, ISOLATION_HEADERS);
      expect((await playRedBorder(page)).toString(16)).toBe(RED_RGB.toString(16));
    },
  );

  it.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)(
    'plays a .prg on the transfer path',
    { timeout: PAGE_TIMEOUT },
    async (context) => {
      const page = await open(context, {});
      expect((await playRedBorder(page)).toString(16)).toBe(RED_RGB.toString(16));
    },
  );

  it.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)(
    'types a key on the screen into the machine on the shared-memory path',
    { timeout: PAGE_TIMEOUT },
    async (context) => {
      const page = await open(context, ISOLATION_HEADERS);
      expect((await typeOnScreen(page, KEY_MATRIX.A, 'KeyA')).toString(16)).toBe(RED_RGB.toString(16));
    },
  );

  it.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)(
    'types a key on the screen into the machine on the transfer path',
    { timeout: PAGE_TIMEOUT },
    async (context) => {
      const page = await open(context, {});
      expect((await typeOnScreen(page, KEY_MATRIX.A, 'KeyA')).toString(16)).toBe(RED_RGB.toString(16));
    },
  );

  it.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)(
    'reads a key tapped on the screen and then sees it go up on the shared-memory path',
    { timeout: PAGE_TIMEOUT },
    async (context) => {
      const page = await open(context, ISOLATION_HEADERS);
      expect((await tapOnScreen(page, KEY_MATRIX.A, 'KeyA')).toString(16)).toBe(BLUE_RGB.toString(16));
    },
  );

  it.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)(
    'reads a key tapped on the screen and then sees it go up on the transfer path',
    { timeout: PAGE_TIMEOUT },
    async (context) => {
      const page = await open(context, {});
      expect((await tapOnScreen(page, KEY_MATRIX.A, 'KeyA')).toString(16)).toBe(BLUE_RGB.toString(16));
    },
  );

  it.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)(
    'types the key of the symbol a host key types where the page maps keys by symbol',
    { timeout: PAGE_TIMEOUT },
    async (context) => {
      const page = await open(context, ISOLATION_HEADERS);
      expect((await typeOnScreen(page, KEY_MATRIX.EQUALS, 'Equal', true)).toString(16)).toBe(RED_RGB.toString(16));
    },
  );

  it('names below the screen the keys that move the focus off it', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await page.waitForSelector('#rom-kernal:enabled', { state: 'attached', timeout: PAGE_TIMEOUT });
    expect(await page.evaluate(SCREEN_DESCRIPTION)).toBe(LEAVE_SCREEN_TEXT);
  });

  it('moves the focus off the screen to the switch above it with Shift+Tab', {
    timeout: PAGE_TIMEOUT,
  }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await chooseRoms(page, zeroRoms());
    await waitForText(page, 'status-run-state', 'running');
    await page.focus('#screen');
    await page.keyboard.press('Shift+Tab');
    expect(await page.evaluate(FOCUSED_LABEL)).toBe('Map keys by symbol');
  });

  it('names the shared-memory path in the performance panel', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await chooseRoms(page, zeroRoms());
    await waitForText(page, 'status-run-state', 'running');
    expect(await page.locator('#status-path').textContent()).toBe('shared memory');
  });

  it('names the transfer path in the performance panel', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, {});
    await chooseRoms(page, zeroRoms());
    await waitForText(page, 'status-run-state', 'running');
    expect(await page.locator('#status-path').textContent()).toBe('transfer fallback');
  });

  it('says WebAssembly is unavailable where the browser has none', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, NO_WEBASSEMBLY);
    await page.waitForSelector('#webassembly-unavailable');
    expect(await page.locator('#webassembly-unavailable').textContent()).toMatch(/^WebAssembly is unavailable/);
  });

  it('starts no machine where the browser has no WebAssembly', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, NO_WEBASSEMBLY);
    await page.waitForSelector('#webassembly-unavailable');
    expect(await page.locator('#screen').count()).toBe(0);
  });

  it('says shared memory is unavailable on the transfer path', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, {});
    await page.waitForSelector('#rom-kernal:enabled', { state: 'attached' });
    expect(await page.locator('#shared-memory-unavailable').textContent()).toMatch(/^Shared memory is unavailable/);
  });

  it('says nothing of shared memory on the shared-memory path', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await page.waitForSelector('#rom-kernal:enabled', { state: 'attached' });
    expect(await page.locator('#shared-memory-unavailable').count()).toBe(0);
  });

  it('shows the error for a ROM image of the wrong size', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await chooseRoms(page, zeroRoms(SHORT_KERNAL_BYTES));
    await page.waitForSelector('#error');
    expect(await page.locator('#error').textContent()).toBe(
      `KERNAL image is ${SHORT_KERNAL_BYTES} bytes, expected ${ROM_SIZES.kernal}`,
    );
  });

  it('shows the error for a program too short to load', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await chooseRoms(page, zeroRoms());
    await chooseProgram(page, new Array<number>(SHORT_PRG_BYTES).fill(0));
    await page.waitForSelector('#error');
    expect(await page.locator('#error').textContent()).toBe(`a PRG needs at least 3 bytes, got ${SHORT_PRG_BYTES}`);
  });

  it('pauses the machine while the page is hidden', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await chooseRoms(page, zeroRoms());
    await waitForText(page, 'status-run-state', 'running');
    await page.evaluate(HIDE);
    await waitForText(page, 'status-run-state', 'paused');
    expect(await page.locator('#status-run-state').textContent()).toBe('paused');
  });

  it('runs the machine again once the page is shown', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await chooseRoms(page, zeroRoms());
    await waitForText(page, 'status-run-state', 'running');
    await page.evaluate(HIDE);
    await waitForText(page, 'status-run-state', 'paused');
    await page.evaluate(SHOW);
    await waitForText(page, 'status-run-state', 'running');
    expect(await page.locator('#status-run-state').textContent()).toBe('running');
  });

  it('keeps the machine paused where the page hides while a chosen image powers it on', {
    timeout: PAGE_TIMEOUT,
  }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, HOLD_POWER_ANSWERS);
    await chooseRoms(page, zeroRoms());
    await waitForText(page, 'status-run-state', 'running');
    await page.reload();
    await waitForText(page, 'status-run-state', 'running');
    await page.evaluate(HOLD_POWER);
    await chooseRom(page, 'kernal', zeroRoms().kernal);
    await page.waitForFunction(POWER_HELD, undefined, { timeout: PAGE_TIMEOUT });
    await page.evaluate(HIDE);
    await waitForText(page, 'status-run-state', 'paused');
    await page.evaluate(RELEASE_POWER);
    await page.waitForTimeout(HIDDEN_WATCH_MS);
    expect(await page.locator('#status-run-state').textContent(), 'a restart runs the machine the page paused').toBe(
      'paused',
    );
  });

  it('keeps the machine running while hidden where the setting says so', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await chooseRoms(page, zeroRoms());
    await waitForText(page, 'status-run-state', 'running');
    await page.getByLabel('Keep running while the tab is hidden').check();
    await page.evaluate(HIDE);
    const hidden = await frames(page);
    await expect.poll(() => frames(page), { timeout: PAGE_TIMEOUT }).toBeGreaterThan(hidden + FRAMES_WHILE_HIDDEN);
  });

  it('keeps a machine started in a hidden page paused', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, HIDE);
    await chooseRoms(page, zeroRoms());
    await waitForText(page, 'status-run-state', 'paused');
    await page.waitForTimeout(HIDDEN_START_MS);
    const paused = await frames(page);
    await page.waitForTimeout(HIDDEN_WATCH_MS);
    expect(await frames(page)).toBe(paused);
  });

  it('runs a machine started in a hidden page once the page is shown', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, HIDE);
    await chooseRoms(page, zeroRoms());
    await waitForText(page, 'status-run-state', 'paused');
    await page.waitForTimeout(HIDDEN_START_MS);
    const paused = await frames(page);
    await page.evaluate(SHOW);
    await expect.poll(() => frames(page), { timeout: PAGE_TIMEOUT }).toBeGreaterThan(paused + FRAMES_WHILE_HIDDEN);
  });

  /** The Sound switch, whose label the slider's `Audio latency` does not share. */
  const soundSwitch = (page: Page): Locator => page.getByLabel('Sound', { exact: true });

  /** Runs the machine on ROM images of zeros, switches the sound on and waits until the audio clock paces it. */
  async function soundOn(page: Page): Promise<void> {
    await chooseRoms(page, zeroRoms());
    await waitForText(page, 'status-run-state', 'running');
    await soundSwitch(page).check();
    await waitForText(page, 'status-pacer', 'audio clock');
  }

  /**
   * Runs the machine on ROM images of zeros, clicks the sound switch and waits for the error the page shows: a click,
   * since `check` requires the switch to stay on, which it does not where the processor does not load.
   */
  async function soundRefused(page: Page): Promise<void> {
    await chooseRoms(page, zeroRoms());
    await waitForText(page, 'status-run-state', 'running');
    await soundSwitch(page).click();
    await page.waitForSelector('#error', { timeout: PAGE_TIMEOUT });
  }

  /** Switches the sound on, then clicks it off, and waits for the error of a suspend the AudioContext refuses. */
  async function soundOffRefused(page: Page): Promise<void> {
    await soundOn(page);
    await soundSwitch(page).click();
    await page.waitForSelector('#error', { timeout: PAGE_TIMEOUT });
  }

  /** Switches the sound on and off, clicks it on again, and waits for the error of a resume the context refuses. */
  async function soundOnAgainRefused(page: Page): Promise<void> {
    await soundOn(page);
    await soundSwitch(page).uncheck();
    await waitForText(page, 'status-pacer', 'timer');
    await page.evaluate(NO_RESUME);
    await soundSwitch(page).click();
    await page.waitForSelector('#error', { timeout: PAGE_TIMEOUT });
  }

  /** Presses `key` on the latency slider, which moves its setting. */
  async function pressOnSlider(page: Page, key: string): Promise<void> {
    await page.getByRole('slider').focus();
    await page.keyboard.press(key);
  }

  /** Waits until the page shows the latency setting `ms` in its label. */
  async function expectLatency(page: Page, ms: number): Promise<void> {
    await expect.poll(() => page.evaluate(LATENCY_TEXT), { timeout: PAGE_TIMEOUT }).toBe(`Audio latency: ${ms} ms`);
  }

  /** Moves the latency slider one step up from its setting. */
  const raiseLatency = (page: Page): Promise<void> => pressOnSlider(page, 'ArrowRight');

  /** Moves the latency slider to its least setting. */
  const lowerLatency = (page: Page): Promise<void> => pressOnSlider(page, 'Home');

  it('paces the machine by the audio clock once the sound is on', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, WORKLET_THROUGH_FETCH);
    await soundOn(page);
    expect(await page.locator('#status-pacer').textContent()).toBe('audio clock');
  });

  it('paces the machine by the audio clock on the transfer path once the sound is on', {
    timeout: PAGE_TIMEOUT,
  }, async (context) => {
    const page = await open(context, {}, WORKLET_THROUGH_FETCH);
    await soundOn(page);
    expect(await page.locator('#status-pacer').textContent()).toBe('audio clock');
  });

  it('runs the machine on the audio clock', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, WORKLET_THROUGH_FETCH);
    await soundOn(page);
    const paced = await frames(page);
    await expect.poll(() => frames(page), { timeout: PAGE_TIMEOUT }).toBeGreaterThan(paced + FRAMES_ON_AUDIO);
  });

  it('runs the machine on the audio clock on the transfer path', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, {}, WORKLET_THROUGH_FETCH);
    await soundOn(page);
    const paced = await frames(page);
    await expect.poll(() => frames(page), { timeout: PAGE_TIMEOUT }).toBeGreaterThan(paced + FRAMES_ON_AUDIO);
  });

  it('paces the machine by the timer once the sound is off again', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, WORKLET_THROUGH_FETCH);
    await soundOn(page);
    await soundSwitch(page).uncheck();
    await waitForText(page, 'status-pacer', 'timer');
    expect(await page.locator('#status-pacer').textContent()).toBe('timer');
  });

  it('paces the machine by the timer on the transfer path once the sound is off again', {
    timeout: PAGE_TIMEOUT,
  }, async (context) => {
    const page = await open(context, {}, WORKLET_THROUGH_FETCH);
    await soundOn(page);
    await soundSwitch(page).uncheck();
    await waitForText(page, 'status-pacer', 'timer');
    expect(await page.locator('#status-pacer').textContent()).toBe('timer');
  });

  it('paces the machine by the audio clock once the sound is on again', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, WORKLET_THROUGH_FETCH);
    await soundOn(page);
    await soundSwitch(page).uncheck();
    await waitForText(page, 'status-pacer', 'timer');
    await soundSwitch(page).check();
    await waitForText(page, 'status-pacer', 'audio clock');
    expect(await page.locator('#status-pacer').textContent()).toBe('audio clock');
  });

  it('runs the machine on the audio clock again once a hidden page is shown', {
    timeout: PAGE_TIMEOUT,
  }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, WORKLET_THROUGH_FETCH);
    await soundOn(page);
    await page.evaluate(HIDE);
    await waitForText(page, 'status-pacer', 'timer');
    await page.evaluate(SHOW);
    await waitForText(page, 'status-pacer', 'audio clock');
    const shown = await frames(page);
    await expect.poll(() => frames(page), { timeout: PAGE_TIMEOUT }).toBeGreaterThan(shown + FRAMES_ON_AUDIO);
  });

  it('shows the error where the audio processor does not load', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, NO_WORKLET);
    await soundRefused(page);
    expect(await page.locator('#error').textContent()).toBe(NO_WORKLET_ERROR);
  });

  it('switches the sound off where the audio processor does not load', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, NO_WORKLET);
    await soundRefused(page);
    expect(await page.evaluate(SOUND_CHECKED)).toBe(false);
  });

  it('shows the error where the AudioWorkletNode cannot be made', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, `${WORKLET_THROUGH_FETCH} ${NO_NODE}`);
    await soundRefused(page);
    expect(await page.locator('#error').textContent()).toBe(NO_NODE_ERROR);
  });

  it('switches the sound off where the AudioWorkletNode cannot be made', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, `${WORKLET_THROUGH_FETCH} ${NO_NODE}`);
    await soundRefused(page);
    expect(await page.evaluate(SOUND_CHECKED)).toBe(false);
  });

  it('closes the AudioContext where the AudioWorkletNode cannot be made', {
    timeout: PAGE_TIMEOUT,
  }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, `${WORKLET_THROUGH_FETCH} ${RECORD_CONTEXTS} ${NO_NODE}`);
    await soundRefused(page);
    expect(await page.evaluate(CONTEXT_STATES)).toEqual(['closed']);
  });

  it('shows the error of an audio processor that does not load where the AudioContext does not close', {
    timeout: PAGE_TIMEOUT,
  }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, `${NO_WORKLET} ${NO_CLOSE}`);
    await soundRefused(page);
    expect(await page.locator('#error').textContent()).toBe(NO_WORKLET_ERROR);
  });

  it('shows the error where the AudioContext does not resume', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, `${WORKLET_THROUGH_FETCH} ${NO_RESUME}`);
    await soundRefused(page);
    expect(await page.locator('#error').textContent()).toBe(NO_RESUME_ERROR);
  });

  it('starts the sound at the next click after the audio processor did not load', {
    timeout: PAGE_TIMEOUT,
  }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, `${WORKLET_THROUGH_FETCH} ${NO_WORKLET_ONCE}`);
    await soundRefused(page);
    await soundSwitch(page).check();
    await waitForText(page, 'status-pacer', 'audio clock');
    expect(await page.locator('#status-pacer').textContent()).toBe('audio clock');
  });

  it('shows the error where the AudioContext does not suspend', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, `${WORKLET_THROUGH_FETCH} ${NO_SUSPEND}`);
    await soundOffRefused(page);
    expect(await page.locator('#error').textContent()).toBe(NO_SUSPEND_ERROR);
  });

  it('keeps the sound on where the AudioContext does not suspend', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, `${WORKLET_THROUGH_FETCH} ${NO_SUSPEND}`);
    await soundOffRefused(page);
    expect(await page.evaluate(SOUND_CHECKED)).toBe(true);
  });

  it('switches the sound off where the AudioContext does not resume after a stop', {
    timeout: PAGE_TIMEOUT,
  }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, WORKLET_THROUGH_FETCH);
    await soundOnAgainRefused(page);
    expect(await page.evaluate(SOUND_CHECKED)).toBe(false);
  });

  it('shows the error where the AudioContext does not resume after a stop', {
    timeout: PAGE_TIMEOUT,
  }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, WORKLET_THROUGH_FETCH);
    await soundOnAgainRefused(page);
    expect(await page.locator('#error').textContent()).toBe(NO_RESUME_ERROR);
  });

  it('shows the error where the Worker refuses the audio clock', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, `${WORKLET_THROUGH_FETCH} ${REFUSE_AUDIO_CLOCK}`);
    await soundRefused(page);
    expect(await page.locator('#error').textContent()).toBe(
      `audioClock needs sampleRate from ${SID_RATE_MIN} to ${SID_RATE_MAX} hertz for the SID`,
    );
  });

  it('shows the latency of the shared-memory path', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await page.waitForSelector('#rom-kernal:enabled', { state: 'attached', timeout: PAGE_TIMEOUT });
    expect(await page.evaluate(LATENCY_TEXT)).toBe(`Audio latency: ${AUDIO_TARGET_DEFAULT_MS} ms`);
  });

  it('shows the latency of the transfer path', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, {});
    await page.waitForSelector('#rom-kernal:enabled', { state: 'attached', timeout: PAGE_TIMEOUT });
    expect(await page.evaluate(LATENCY_TEXT)).toBe(`Audio latency: ${AUDIO_TARGET_TRANSFER_MS} ms`);
  });

  it('shows the latency its slider sets before the sound is on', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await page.waitForSelector('#rom-kernal:enabled', { state: 'attached', timeout: PAGE_TIMEOUT });
    await raiseLatency(page);
    await expectLatency(page, AUDIO_TARGET_DEFAULT_MS + LATENCY_STEP_MS);
  });

  it('sends the latency its slider set before the sound was on to the Worker with the start', {
    timeout: PAGE_TIMEOUT,
  }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, `${WORKLET_THROUGH_FETCH} ${RECORD_AUDIO_TARGETS}`);
    await page.waitForSelector('#rom-kernal:enabled', { state: 'attached', timeout: PAGE_TIMEOUT });
    await raiseLatency(page);
    await soundOn(page);
    expect(await page.evaluate(LAST_AUDIO_TARGET)).toBe(AUDIO_TARGET_DEFAULT_MS + LATENCY_STEP_MS);
  });

  it('holds the latency its slider set before the sound was on to the least of the transfer path', {
    timeout: PAGE_TIMEOUT,
  }, async (context) => {
    const page = await open(context, {}, `${WORKLET_THROUGH_FETCH} ${CONTEXT_AT_RATE}`);
    await page.waitForSelector('#rom-kernal:enabled', { state: 'attached', timeout: PAGE_TIMEOUT });
    await lowerLatency(page);
    await waitForText(page, 'latency-label', `Audio latency: ${AUDIO_TARGET_MIN_MS} ms`);
    await soundOn(page);
    await expectLatency(page, TRANSFER_LEAST_MS);
  });

  it('holds the latency its slider sets while the sound is on to the least of the transfer path', {
    timeout: PAGE_TIMEOUT,
  }, async (context) => {
    const page = await open(context, {}, `${WORKLET_THROUGH_FETCH} ${CONTEXT_AT_RATE}`);
    await soundOn(page);
    await lowerLatency(page);
    await expectLatency(page, TRANSFER_LEAST_MS);
  });

  it('shows the latency its slider sets while the sound is on', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, WORKLET_THROUGH_FETCH);
    await soundOn(page);
    await raiseLatency(page);
    await expectLatency(page, AUDIO_TARGET_DEFAULT_MS + LATENCY_STEP_MS);
  });

  it('sends the latency its slider sets to the Worker while the sound is on', {
    timeout: PAGE_TIMEOUT,
  }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, `${WORKLET_THROUGH_FETCH} ${RECORD_AUDIO_TARGETS}`);
    await soundOn(page);
    await raiseLatency(page);
    await expect
      .poll(() => page.evaluate(LAST_AUDIO_TARGET), { timeout: PAGE_TIMEOUT })
      .toBe(AUDIO_TARGET_DEFAULT_MS + LATENCY_STEP_MS);
  });

  it('shows the error where the canvas has no WebGL2 context', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, NO_WEBGL2);
    await page.waitForSelector('#error');
    expect(await page.locator('#error').textContent()).toBe('the canvas has no WebGL2 context');
  });

  it("sets the page's title in the brand's typeface", { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await page.waitForSelector('h1');
    const family = (await page.evaluate(TITLE_FONT)) as string;
    expect(family.split(', ')[0]).toBe(`"${BRAND_FONT}"`);
  });

  it("loads the brand's typeface from the page's own origin", { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await page.waitForSelector('h1');
    expect(await page.evaluate(LOAD_BRAND_FONT)).toEqual([[BRAND_FONT, 'loaded']]);
  });

  it("draws the page on the brand's page colour", { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await page.waitForSelector('h1');
    expect(await page.evaluate(BODY_BACKGROUND)).toBe(LIGHT_PAGE);
  });

  it("draws the page on the brand's dark page colour where the system is dark", {
    timeout: PAGE_TIMEOUT,
  }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await page.waitForSelector('h1');
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(() => page.evaluate(BODY_BACKGROUND), { timeout: PAGE_TIMEOUT }).toBe(DARK_PAGE);
  });

  it.skipIf(SID_MODULE_ABSENT)('ships the licence of each brand font beside the fonts', async () => {
    const read = (folder: string) =>
      Promise.all(FONT_LICENSES.map((name) => readFile(path.join(folder, name), 'utf8')));
    expect(await read(path.join(site, FONT_FOLDER))).toEqual(await read(path.join(WEB, 'vendor', 'brand', 'fonts')));
  });

  it.skipIf(SID_MODULE_ABSENT)('writes licenses.txt into the build', async () => {
    expect(await readFile(path.join(site, LICENSES_FILE), 'utf8')).toBe(await licensesText());
  });

  it.skipIf(SID_MODULE_ABSENT)("carries the licence texts of the SID module's libraries in licenses.txt", async () => {
    const built = await readFile(path.join(site, LICENSES_FILE), 'utf8');
    const texts = await Promise.all(
      SID_LIBRARY_LICENSES.map(async (file) => [file, await readFile(path.join(ROOT, file), 'utf8')] as const),
    );
    expect(texts.filter(([, text]) => !built.includes(text)).map(([file]) => file)).toEqual([]);
  });

  it('links the About page from the emulator', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    expect(await page.locator('#about').getAttribute('href')).toBe('/about/');
  });

  it('links the source at the commit the build was made from', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, '', ABOUT_PAGE);
    expect(await page.locator('#source').getAttribute('href')).toBe(
      `https://github.com/NCodeGroup/c64/tree/${sourceCommit()}`,
    );
  });

  it('names the commit the build was made from on the About page', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, '', ABOUT_PAGE);
    expect(await page.locator('#commit').textContent()).toBe(sourceCommit());
  });

  it('links licenses.txt from the About page', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, '', ABOUT_PAGE);
    expect(await page.locator('#licenses').getAttribute('href')).toBe(`/${LICENSES_FILE}`);
  });

  it("links the bundled packages' licences from the About page", { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, '', ABOUT_PAGE);
    expect(await page.locator('#third-party-licenses').getAttribute('href')).toBe(`/${LICENSE_FILE}`);
  });

  it('keeps running while hidden where the setting was on at the start', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    // The ROM panel appears above the switch once the Worker and the ROM manager are ready and moves it down, so a
    // click that it lands in would let go of the mouse on another element and leave the switch as it was.
    await page.waitForSelector('#rom-kernal:enabled', { state: 'attached', timeout: PAGE_TIMEOUT });
    await page.getByLabel('Keep running while the tab is hidden').check();
    await chooseRoms(page, zeroRoms());
    await waitForText(page, 'status-run-state', 'running');
    await page.evaluate(HIDE);
    const hidden = await frames(page);
    await expect.poll(() => frames(page), { timeout: PAGE_TIMEOUT }).toBeGreaterThan(hidden + FRAMES_WHILE_HIDDEN);
  });

  it('runs the machine on the stored ROM images after a reload', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await chooseRoms(page, zeroRoms());
    await waitForText(page, 'status-run-state', 'running');
    await page.reload();
    await waitForText(page, 'status-run-state', 'running');
    expect(await page.locator('#status-run-state').textContent()).toBe('running');
  });

  it('shows the error for a stored ROM index it cannot read', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await page.waitForSelector('#rom-kernal:enabled', { state: 'attached', timeout: PAGE_TIMEOUT });
    await page.evaluate(WRITE_INDEX_NOT_JSON);
    await page.reload();
    await page.waitForSelector('#error', { timeout: PAGE_TIMEOUT });
    expect(await page.locator('#error').textContent()).toBe(UNREADABLE_INDEX);
  });

  it('names a chosen image that matches no dump an unknown dump', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await chooseRom(page, 'kernal', zeroRoms().kernal);
    await waitForText(page, 'rom-kernal-identity', 'unknown dump');
    expect(await page.locator('#rom-kernal-identity').textContent()).toBe('unknown dump');
  });

  it('shows the CRC32 of a chosen image', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await chooseRom(page, 'kernal', zeroRoms().kernal);
    await waitForText(page, 'rom-kernal-crc32', ZEROS_CRC32);
    expect(await page.locator('#rom-kernal-crc32').textContent()).toBe(ZEROS_CRC32);
  });

  it('warns about a chosen image that matches no dump', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await chooseRom(page, 'basic', zeroRoms().basic);
    await page.waitForSelector('#rom-warning-unknown-dump-basic', { timeout: PAGE_TIMEOUT });
    expect(await page.locator('#rom-warning-unknown-dump-basic').textContent()).toBe(
      `The BASIC image is an unknown dump, SHA-1 ${ZEROS_SHA1}: it runs as it is.`,
    );
  });

  it('warns about a KERNAL without a BASIC', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await chooseRom(page, 'kernal', zeroRoms().kernal);
    await page.waitForSelector('#rom-warning-kernal-without-basic-kernal', { timeout: PAGE_TIMEOUT });
    expect(await page.locator('#rom-warning-kernal-without-basic-kernal').textContent()).toBe(KERNAL_WITHOUT_BASIC);
  });

  it('puts a new empty profile in use', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await chooseRom(page, 'kernal', zeroRoms().kernal);
    await waitForText(page, 'rom-kernal-identity', 'unknown dump');
    await page.click('#rom-new-profile');
    await waitForText(page, 'rom-kernal-identity', 'empty');
    expect(await page.locator('#rom-profile').inputValue()).toBe('profile-2');
  });

  it('shows the images of the profile it selects', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await chooseRom(page, 'kernal', zeroRoms().kernal);
    await waitForText(page, 'rom-kernal-identity', 'unknown dump');
    await page.click('#rom-new-profile');
    await waitForText(page, 'rom-kernal-identity', 'empty');
    await page.selectOption('#rom-profile', 'profile-1');
    await waitForText(page, 'rom-kernal-identity', 'unknown dump');
    expect(await page.locator('#rom-kernal-identity').textContent()).toBe('unknown dump');
  });

  it('keeps the machine running as a profile that lacks an image is put in use', {
    timeout: PAGE_TIMEOUT,
  }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await useKernalOnlyProfile(page);
    const switched = await frames(page);
    await expect.poll(() => frames(page), { timeout: PAGE_TIMEOUT }).toBeGreaterThan(switched + FRAMES_AFTER_SWITCH);
    expect(await page.locator('#status-run-state').textContent()).toBe('running');
  });

  it('shows no error as a profile that lacks an image is put in use', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await useKernalOnlyProfile(page);
    const switched = await frames(page);
    await expect.poll(() => frames(page), { timeout: PAGE_TIMEOUT }).toBeGreaterThan(switched + FRAMES_AFTER_SWITCH);
    expect(await page.locator('#error').count()).toBe(0);
  });

  it('runs the machine from power-on as a profile that holds the three images is selected again', {
    timeout: PAGE_TIMEOUT,
  }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await useKernalOnlyProfile(page);
    await expect.poll(() => frames(page), { timeout: PAGE_TIMEOUT }).toBeGreaterThan(FRAMES_BEFORE_SWITCH);
    const before = await frames(page);
    await page.selectOption('#rom-profile', 'profile-1');
    await expect.poll(() => frames(page), { timeout: PAGE_TIMEOUT }).toBeLessThan(before);
    await waitForText(page, 'status-run-state', 'running');
    expect(await page.locator('#status-run-state').textContent()).toBe('running');
  });

  it('powers the machine on once as the three images are chosen one after another', {
    timeout: PAGE_TIMEOUT,
  }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, `${COUNT_POWER_ONS} ${HOLD_PERSIST}`);
    await chooseRoms(page, zeroRoms());
    await waitForText(page, 'status-run-state', 'running');
    await page.evaluate(RELEASE_PERSIST);
    await page.waitForTimeout(POWER_WATCH_MS);
    expect(await page.evaluate(POWER_ONS), 'the machine is powered on once').toBe(1);
  });

  it('says the ROM images are kept for the session where the browser keeps nothing', {
    timeout: PAGE_TIMEOUT,
  }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, NO_STORAGE);
    await page.waitForSelector('#rom-storage-session', { timeout: PAGE_TIMEOUT });
    expect(await page.locator('#rom-storage-session').textContent()).toMatch(/^This browser keeps nothing/);
  });

  it('says nothing of the session where the browser keeps the ROM images', {
    timeout: PAGE_TIMEOUT,
  }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await page.waitForSelector('#rom-kernal:enabled', { state: 'attached', timeout: PAGE_TIMEOUT });
    expect(await page.locator('#rom-storage-session').count()).toBe(0);
  });

  it('empties the slot whose image is removed', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await chooseRom(page, 'kernal', zeroRoms().kernal);
    await waitForText(page, 'rom-kernal-identity', 'unknown dump');
    await page.click('#rom-kernal-remove');
    await waitForText(page, 'rom-kernal-identity', 'empty');
    expect(await page.locator('#rom-kernal-identity').textContent()).toBe('empty');
  });

  it('renames the profile in use', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await page.waitForSelector('#rom-rename-profile:enabled', { timeout: PAGE_TIMEOUT });
    await page.fill('#rom-profile-name', PROFILE_NAME);
    await page.click('#rom-rename-profile');
    const option = page.locator('#rom-profile option', { hasText: PROFILE_NAME });
    await option.waitFor({ state: 'attached', timeout: PAGE_TIMEOUT });
    expect(await option.getAttribute('value')).toBe('profile-1');
  });

  it('shows the error for a profile name of blanks', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await page.waitForSelector('#rom-rename-profile:enabled', { timeout: PAGE_TIMEOUT });
    await page.fill('#rom-profile-name', BLANK_NAME);
    await page.click('#rom-rename-profile');
    await page.waitForSelector('#error', { timeout: PAGE_TIMEOUT });
    expect(await page.locator('#error').textContent()).toBe('a ROM profile needs a name');
  });

  it('puts the first profile left in use as the profile in use is deleted', {
    timeout: PAGE_TIMEOUT,
  }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await page.waitForSelector('#rom-new-profile:enabled', { timeout: PAGE_TIMEOUT });
    await page.click('#rom-new-profile');
    await page.waitForSelector('#rom-delete-profile:enabled', { timeout: PAGE_TIMEOUT });
    await page.click('#rom-delete-profile');
    await expect.poll(() => page.locator('#rom-profile').inputValue(), { timeout: PAGE_TIMEOUT }).toBe('profile-1');
  });

  it('keeps the only profile from being deleted', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await page.waitForSelector('#rom-new-profile:enabled', { timeout: PAGE_TIMEOUT });
    expect(await page.locator('#rom-delete-profile').isDisabled()).toBe(true);
  });

  it.skipIf(SID_MODULE_ABSENT)('puts the SID module among the assets, under a name that holds its hash', () => {
    expect(sidModuleFile).toMatch(new RegExp(`^${FONT_FOLDER}/sid-[\\w-]{8}\\.wasm$`));
  });

  it.skipIf(SID_MODULE_ABSENT)('holds the SID module as tools/build-sid.mjs wrote it', async () => {
    expect(sidModuleFile, `the build's output names no asset ${SID_MODULE_NAME}`).toBeDefined();
    expect(SID_MODULE, 'tools/build-sid.mjs wrote no SID module').toBeDefined();
    const built = await readFile(path.join(site, sidModuleFile!));
    const written = SID_MODULE!;
    expect(createHash('sha256').update(built).digest('hex')).toBe(createHash('sha256').update(written).digest('hex'));
  });

  it('serves the SID module to the Worker under the isolation headers', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await page.waitForSelector('#rom-kernal:enabled', { state: 'attached', timeout: PAGE_TIMEOUT });
    const [worker] = page.workers();
    expect(await worker?.evaluate(validateFetched(`/${sidModuleFile}`))).toBe(true);
  });

  it('shows the error where the SID module cannot be fetched', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, NO_SID_MODULE);
    await page.waitForSelector('#error', { timeout: PAGE_TIMEOUT });
    expect(await page.locator('#error').textContent()).toBe(
      `the SID module /${sidModuleFile} cannot be fetched: HTTP ${HTTP_NOT_FOUND}`,
    );
  });

  it('shows the error where the SID module does not compile', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, NOT_A_SID_MODULE);
    await page.waitForSelector('#error', { timeout: PAGE_TIMEOUT });
    expect(await page.locator('#error').textContent()).toMatch(COMPILE_ERROR);
  });
});

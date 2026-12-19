// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The first page: it starts the Worker with the SID module that the build carries, compiled, shows the screen, keeps
// the user's ROM images in the ROM manager and runs the machine on the profile in use once it holds a KERNAL, a BASIC
// and a character ROM, loads and runs a `.prg` the user picks, types the host's keys on the C64's keyboard while the
// screen has the focus, by their position or, where the setting says so, by their symbol, and names below the screen
// the keys that move the focus off it, plays the machine's sound once the Sound switch starts the audio, at the
// latency its slider sets, pauses the machine while the page is hidden unless the setting keeps it running, and shows
// the status block in the performance panel (docs/designs/emulator-design.md, sections 4.3, 5, 7, 8 and 9, and
// docs/designs/sid.md, section 1).

import {
  Alert,
  Box,
  Button,
  Container,
  FormControlLabel,
  Link,
  Slider,
  Stack,
  Switch,
  Typography,
} from '@mui/material';
import {
  AUDIO_TARGET_DEFAULT_MS,
  AUDIO_TARGET_MAX_MS,
  AUDIO_TARGET_MIN_MS,
  AUDIO_TARGET_TRANSFER_MS,
  RUN_RUNNING,
  STATUS_INTERVAL_MS,
  type TransportMode,
} from '@ncode-c64/core/protocol';
import sidModuleUrl from '@ncode-c64/sid-wasm/sid.wasm?url';
import { type ChangeEvent, type ReactElement, useEffect, useRef, useState } from 'react';
import { LATENCY_STEP_MS } from '../audio/output.ts';
import { type PageAudio, startAudio } from '../audio/start.ts';
import type { RomKind } from '../lookups/roms.ts';
import { InputBlock } from '../input/input-block.ts';
import { type KeyClock, Keyboard } from '../input/keyboard.ts';
import { detectCapabilities, transportMode } from '../machine/capabilities.ts';
import { MachineClient, type RomImages } from '../machine/client.ts';
import { loadSidModule } from '../machine/sid-module.ts';
import { readStatus, type StatusView } from '../machine/status.ts';
import { HiddenPause } from '../machine/visibility.ts';
import { Presenter, present } from '../presenter/presenter.ts';
import { openRomBackend, romLock } from '../roms/browser-store.ts';
import { RomManager } from '../roms/manager.ts';
import { PerformancePanel } from './PerformancePanel.tsx';
import { RomPanel } from './RomPanel.tsx';
import { ABOUT_PAGE } from './source.ts';

/**
 * The frames after a power-on before the page loads a program, since the KERNAL's cold start wipes a program loaded
 * before it ends (docs/designs/emulator-design.md, section 5): with Commodore's ROMs the boot reaches READY. in cycle
 * 2,142,504, 109 frames of 19,656 cycles (docs/references/vice-cia-tod.md).
 */
export const PROGRAM_AFTER_FRAMES = 150;

/** The page's timer, for the keyboard. */
const PAGE_CLOCK: KeyClock = {
  after: (ms, run) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
};

/** The slots the machine runs on: the 1541's image waits for the true drive. */
const MACHINE_SLOTS: readonly RomKind[] = ['kernal', 'basic', 'chargen'];

function errorText(failure: unknown): string {
  return failure instanceof Error ? failure.message : String(failure);
}

/** The first file an input holds, emptying the input so that the same file can be picked again. */
function takeFile(event: ChangeEvent<HTMLInputElement>): File | undefined {
  const file = event.target.files?.[0];
  event.target.value = '';
  return file;
}

/** A presenter on `target`, or the reason it cannot draw there, such as a canvas without a WebGL2 context. */
function createPresenter(target: HTMLCanvasElement): Presenter | string {
  try {
    return new Presenter(target);
  } catch (failure: unknown) {
    return errorText(failure);
  }
}

/** The images of the profile in use that the machine runs on, or undefined while the profile lacks one of them. */
async function machineImages(roms: RomManager): Promise<RomImages | undefined> {
  const { kernal, basic, chargen } = await roms.images();
  if (kernal === undefined || basic === undefined || chargen === undefined) {
    return undefined;
  }
  return { kernal: kernal.buffer, basic: basic.buffer, chargen: chargen.buffer };
}

/**
 * The ROM manager over the storage the browser offers, which it changes in turn with the page's other tabs under the
 * Web Lock they share where the browser has one; it asks for persistent storage as it stores its first image.
 */
async function openRoms(): Promise<RomManager> {
  return RomManager.open(await openRomBackend(), {
    persist: async () => navigator.storage.persist(),
    lock: romLock(),
  });
}

/**
 * Installs `images` in the machine and powers it on, then runs it unless the page keeps it paused once the power-on is
 * answered, as it does while hidden unless `keepRunningWanted` says the setting keeps it running: a page hidden while
 * the boot waits has had its pause taken by the Worker, which a `run` sent after it would undo.
 */
async function boot(
  machine: MachineClient,
  images: RomImages,
  keepRunningWanted: { readonly current: boolean },
): Promise<void> {
  await machine.setRoms(images);
  await machine.power(true);
  const keepPaused = document.hidden && !keepRunningWanted.current;
  if (!keepPaused) {
    await machine.run();
  }
}

export function App(): ReactElement {
  const [capabilities] = useState(() => detectCapabilities(globalThis));
  if (!capabilities.webAssembly) {
    return (
      <Container sx={{ py: 3 }}>
        <Alert id="webassembly-unavailable" severity="error">
          WebAssembly is unavailable in this browser, as in Lockdown Mode, so the emulator cannot start: its sound chip
          runs as WebAssembly.
        </Alert>
      </Container>
    );
  }
  return <Emulator mode={transportMode(capabilities)} />;
}

function Emulator({ mode }: { readonly mode: TransportMode }): ReactElement {
  const canvas = useRef<HTMLCanvasElement>(null);
  const hiddenPause = useRef<HiddenPause | null>(null);
  const keepRunningWanted = useRef(false);
  const keyboard = useRef<Keyboard | null>(null);
  const symbolicWanted = useRef(false);
  // The page's audio once the Sound switch has started it, the worklet's end of the channel to the Worker on the
  // transfer path until then, and whether the machine's run state is running, which the audio is told as it starts.
  const audio = useRef<PageAudio | null>(null);
  const audioPort = useRef<MessagePort | undefined>(undefined);
  const machineRuns = useRef(false);
  const [client, setClient] = useState<MachineClient | null>(null);
  const [status, setStatus] = useState<StatusView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [roms, setRoms] = useState<RomManager | null>(null);
  // Counts the ROM manager's changes, a count nothing reads: `showRomChange` sets it so React renders the page again.
  const [, setRomChanges] = useState(0);
  const [running, setRunning] = useState(false);
  // The machine has run since its ROM images were set: the pause while the page is hidden starts only then, since a
  // `run` that the Worker takes after a pause would undo it.
  const [started, setStarted] = useState(false);
  const [program, setProgram] = useState<string | null>(null);
  const [keepRunning, setKeepRunning] = useState(false);
  const [symbolic, setSymbolic] = useState(false);
  const [sound, setSound] = useState(false);
  const [soundStarting, setSoundStarting] = useState(false);
  const [latency, setLatency] = useState(mode === 'shared' ? AUDIO_TARGET_DEFAULT_MS : AUDIO_TARGET_TRANSFER_MS);
  // The number of the last restart asked for. A restart boots only while it is the last, so changes that come one
  // after another, such as the three images chosen in turn, power the machine on once.
  const restarts = useRef(0);

  useEffect(() => {
    const target = canvas.current;
    if (target === null) {
      return;
    }
    const presenter = createPresenter(target);
    if (typeof presenter === 'string') {
      setError(presenter);
      return;
    }
    const worker = new Worker(new URL('../worker.ts', import.meta.url), { type: 'module' });
    // On the transfer path the Worker takes its end of the channel to the worklet with `init`, before the audio starts.
    const channel = mode === 'transfer' ? new MessageChannel() : undefined;
    audioPort.current = channel?.port2;
    const machine = new MachineClient(mode, (message, transfer) => worker.postMessage(message, transfer), {
      onError: (failure) => setError(failure.message),
      onState: (message) => {
        machineRuns.current = message.runState === RUN_RUNNING;
        audio.current?.output.setMachineRunning(machineRuns.current);
      },
    });
    worker.onmessage = (event) => machine.receive(event.data);
    worker.onerror = (event) => setError(event.message);
    const stop = present(presenter, machine.frames);
    const timer = setInterval(() => setStatus(readStatus(machine.status())), STATUS_INTERVAL_MS);
    const sidModule = loadSidModule(
      sidModuleUrl,
      (url) => fetch(url),
      (bytes) => WebAssembly.compile(bytes),
    );
    Promise.all([sidModule.then((compiled) => machine.init(compiled, channel?.port1)), openRoms()])
      .then(async ([, manager]) => {
        setClient(machine);
        setRoms(manager);
        const images = await machineImages(manager);
        if (images !== undefined) {
          setRunning(true);
          await boot(machine, images, keepRunningWanted);
          setStarted(true);
        }
      })
      .catch((failure: unknown) => {
        setRunning(false);
        setError(errorText(failure));
      });
    return () => {
      clearInterval(timer);
      stop();
      presenter.dispose();
      worker.terminate();
      // Best-effort: at this teardown no caller is left to take the error of a close that fails.
      audio.current?.context.close().catch(() => {});
      audio.current = null;
    };
  }, [mode]);

  useEffect(() => {
    if (client === null || !started) {
      return;
    }
    const fail = (failure: unknown) => setError(errorText(failure));
    const pause = new HiddenPause(
      document,
      { run: () => client.run().catch(fail), pause: () => client.pause().catch(fail) },
      keepRunningWanted.current,
    );
    hiddenPause.current = pause;
    return () => {
      pause.dispose();
      hiddenPause.current = null;
    };
  }, [client, started]);

  useEffect(() => {
    if (client === null) {
      return;
    }
    const keys = new Keyboard(
      new InputBlock((words) => client.setInput(words)),
      PAGE_CLOCK,
      () => client.inputHeld(),
      symbolicWanted.current ? 'symbolic' : 'positional',
    );
    keyboard.current = keys;
    return () => {
      keys.dispose();
      keyboard.current = null;
    };
  }, [client]);

  /** Renders the page again on the ROM manager's index, which it keeps outside React's state, after a change. */
  const showRomChange = () => setRomChanges((count) => count + 1);

  /**
   * Shows the ROM manager's change, then runs the machine on the profile in use once it holds the three images, unless
   * a later restart has been asked for by the time the images are read: that one boots instead.
   */
  const restart = (machine: MachineClient, manager: RomManager) => {
    restarts.current += 1;
    const number = restarts.current;
    machineImages(manager)
      .then(async (images) => {
        showRomChange();
        if (images === undefined || number !== restarts.current) {
          return;
        }
        setRunning(true);
        setError(null);
        await boot(machine, images, keepRunningWanted);
        setStarted(true);
      })
      .catch((failure: unknown) => {
        setRunning(false);
        setStarted(false);
        setError(errorText(failure));
      });
  };

  const chooseRom = (slot: RomKind, file: File) => {
    if (client === null || roms === null) {
      return;
    }
    file
      .arrayBuffer()
      .then((data) => roms.add(slot, new Uint8Array(data)))
      .then(() => {
        if (MACHINE_SLOTS.includes(slot)) {
          restart(client, roms);
        } else {
          showRomChange();
        }
      })
      .catch((failure: unknown) => setError(errorText(failure)));
  };

  const createProfile = () => {
    if (client === null || roms === null) {
      return;
    }
    roms.createProfile().then(
      () => restart(client, roms),
      (failure: unknown) => setError(errorText(failure)),
    );
  };

  const selectProfile = (id: string) => {
    if (client === null || roms === null) {
      return;
    }
    roms.selectProfile(id).then(
      () => restart(client, roms),
      (failure: unknown) => setError(errorText(failure)),
    );
  };

  const renameProfile = (id: string, name: string) => {
    if (roms === null) {
      return;
    }
    roms.renameProfile(id, name).then(
      () => showRomChange(),
      (failure: unknown) => setError(errorText(failure)),
    );
  };

  /** Deletes a profile, then runs the machine on the profile in use, which may be another, once it holds the three. */
  const deleteProfile = (id: string) => {
    if (client === null || roms === null) {
      return;
    }
    roms.deleteProfile(id).then(
      () => restart(client, roms),
      (failure: unknown) => setError(errorText(failure)),
    );
  };

  /**
   * Empties a slot and leaves the machine running on the images it has, as a profile that lacks one of the three does.
   */
  const removeRom = (slot: RomKind) => {
    if (roms === null) {
      return;
    }
    roms.remove(slot).then(
      () => showRomChange(),
      (failure: unknown) => setError(errorText(failure)),
    );
  };

  const chooseProgram = (event: ChangeEvent<HTMLInputElement>) => {
    const file = takeFile(event);
    if (file === undefined || client === null) {
      return;
    }
    setProgram(file.name);
    setError(null);
    file
      .arrayBuffer()
      .then((data) => client.loadProgram(data, file.name))
      .catch((failure: unknown) => setError(errorText(failure)));
  };

  const chooseKeepRunning = (event: ChangeEvent<HTMLInputElement>) => {
    keepRunningWanted.current = event.target.checked;
    setKeepRunning(event.target.checked);
    if (hiddenPause.current !== null) {
      hiddenPause.current.keepRunning = event.target.checked;
    }
  };

  const chooseSymbolic = (event: ChangeEvent<HTMLInputElement>) => {
    symbolicWanted.current = event.target.checked;
    setSymbolic(event.target.checked);
    if (keyboard.current !== null) {
      keyboard.current.map = event.target.checked ? 'symbolic' : 'positional';
    }
  };

  /**
   * Starts the audio at the first switch on, within the user's gesture, which a browser's AudioContext needs to run,
   * and from then on resumes and suspends its context. Where the start, the resume or the suspend fails, the switch
   * goes back and the page shows why.
   */
  const chooseSound = (event: ChangeEvent<HTMLInputElement>) => {
    const on = event.target.checked;
    if (client === null) {
      return;
    }
    const refuse = (failure: unknown) => {
      setSound(!on);
      setError(errorText(failure));
    };
    setSound(on);
    const started = audio.current;
    if (started !== null) {
      (on ? started.context.resume() : started.context.suspend()).catch(refuse);
      return;
    }
    setSoundStarting(true);
    startAudio(client, audioPort.current, latency, (failure) => setError(errorText(failure)))
      .then((page) => {
        audio.current = page;
        setLatency(page.output.latency);
        page.output.setMachineRunning(machineRuns.current);
      })
      .catch(refuse)
      .finally(() => setSoundStarting(false));
  };

  /** Sets the latency, which the audio takes at once where it has started, held to the range the audio allows. */
  const chooseLatency = (ms: number) => {
    const output = audio.current?.output;
    output?.setLatency(ms);
    setLatency(output?.latency ?? ms);
  };

  const booted = running && status !== null && status.frame >= PROGRAM_AFTER_FRAMES;
  let programLabel = program ?? 'Program (.prg)';
  if (running && !booted) {
    programLabel = 'Starting…';
  }

  return (
    <Container sx={{ py: 3 }}>
      <Stack spacing={2}>
        <Typography variant="h4" component="h1">
          NCode C64
        </Typography>
        <Link id="about" href={ABOUT_PAGE}>
          About NCode C64: its source and its licences
        </Link>
        {mode === 'transfer' && (
          <Alert id="shared-memory-unavailable" severity="info">
            Shared memory is unavailable: this page is not cross-origin isolated, so the emulator runs on the transfer
            path, which posts each frame as a message.
          </Alert>
        )}
        {error !== null && (
          <Alert id="error" severity="error">
            {error}
          </Alert>
        )}
        {roms !== null && (
          <RomPanel
            index={roms.index}
            slots={roms.slots()}
            warnings={roms.warnings()}
            storage={roms.backend.kind}
            disabled={client === null}
            onChoose={chooseRom}
            onCreateProfile={createProfile}
            onSelectProfile={selectProfile}
            onRenameProfile={renameProfile}
            onDeleteProfile={deleteProfile}
            onRemove={removeRom}
          />
        )}
        <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
          <Button component="label" variant="contained" disabled={!booted}>
            {programLabel}
            <input id="program" type="file" accept=".prg" hidden disabled={!booted} onChange={chooseProgram} />
          </Button>
          <FormControlLabel
            control={
              <Switch id="sound" checked={sound} disabled={client === null || soundStarting} onChange={chooseSound} />
            }
            label="Sound"
          />
          <Stack sx={{ minWidth: 240 }}>
            <Typography id="latency-label" variant="body2">
              Audio latency: {latency} ms
            </Typography>
            <Slider
              id="latency"
              aria-labelledby="latency-label"
              min={AUDIO_TARGET_MIN_MS}
              max={AUDIO_TARGET_MAX_MS}
              step={LATENCY_STEP_MS}
              value={latency}
              onChange={(_event, value) => chooseLatency(value)}
            />
          </Stack>
        </Stack>
        {/* The switches come before the screen, so that Shift+Tab, which moves the focus off it, reaches them. */}
        <FormControlLabel
          control={<Switch checked={keepRunning} onChange={chooseKeepRunning} />}
          label="Keep running while the tab is hidden"
        />
        <FormControlLabel
          control={<Switch checked={symbolic} onChange={chooseSymbolic} />}
          label="Map keys by symbol"
        />
        <Box
          component="canvas"
          id="screen"
          ref={canvas}
          aria-label="The C64's screen"
          aria-describedby="screen-keys"
          tabIndex={0}
          onKeyDown={(event) => keyboard.current?.keydown(event)}
          onKeyUp={(event) => keyboard.current?.keyup(event)}
          onBlur={() => keyboard.current?.blur()}
          sx={{ display: 'block', width: '100%', aspectRatio: '4 / 3', bgcolor: 'black' }}
        />
        <Typography id="screen-keys" variant="body2">
          While the screen has the focus, it types the keys on the C64's keyboard; Shift+Tab moves the focus off it.
        </Typography>
        {status !== null && <PerformancePanel status={status} />}
      </Stack>
    </Container>
  );
}

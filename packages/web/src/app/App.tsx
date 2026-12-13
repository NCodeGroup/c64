// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The first page: it starts the Worker, shows the screen, takes the ROM images and a `.prg` the user picks for this
// session, loads and runs the program, pauses the machine while the page is hidden unless the setting keeps it
// running, and shows the status block in the performance panel (docs/designs/emulator-design.md, sections 5 and 8).

import { Alert, Box, Button, Container, FormControlLabel, Stack, Switch, Typography } from '@mui/material';
import { STATUS_INTERVAL_MS, type TransportMode } from '@ncode-c64/core/protocol';
import { type ChangeEvent, type ReactElement, useEffect, useRef, useState } from 'react';
import { detectCapabilities, transportMode } from '../machine/capabilities.ts';
import { MachineClient, type RomImages } from '../machine/client.ts';
import { readStatus, type StatusView } from '../machine/status.ts';
import { HiddenPause } from '../machine/visibility.ts';
import { Presenter, present } from '../presenter/presenter.ts';
import { PerformancePanel } from './PerformancePanel.tsx';

/**
 * The frames after a power-on before the page loads a program, since the KERNAL's cold start wipes a program loaded
 * before it ends (docs/designs/emulator-design.md, section 5): with Commodore's ROMs the boot reaches READY. in cycle
 * 2,142,504, 109 frames of 19,656 cycles (docs/references/vice-cia-tod.md).
 */
export const PROGRAM_AFTER_FRAMES = 150;

type RomSlot = keyof RomImages;

const ROM_SLOTS: readonly { readonly slot: RomSlot; readonly label: string }[] = [
  { slot: 'kernal', label: 'KERNAL' },
  { slot: 'basic', label: 'BASIC' },
  { slot: 'chargen', label: 'Character ROM' },
];

type ChosenRoms = Partial<Record<RomSlot, File>>;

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
  const [client, setClient] = useState<MachineClient | null>(null);
  const [status, setStatus] = useState<StatusView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [roms, setRoms] = useState<ChosenRoms>({});
  const [running, setRunning] = useState(false);
  // The machine has run since its ROM images were set: the pause while the page is hidden starts only then, since a
  // `run` that the Worker takes after a pause would undo it.
  const [started, setStarted] = useState(false);
  const [program, setProgram] = useState<string | null>(null);
  const [keepRunning, setKeepRunning] = useState(false);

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
    const machine = new MachineClient(mode, (message, transfer) => worker.postMessage(message, transfer), {
      onError: (failure) => setError(failure.message),
    });
    worker.onmessage = (event) => machine.receive(event.data);
    worker.onerror = (event) => setError(event.message);
    const stop = present(presenter, machine.frames);
    const timer = setInterval(() => setStatus(readStatus(machine.status())), STATUS_INTERVAL_MS);
    machine.init().then(
      () => setClient(machine),
      (failure: unknown) => setError(errorText(failure)),
    );
    return () => {
      clearInterval(timer);
      stop();
      presenter.dispose();
      worker.terminate();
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

  const start = (machine: MachineClient, chosen: ChosenRoms) => {
    const { kernal, basic, chargen } = chosen;
    if (kernal === undefined || basic === undefined || chargen === undefined) {
      return;
    }
    setRunning(true);
    setError(null);
    (async () => {
      const [k, b, c] = await Promise.all([kernal.arrayBuffer(), basic.arrayBuffer(), chargen.arrayBuffer()]);
      await machine.setRoms({ kernal: k, basic: b, chargen: c });
      await machine.power(true);
      await machine.run();
      setStarted(true);
    })().catch((failure: unknown) => {
      setRunning(false);
      setStarted(false);
      setRoms({});
      setError(errorText(failure));
    });
  };

  const chooseRom = (slot: RomSlot) => (event: ChangeEvent<HTMLInputElement>) => {
    const file = takeFile(event);
    if (file === undefined || client === null) {
      return;
    }
    const chosen = { ...roms, [slot]: file };
    setRoms(chosen);
    start(client, chosen);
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

  const romsOpen = client !== null && !running;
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
        <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
          {ROM_SLOTS.map(({ slot, label }) => (
            <Button key={slot} component="label" variant="outlined" disabled={!romsOpen}>
              {roms[slot]?.name ?? label}
              <input id={`rom-${slot}`} type="file" hidden disabled={!romsOpen} onChange={chooseRom(slot)} />
            </Button>
          ))}
          <Button component="label" variant="contained" disabled={!booted}>
            {programLabel}
            <input id="program" type="file" accept=".prg" hidden disabled={!booted} onChange={chooseProgram} />
          </Button>
        </Stack>
        <Box
          component="canvas"
          id="screen"
          ref={canvas}
          aria-label="The C64's screen"
          sx={{ display: 'block', width: '100%', aspectRatio: '4 / 3', bgcolor: 'black' }}
        />
        <FormControlLabel
          control={<Switch checked={keepRunning} onChange={chooseKeepRunning} />}
          label="Keep running while the tab is hidden"
        />
        {status !== null && <PerformancePanel status={status} />}
      </Stack>
    </Container>
  );
}

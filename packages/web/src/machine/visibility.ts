// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Pauses the machine while the page is hidden, whose timers the browser throttles, and runs it again once the page is
// visible, unless the setting keeps it running (docs/designs/emulator-design.md, "Failure Modes").

/** The parts of `document` that `HiddenPause` reads. */
export interface VisibilitySource {
  readonly hidden: boolean;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

/** What `HiddenPause` asks of the machine. */
export interface RunControl {
  run(): void;
  pause(): void;
}

export class HiddenPause {
  private readonly source: VisibilitySource;
  private readonly control: RunControl;
  private keep: boolean;
  private paused = false;

  private readonly onChange = (): void => this.apply();

  /** Starts watching `source`; a page hidden already pauses at once, unless `keepRunning`. */
  constructor(source: VisibilitySource, control: RunControl, keepRunning = false) {
    this.source = source;
    this.control = control;
    this.keep = keepRunning;
    source.addEventListener('visibilitychange', this.onChange);
    this.apply();
  }

  /** Whether the machine keeps running while the page is hidden. */
  get keepRunning(): boolean {
    return this.keep;
  }

  set keepRunning(keep: boolean) {
    this.keep = keep;
    this.apply();
  }

  /** Stops watching; a machine it paused stays paused. */
  dispose(): void {
    this.source.removeEventListener('visibilitychange', this.onChange);
  }

  private apply(): void {
    const pause = this.source.hidden && !this.keep;
    if (pause && !this.paused) {
      this.paused = true;
      this.control.pause();
    } else if (!pause && this.paused) {
      this.paused = false;
      this.control.run();
    }
  }
}

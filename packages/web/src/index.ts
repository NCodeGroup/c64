// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The entry module of @ncode-c64/web, the page (docs/designs/emulator-design.md, section 1): the presenter the page
// draws the machine's picture with, and the sources it takes frames from on either path.
export { type FrameSource, type IndexFrame, SharedFrames, TransferFrames } from './presenter/frames.ts';
export { CONTEXT_ATTRIBUTES, Presenter, present } from './presenter/presenter.ts';

// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Names the CPU model of a benchmark run: the model Node reports, or on arm64 Linux, where /proc/cpuinfo has no model
// name, the implementer and part numbers of its first core.

export function cpuModel(osModel, cpuinfo) {
  if (typeof osModel === 'string' && osModel !== '' && osModel !== 'unknown') return osModel;
  if (typeof cpuinfo !== 'string') return null;
  const implementer = /^CPU implementer\s*:\s*(0x[0-9a-fA-F]+)\s*$/m.exec(cpuinfo);
  const part = /^CPU part\s*:\s*(0x[0-9a-fA-F]+)\s*$/m.exec(cpuinfo);
  if (implementer === null || part === null) return null;
  return `arm implementer ${implementer[1].toLowerCase()} part ${part[1].toLowerCase()}`;
}

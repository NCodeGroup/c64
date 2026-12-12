// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../../tools/check-adr-amendments.mjs', import.meta.url));

/**
 * Room for each test's child process, node running tools/check-adr-amendments.mjs, while a full run loads the machine.
 * A conservative bound, not a measurement: see the test-timeout convention in AGENTS.md.
 */
const NODE_TIMEOUT = 30_000;

const dir = mkdtempSync(join(tmpdir(), 'c64-adr-amendments-'));

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

let counter = 0;

/** A record's text: its title, its status line and, when `amends` is given, its Amends line, then one section. */
function record(n: number, status: string, amends?: string): string {
  const lines = [`# ${n}. Title`, '', `- **Status:** ${status}`, '- **Date:** 2026-12-12', '- **Deciders:** Marcin'];
  if (amends !== undefined) lines.push(`- **Amends:** ${amends}`);
  return [...lines, '', '## Context', '', `- **Amends:** ${n} in a section is not the header's.`, ''].join('\n');
}

/** An index row of the record numbered `n`. */
function row(n: number, decision: string, status: string): string {
  return `| [${n}](${n}-title.md) | ${decision} | ${status} |`;
}

/** The records and index rows of a folder whose amendments agree: 1001 and 1002 amend 1000. */
function agreeing() {
  return {
    records: new Map([
      ['0000-template.md', record(0, 'Proposed', '1001')],
      ['1000-title.md', record(1000, 'Accepted (amended by 1001 and 1002)')],
      ['1001-title.md', record(1001, 'Accepted', '1000')],
      ['1002-title.md', record(1002, 'Accepted', '1000')],
    ]),
    rows: [
      row(1000, 'A decision', 'Accepted (amended by 1001 and 1002)'),
      row(1001, 'A change (amends 1000)', 'Accepted'),
      row(1002, 'Another change (amends 1000)', 'Accepted'),
    ],
  };
}

/** A new folder holding `records`, by file name, and an index of `rows`, each line ending in `eol`. */
function write(records: Map<string, string>, rows: string[], eol = '\n'): string {
  const folder = join(dir, `decisions-${counter++}`);
  mkdirSync(folder);
  for (const [name, text] of records) writeFileSync(join(folder, name), text.replaceAll('\n', eol));
  const index = ['# Records', '', '| ADR | Decision | Status |', '| --- | --- | --- |', ...rows, ''];
  writeFileSync(join(folder, 'README.md'), index.join(eol));
  return folder;
}

function run(args: string[]) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
}

/** Runs the script on a folder whose one disagreement `change` makes, and expects it to report `message` alone. */
function expectOnly(change: (folder: ReturnType<typeof agreeing>) => void, message: string) {
  const folder = agreeing();
  change(folder);
  const result = run([write(folder.records, folder.rows)]);
  expect(result.stderr).toBe(`check-adr-amendments: ${message}\n`);
  expect(result.status).toBe(1);
}

describe('tools/check-adr-amendments.mjs', { timeout: NODE_TIMEOUT }, () => {
  it("passes on the repository's own records, which hold amendments", () => {
    const result = run([]);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/^check-adr-amendments: [1-9]\d* amendments among [1-9]\d* records agree\n$/);
  });

  it('counts the amendments of the records numbered from 1000 when they agree', () => {
    const { records, rows } = agreeing();
    const result = run([write(records, rows)]);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('check-adr-amendments: 2 amendments among 3 records agree\n');
  });

  it('passes when an Amends line also names a template record, numbered below 1000', () => {
    const { records, rows } = agreeing();
    records.set('1001-title.md', record(1001, 'Accepted', '1000 and project-template ADR-0021'));
    const result = run([write(records, rows)]);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('check-adr-amendments: 2 amendments among 3 records agree\n');
  });

  it('reads records and an index whose lines end in CRLF as it reads LF', () => {
    const { records, rows } = agreeing();
    const result = run([write(records, rows, '\r\n')]);
    expect(result.stderr).toBe('');
    expect(result.stdout).toBe('check-adr-amendments: 2 amendments among 3 records agree\n');
  });

  it("fails when an amended record's status line leaves out an amender", () => {
    expectOnly(
      (folder) => folder.records.set('1000-title.md', record(1000, 'Accepted (amended by 1001)')),
      "ADR-1000's status line does not name ADR-1002, which amends it",
    );
  });

  it("fails when an amended record's index row leaves out an amender", () => {
    expectOnly((folder) => {
      folder.rows[0] = row(1000, 'A decision', 'Accepted (amended by 1001)');
    }, "ADR-1000's index row does not name ADR-1002, which amends it");
  });

  it('fails when a status line names an amender whose Amends line does not name the record', () => {
    expectOnly(
      (folder) => folder.records.set('1000-title.md', record(1000, 'Accepted (amended by 1001, 1002 and 1003)')),
      "ADR-1000's status line names 1003 as an amender, but ADR-1003 has no Amends line naming 1000",
    );
  });

  it('fails when an index row names an amender whose Amends line does not name the record', () => {
    expectOnly((folder) => {
      folder.rows[0] = row(1000, 'A decision', 'Accepted (amended by 1001, 1002 and 1003)');
    }, "ADR-1000's index row names 1003 as an amender, but ADR-1003 has no Amends line naming 1000");
  });

  it('fails when an Amends line names a record that does not exist', () => {
    expectOnly((folder) => {
      folder.records.set('1002-title.md', record(1002, 'Accepted', '1000, 1005'));
      folder.rows[2] = row(1002, 'Another change (amends 1000 and 1005)', 'Accepted');
    }, 'ADR-1002 amends 1005, which has no record');
  });

  it("fails when an amending record's index row does not say what it amends", () => {
    expectOnly((folder) => {
      folder.rows[1] = row(1001, 'A change', 'Accepted');
    }, "ADR-1001's index row does not say it amends 1000");
  });

  it("fails when an amending record's index row names a record its Amends line does not", () => {
    expectOnly((folder) => {
      folder.rows[1] = row(1001, 'A change (amends 1000 and 1002)', 'Accepted');
    }, "ADR-1001's index row says it amends 1002, but its Amends line does not name 1002");
  });

  it('fails when a record has no index row', () => {
    expectOnly((folder) => {
      folder.rows.splice(2, 1);
    }, 'ADR-1002 has no index row');
  });

  it.each<[string[]]>([[['--help']], [['one', 'two']]])('exits 2 on the arguments %j', (args) => {
    const result = run(args);
    expect(result.status).toBe(2);
    expect(result.stderr).toBe('check-adr-amendments: usage: node tools/check-adr-amendments.mjs [<folder>]\n');
  });

  it('exits 1 naming the folder when it cannot be read', () => {
    const folder = join(dir, 'missing');
    const result = run([folder]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`check-adr-amendments: cannot read ${folder}: `);
  });

  it('exits 1 naming the folder when it holds no record numbered from 1000', () => {
    const folder = write(new Map([['0000-template.md', record(0, 'Proposed')]]), []);
    const result = run([folder]);
    expect(result.stderr).toBe(`check-adr-amendments: ${folder} holds no record numbered from 1000\n`);
    expect(result.status).toBe(1);
  });

  it('exits 1 naming the index when it cannot be read', () => {
    const { records, rows } = agreeing();
    const folder = write(records, rows);
    rmSync(join(folder, 'README.md'));
    const result = run([folder]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`check-adr-amendments: cannot read ${join(folder, 'README.md')}: `);
  });

  it('exits 1 naming a record when it cannot be read', () => {
    const { records, rows } = agreeing();
    const folder = write(records, rows);
    mkdirSync(join(folder, '1003-folder.md'));
    const result = run([folder]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`check-adr-amendments: cannot read ${join(folder, '1003-folder.md')}: `);
  });
});

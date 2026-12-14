// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MAGIC } from '../../docs/lookups/opcodes.ts';
import { harteFile, REQUIRE_TEST_DATA, runHarteFile } from '../cpu/harte-runner.ts';
import { VICE_PROGRAMS } from '../vice/programs.ts';
import { VICII_PROGRAMS } from '../vice/vicii-programs.ts';

interface SkipEntry {
  id: string;
  evidence: string;
}

interface DataLock {
  sets: Record<string, { files: Record<string, string> }>;
}

const skips = JSON.parse(readFileSync(new URL('../../tools/oracle/skips.json', import.meta.url), 'utf8')) as {
  skips: SkipEntry[];
};
const lock = JSON.parse(readFileSync(new URL('../data.lock.json', import.meta.url), 'utf8')) as DataLock;

describe('tools/oracle/skips.json', () => {
  for (const entry of skips.skips) {
    describe(entry.id, () => {
      it('has evidence', () => {
        expect(typeof entry.evidence).toBe('string');
        expect(entry.evidence.length).toBeGreaterThan(0);
      });

      const match = /^6502\/v1\/([0-9a-f]{2})\.json$/.exec(entry.evidence);
      if (match === null) {
        it('names a VICE program the list expects to pass', () => {
          const expects = [...VICE_PROGRAMS, ...VICII_PROGRAMS]
            .filter((p) => p.path === entry.evidence)
            .map((p) => p.expect);
          expect(expects, `${entry.evidence}: its lines in test/vice/programs.txt and vicii.txt`).toContain('pass');
          expect(expects.filter((e) => e !== 'pass')).toEqual([]);
        });
        return;
      }
      const opcode = Number.parseInt(match[1]!, 16);
      const name = `${match[1]}.json`;

      it('names a file of the harte and harte-sample sets', () => {
        expect(Object.keys(lock.sets.harte!.files)).toContain(name);
        expect(Object.keys(lock.sets['harte-sample']!.files)).toContain(name);
      });

      it('names a file the CPU passes', (context) => {
        const file = harteFile(opcode);
        if (file === undefined && !REQUIRE_TEST_DATA) {
          context.skip();
          return;
        }
        expect(file, `${name} is not in .cache/test-data/harte or harte-sample`).toBeDefined();
        expect(runHarteFile(file!, opcode, MAGIC.harte).failures).toEqual([]);
      }, 120_000);
    });
  }
});

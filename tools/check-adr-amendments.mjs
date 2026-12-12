// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Checks that the decision records agree on their amendments, in three places: each record an `- **Amends:** NNNN`
// line names says "(amended by NNNN)" in its status line and in its index row's Status cell, naming every record that
// amends it and no other, and each amending record's index row says "(amends NNNN)" for exactly the records its Amends
// line names. An Amends line that names a number with no record fails too, and so do a record with no index row and a
// folder that holds no record numbered from 1000, so a wrong folder or an index in another layout never passes.
// Only the numbers from 1000 in an Amends line or a note are read: a lower one, such as `project-template ADR-0021`,
// names one of the template's records, in docs/decisions/project-template/, which this check does not read.
// Usage: node tools/check-adr-amendments.mjs [<folder>]
// The folder, docs/decisions by default, is resolved against the repository root and holds the records
// `NNNN-<title>.md` numbered from 1000 and their index `README.md`.
// Exit code: 0 when every amendment agrees, 1 when one does not, a record has no index row, the folder holds no record
// or a file cannot be read, 2 on a usage error.

import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DEFAULT_FOLDER = 'docs/decisions';
const INDEX = 'README.md';
const FIRST_RECORD = 1000;
const RECORD = /^(\d{4})-.+\.md$/;
const SECTION = /\r?\n## /;
const STATUS = /^- \*\*Status:\*\* (.*)$/m;
const AMENDS = /^- \*\*Amends:\*\* (.*)$/m;
const AMENDED_BY = /\(amended by ([^)]*)\)/;
const AMENDS_NOTE = /\(amends ([^)]*)\)/;
const ROW = /^\| \[(\d{4})\]\([^)]*\) \| (.*) \| ([^|]*) \|$/;
const NUMBER = /\b\d{4}\b/g;
const EXIT_MISMATCH = 1;
const EXIT_USAGE = 2;

/** The four-digit numbers from FIRST_RECORD in a text, as a set: a lower one names a template record. */
function numbers(text) {
  return new Set((text?.match(NUMBER) ?? []).map(Number).filter((n) => n >= FIRST_RECORD));
}

/** The numbers in the first group of a pattern's match in a text. */
function noted(text, pattern) {
  return numbers(pattern.exec(text ?? '')?.[1]);
}

/** The message of a failed read of a path. */
function describe(path, error) {
  return `cannot read ${path}: ${error instanceof Error ? error.message : String(error)}`;
}

/** The text of a file, or an error naming the path. */
function read(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    throw new Error(describe(path, error));
  }
}

/** The records numbered from FIRST_RECORD in a folder, by number, with their status line and Amends numbers. */
function readRecords(folder) {
  let names;
  try {
    names = readdirSync(folder);
  } catch (error) {
    throw new Error(describe(folder, error));
  }
  const records = new Map();
  for (const name of names) {
    const match = RECORD.exec(name);
    if (!match || Number(match[1]) < FIRST_RECORD) continue;
    const header = read(join(folder, name)).split(SECTION)[0];
    records.set(Number(match[1]), { status: STATUS.exec(header)?.[1], amends: noted(header, AMENDS) });
  }
  return records;
}

/** The rows of a folder's index, by record number, with their Decision and Status cells. */
function readIndex(folder) {
  const rows = new Map();
  for (const line of read(join(folder, INDEX)).split(/\r?\n/)) {
    const match = ROW.exec(line);
    if (match) rows.set(Number(match[1]), { decision: match[2], status: match[3] });
  }
  return rows;
}

/** The messages for the numbers `expected` has and `actual` lacks, then for those `actual` has and `expected` lacks. */
function compare(actual, expected, missing, extra) {
  return [
    ...[...expected].filter((m) => !actual.has(m)).map(missing),
    ...[...actual].filter((m) => !expected.has(m)).map(extra),
  ];
}

/** The messages for every place where the records and the index disagree on an amendment. */
function check(records, rows) {
  const amenders = new Map();
  for (const [n, record] of records) {
    for (const t of record.amends) amenders.set(t, [...(amenders.get(t) ?? []), n]);
  }
  const messages = [];
  for (const n of [...records.keys()].sort((a, b) => a - b)) {
    const record = records.get(n);
    const row = rows.get(n);
    for (const t of record.amends) {
      if (!records.has(t)) messages.push(`ADR-${n} amends ${t}, which has no record`);
    }
    const places = [['status line', record.status]];
    if (row) {
      messages.push(
        ...compare(
          noted(row.decision, AMENDS_NOTE),
          record.amends,
          (m) => `ADR-${n}'s index row does not say it amends ${m}`,
          (m) => `ADR-${n}'s index row says it amends ${m}, but its Amends line does not name ${m}`,
        ),
      );
      places.push(['index row', row.status]);
    } else {
      messages.push(`ADR-${n} has no index row`);
    }
    for (const [place, text] of places) {
      messages.push(
        ...compare(
          noted(text, AMENDED_BY),
          new Set(amenders.get(n) ?? []),
          (m) => `ADR-${n}'s ${place} does not name ADR-${m}, which amends it`,
          (m) => `ADR-${n}'s ${place} names ${m} as an amender, but ADR-${m} has no Amends line naming ${n}`,
        ),
      );
    }
  }
  return messages;
}

function main(args) {
  if (args.length > 1 || args[0]?.startsWith('-')) {
    console.error('check-adr-amendments: usage: node tools/check-adr-amendments.mjs [<folder>]');
    return EXIT_USAGE;
  }
  const folder = resolve(ROOT, args[0] ?? DEFAULT_FOLDER);
  let records;
  let rows;
  try {
    records = readRecords(folder);
    rows = readIndex(folder);
  } catch (error) {
    console.error(`check-adr-amendments: ${error.message}`);
    return EXIT_MISMATCH;
  }
  if (records.size === 0) {
    console.error(`check-adr-amendments: ${folder} holds no record numbered from ${FIRST_RECORD}`);
    return EXIT_MISMATCH;
  }
  const messages = check(records, rows);
  for (const message of messages) console.error(`check-adr-amendments: ${message}`);
  if (messages.length > 0) return EXIT_MISMATCH;
  let count = 0;
  for (const record of records.values()) count += record.amends.size;
  console.log(`check-adr-amendments: ${count} amendments among ${records.size} records agree`);
  return 0;
}

process.exitCode = main(process.argv.slice(2));

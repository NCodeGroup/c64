// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { ABOUT_PAGE, REPOSITORY_URL, sourceUrl } from '../../packages/web/src/app/source.ts';

const COMMIT = '0123456789abcdef0123456789abcdef01234567';

describe('the source of the build', () => {
  it('puts the About page in the folder about/', () => {
    expect(ABOUT_PAGE).toBe('/about/');
  });

  it('is the repository NCodeGroup/c64', () => {
    expect(REPOSITORY_URL).toBe('https://github.com/NCodeGroup/c64');
  });

  it("links the repository's files at the commit", () => {
    expect(sourceUrl(COMMIT)).toBe(`https://github.com/NCodeGroup/c64/tree/${COMMIT}`);
  });

  it('refuses a commit that is shorter than a full SHA-1', () => {
    expect(() => sourceUrl(COMMIT.slice(0, 7))).toThrow('not a commit: 0123456');
  });

  it('refuses a commit in capitals, which git rev-parse never prints', () => {
    expect(() => sourceUrl(COMMIT.toUpperCase())).toThrow(`not a commit: ${COMMIT.toUpperCase()}`);
  });
});

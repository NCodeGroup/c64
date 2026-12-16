// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The About page, and where the source of the site's build is: the repository at the commit the build was made from,
// which the About page links, since the site conveys the program and so offers its source (ADR-1000,
// docs/decisions/1000-the-project-is-licensed-under-gpl-3-0-or-later.md).

/** The About page, which links the source and the licences. */
export const ABOUT_PAGE = '/about/';

/** The repository the site is built from. */
export const REPOSITORY_URL = 'https://github.com/NCodeGroup/c64';

/** A commit's full SHA-1, as `git rev-parse HEAD` prints it. */
const COMMIT = /^[0-9a-f]{40}$/;

/** The repository's files at `commit`; throws for a text that is not a commit's full SHA-1. */
export function sourceUrl(commit: string): string {
  if (!COMMIT.test(commit)) {
    throw new Error(`not a commit: ${commit}`);
  }
  return `${REPOSITORY_URL}/tree/${commit}`;
}

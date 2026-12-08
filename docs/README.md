# Documentation

The documents that describe NCode C64: what it decided, how larger work is designed, and
the contracts it offers. Every document in `docs/` has a line here.

## What Lives Where

- [architecture.md](architecture.md) and [assurance-case.md](assurance-case.md): the components and the rules the design
  keeps, and why the design meets its security requirements.
- [best-practices-badge.md](best-practices-badge.md): where the repository meets each OpenSSF Best Practices criterion,
  for registering at bestpractices.dev.
- [best-practices-criteria.md](best-practices-criteria.md): every OpenSSF Best Practices criterion of the three levels,
  with the answer to expect, its evidence and the prompt that registers the project; the template owns it.
- [decisions/](decisions/README.md): architecture decision records, one short file per decision, with the project
  template's own decisions in [decisions/project-template/](decisions/project-template/README.md).
- [designs/](designs/_template.md): design documents for work bigger than one plan, started from
  [designs/_template.md](designs/_template.md). Each keeps its status current, and its decisions become records in
  `decisions/` as its phases land.
- [lookups/](lookups/README.md): data tables the emulator and its tests read, such as the opcodes, the VIC-II's
  cycles, the keyboard matrix, the palettes, the ROM checksums and the file formats, each a TypeScript module that
  names its source and has a test.
- [plans/](plans/cpu-opcode-group.md): example plans, each the finished plan of a family's first story, which the
  family's `plan:pattern` stories follow, with a note on what changes from one member to the next.
- [references.md](references.md): the index of every source the design, the lookups and the tests rest on, with its
  URL, version or commit, licence and use, and the licence questions still open.
- [references/](references/): one summary per source, with links and quotes, which a design document or a plan
  cites for every claim about hardware.
- [replies.md](replies.md): the standard replies to people outside the project, for declining an issue, closing a pull
  request and answering a claim, which the maintainers post word for word.
- [runbooks/](runbooks/fable-story.md): procedures a coordinator session follows when the maintainer asks for them:
  [runbooks/fable-story.md](runbooks/fable-story.md) plans and runs one `plan:fable` story, and
  [runbooks/fable-replan.md](runbooks/fable-replan.md) re-plans one step on Fable.

## Rules

- A document changes in the same pull request as the code it describes. A pull request that changes a documented
  behavior, contract or procedure and leaves its document unchanged is incomplete.
- A document claims only what is built. Planned work is named with the issue that tracks it, never described as if it
  existed.
- A document links to a decision record rather than restating its reasoning, so the reasoning has one home.
- A new document gets a line in this index, in the same change.

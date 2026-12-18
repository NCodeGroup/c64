# 1031. A change to a decision record is planned on Opus unless it meets a Fable criterion

- **Status:** Accepted (amended by 1048)
- **Date:** 2026-12-12
- **Deciders:** Marcin Polewski
- **Amends:** 1016

## Context

[ADR-1016](1016-fable-plans-the-timing-critical-stories-through-the-fable-planner-agent.md) decision 1 lists "anything
that changes a decision record" among the `plan:fable` stories, and decision 4 raises a `plan:opus` story that needs
"a change to a decision record" to `plan:fable`. Its Context justifies Fable by designs that are expensive to get wrong
and that no source settles: the clock and bus, raster timing, the Worker protocol, the SID's catch-up, the audio
pacing and the 1541. Most records that change are not such designs: a record that amends a process, a convention or a
tool choice, or that follows a source's finding, needs a plan no harder than the stories around it, and the clause sent
each of them to the weekly Fable allowance.

## Decision

1. **Writing, amending or superseding a decision record is no `plan:fable` criterion.** A story whose work includes a
   record is labelled by the rest of ADR-1016 decision 1: `plan:fable` only when its content, need or topic meets one
   of the other criteria, such as a timing-critical design, a design every later epic builds on or a Fable epic's
   kickoff story, and otherwise `plan:opus`, or `plan:pattern` when an earlier plan set the pattern.
2. **A story that needs a record is not raised.** ADR-1016 decision 4 raises a `plan:opus` story only when it needs a
   timing-critical design, and a re-plan of a step goes to Fable under decision 5 only when it needs one.
3. **A record that changes a Fable criterion is still the maintainer's decision.** The deciders sign it, as any record
   says, and a session stops and asks when the evidence argues against an accepted record, as `AGENTS.md` says.

## Options considered

- **Keep the clause (ADR-1016 as written).** Rejected: it sends process and convention records to Fable although no
  timing or architecture design is in them.
- **Narrow the clause to records about timing or architecture.** Rejected: the criteria already name those designs, so
  the clause would repeat them.
- **Drop the clause, so a record is planned by its content (chosen).**

## Consequences

- `AGENTS.md`, the original brief and `docs/runbooks/fable-replan.md` lose the clause.
- ADR-1016 stays as written beyond its status line, which names this record.

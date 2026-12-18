# 1048. A Fable story records decisions only and is sized before its Fable run

- **Status:** Accepted
- **Date:** 2026-12-18
- **Deciders:** Marcin Polewski
- **Amends:** 1016, 1031

## Context

[ADR-1016](1016-fable-plans-the-timing-critical-stories-through-the-fable-planner-agent.md) decision 1 labels
`plan:fable` the design that is timing-critical or that every later epic builds on, and each Fable epic's kickoff story;
its decision 4 raises a tier and never lowers one, and its decision 7 keeps each Fable run to one purpose.
[ADR-1031](1031-a-change-to-a-decision-record-is-planned-on-opus-unless-it-meets-a-fable-criterion.md) decision 1
labels a story that writes a decision record `plan:fable` when its content, need or topic meets one of those criteria.
None of them says how large a `plan:fable` story may be, or when its size is judged: a `/plan-fable` run finds that a
story doesn't fit one plan only once its planner has designed it.

Three `plan:fable` stories reached a `/plan-fable` run that found the story too large for one plan, and each was split
with `/decompose-issue`:

- [#340](https://github.com/NCodeGroup/c64/issues/340), the Worker's SID and its fill of the audio ring, was split into
  [#351](https://github.com/NCodeGroup/c64/issues/351) and [#353](https://github.com/NCodeGroup/c64/issues/353) on
  Opus and [#352](https://github.com/NCodeGroup/c64/issues/352), which kept its design and its code on Fable.
- #352, the audio ring and the pacing by it on the shared path, reached a run of its own, whose planner wrote and
  tested a prototype of the whole story before it found the story too large; the prototype is posted on #352 as
  `Autopilot:` comments. Its split is a `Record decisions` task on Fable,
  [#357](https://github.com/NCodeGroup/c64/issues/357), and three stories on Opus, #358 to #360.
- [#341](https://github.com/NCodeGroup/c64/issues/341), the AudioWorklet, its drift control and the page's audio,
  reached a run whose planner also built and tested a prototype of the whole story first. Its split is a
  `Record decisions` task, [#385](https://github.com/NCodeGroup/c64/issues/385), and three stories on Opus, #386 to
  #388. The planner's decisions, measurements and prototype are posted on #385 as `Autopilot:` comments.

The splits of #352 and #341 put the decisions in a `Record decisions` task and the code that builds them, with its
tests, in stories on Opus; #340's kept its design with its code in #352, which a second run split again. The limits a
story's size meets are about 30,000 characters of text a plan copies whole, which `AGENTS.md` sets for a story, and
the plan format's 65,000 characters for a `PLAN.md`.

## Decision

1. **A `plan:fable` story is decisions only.** It is a Task titled `Record decisions: <topic>`, as `/decompose-issue`
   step 2 names one: the decision record and the design-document text its decisions change, with no product code and
   no tests of product code. The code that builds the design is in `plan:opus` stories that it blocks. When an epic's
   stories are written, a story that meets a Fable criterion is written as that pair at once. An epic's kickoff story
   keeps the rule of `AGENTS.md` that writes it as two stories, its code with its tests and then its design documents:
   the documents are its `plan:fable` story, and its code, as all product code, is a `plan:opus` one.
2. **A story is sized before its Fable run.** Before Fable designs, a Sonnet subagent estimates the plan's size from
   `PLAN-CONTEXT.md`: the files the story creates and changes, its tests, its documents and records, and the texts a
   plan would copy whole. A session on another model has it estimate before it starts the Fable planner, and a session
   on Fable before it designs. The run stops before Fable designs, and names `/decompose-issue #<number>`, when the
   story holds product code or the estimate passes about 30,000 characters of copied text or the plan format's 65,000
   characters for a `PLAN.md`. The planner, too, estimates the plan's length before it designs in detail or builds a
   prototype, and returns the split at once when the plan won't fit; a session on another model asks for that in the
   task it gives the planner.
3. **A run that stops for size keeps its work.** The session posts the planner's decisions, and any prototype as a
   patch, as `Autopilot:` comments on the story's issue or on the `Record decisions` task its split files, as #352 and
   #385 hold them. A `Record decisions` task whose decisions such a posted Fable report already fixes is labelled
   `plan:opus` and planned on Opus, which writes them down; it never goes to Fable again.
4. **#385 takes `plan:opus`.** The report posted on #385 fixes each decision its body lists: what the drift error
   measures, who writes the audio status words, the ratio on the transfer path, when the page's audio is on and whether
   the AudioContext is suspended for a pause, how the transfer path's port reaches both ends, the latency setting and
   how the worklet's module is built; and it answers open question Q1 of [the SID's design](../designs/sid.md). Its
   plan writes them down on Opus.

These sentences give way. ADR-1016 decision 1's `plan:fable` tier holds the decisions of such a design, never its code,
and decision 4's "A tier is raised, never lowered" holds except for decision 3 above. ADR-1016 decision 7, as
[ADR-1032](1032-fable-runs-through-the-templates-plan-fable-and-replan-fable.md) decision 4 reads it, takes the sizing
of decision 2 before each run. ADR-1031 decision 1 holds except that a `Record decisions` task whose decisions a posted
Fable report fixes is `plan:opus` whatever its topic. The rest of ADR-1016, ADR-1031, ADR-1032 and
[ADR-1034](1034-marcin-starts-a-fable-run-from-a-claude-code-session-on-any-model.md) holds.

## Options considered

- **ADR-1016 and ADR-1031 as written.** Rejected: a `plan:fable` story holds its design and its code, and a run finds
  its size only once Fable has designed it; three runs in a row ended in a split, and two built and tested a prototype
  of the whole story first.
- **A size check before the run, with the code kept in the story.** Rejected: every split the three runs ended in
  planned the code and its tests on Opus, and #352, which kept its design with its code, split again.
- **A `Record decisions` task on Fable even when a posted report fixes its decisions.** Rejected: a second run derives
  again what a first run reached and posted, and Opus writes it down from the report.
- **Decisions only, a size check first, and a stopped run's work kept (chosen).**

## Consequences

- `AGENTS.md`'s "Model routing and Fable budget" section states the three rules.
- ADR-1016 and ADR-1031 stay as written beyond their status lines, which name this record.
- An epic holds a `Record decisions` task for each Fable design, and its code stories wait on it.
- A `plan:fable` story that holds product code stops at the size check of decision 2 and is split with
  `/decompose-issue` before Fable designs.
- The template's `/plan-fable` does not size a story itself: a session takes the check from `AGENTS.md`, and
  [NCodeGroup/project-template#1577](https://github.com/NCodeGroup/project-template/issues/1577) asks the template
  for the same.
- This record holds no budget figure: the ledger in the planning repository holds each run's, as `AGENTS.md` says.

## References

- [ADR-1016](1016-fable-plans-the-timing-critical-stories-through-the-fable-planner-agent.md): the planning tiers and
  the Fable budget.
- [ADR-1031](1031-a-change-to-a-decision-record-is-planned-on-opus-unless-it-meets-a-fable-criterion.md): a change to a
  decision record is planned on Opus unless it meets a Fable criterion.
- [ADR-1032](1032-fable-runs-through-the-templates-plan-fable-and-replan-fable.md) and
  [ADR-1034](1034-marcin-starts-a-fable-run-from-a-claude-code-session-on-any-model.md): how a Fable run starts and
  stays small.
- The Fable reports and prototypes posted on [#352](https://github.com/NCodeGroup/c64/issues/352) and
  [#385](https://github.com/NCodeGroup/c64/issues/385).

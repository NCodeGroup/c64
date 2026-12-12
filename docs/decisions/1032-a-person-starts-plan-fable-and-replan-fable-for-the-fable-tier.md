# 1032. A person starts /plan-fable and /replan-fable for the Fable tier, in place of the Fable planner agent

- **Status:** Accepted
- **Date:** 2026-12-12
- **Deciders:** Marcin Polewski
- **Amends:** 1016

## Context

[ADR-1016](1016-fable-plans-the-timing-critical-stories-through-the-fable-planner-agent.md) decision 2 runs Fable
only through the `fable-planner` agent, started by a Sonnet session that follows `docs/runbooks/fable-story.md` or
`docs/runbooks/fable-replan.md`, and rejects a custom `/` command on Fable because no command ran on that model.

The project template's
[ADR-0908](project-template/0908-a-person-starts-plan-fable-and-replan-fable-to-plan-on-fable.md), which amends its
ADR-0097, adds two Claude Code commands that run on Fable and that only a person starts. `/plan-fable` plans any work
in a worktree of its own and writes `PLAN.md`, handing the reading that only gathers facts to Sonnet subagents.
`/replan-fable` re-plans one step marked `[?]` or `[!]`, twice at most. Each stops when its session doesn't run on
Fable, and a cloud session keeps its own model, so each runs in a local Claude Code session on Fable.
`/orchestrate-plan` executes the plan on Sonnet, as for any plan. The agent and the runbooks do by hand what the two
commands do: the checks, the worktree, the context pack, the plan, the snapshot and the re-plan.

## Decision

1. **Marcin plans a `plan:fable` story with `/plan-fable #<n>` and re-plans a step with `/replan-fable N`,** in
   Claude Code, from a session that runs on Fable. No agent, runbook, coordinating command or other session starts
   either, and no `plan:fable` story is planned on another model, as ADR-1016 decision 6 says. This replaces
   ADR-1016 decision 2.
2. **The `fable-planner` agent and the two runbooks do not exist.** The plan a Fable run writes goes through the
   template's commands: `/orchestrate-plan` on Sonnet, then `/review-plan-diff`, `/ship-plan` and `/finish-plan`.
3. **The ladder has one order for every tier.** Opus re-plans a step marked `[?]` or `[!]` up to twice; after that,
   or when a re-plan needs a timing-critical design, Marcin runs `/replan-fable N` on the step, which re-plans it up
   to twice. In a `plan:fable` story he runs it on a step as soon as it is marked. After two Fable re-plans of one
   step that still fails, the session stops and asks him. This replaces ADR-1016 decision 5.
4. **The tiers, the size of a Fable run and the ledger hold.** Decisions 1, 3, 4, 6, 7 and 8 of ADR-1016 stay: the
   commands have Sonnet subagents write `PLAN-CONTEXT.md`, and after each Fable run Marcin, or a Sonnet session he
   asks, adds a line to the ledger comment on the initiative.

## Options considered

- **Keep the agent and the runbooks (ADR-1016 as written).** Rejected: a Sonnet session coordinates what a person
  asks in one command, and the agent's and the runbooks' text repeats what the commands hold, so a change to the
  commands leaves it behind.
- **Two commands that a person starts, with the tiers and the ledger kept (chosen).**

## Consequences

- `AGENTS.md` names the two commands where its rules name Fable, and lists no override of ADR-0097: ADR-0908 amends
  that record itself and holds the commands, so ADR-1016's line `Supersedes: project-template ADR-0097, in part` has no
  part of ADR-0097 left to override.
- `/run-issues`, `/run-issues-all-in` and `/run-epic` plan on Opus and take no `plan:fable` story, as ADR-1016's
  consequences say; ADR-0908 has none of them hand a stage to Fable.
- A session that doesn't run on Fable, such as a Copilot session or a cloud session, plans no `plan:fable` story:
  each command stops and says to run `/model fable`.
- The original brief, `docs/designs/emulator-prompt.md`, keeps its text on the agent and the runbooks as history,
  which `AGENTS.md` says the decision records override.
- ADR-1016 stays as written beyond its status line, which names this record.

## References

- [ADR-1016](1016-fable-plans-the-timing-critical-stories-through-the-fable-planner-agent.md): the tiers, the ladder
  and the ledger.
- The template's [ADR-0097](project-template/0097-planning-runs-on-opus-and-every-other-stage-on-sonnet.md) and
  [ADR-0908](project-template/0908-a-person-starts-plan-fable-and-replan-fable-to-plan-on-fable.md).

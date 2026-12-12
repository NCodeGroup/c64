# 1032. Fable runs through the template's /plan-fable and /replan-fable

- **Status:** Accepted
- **Date:** 2026-12-12
- **Deciders:** Marcin Polewski
- **Amends:** 1016

## Context

[ADR-1016](1016-fable-plans-the-timing-critical-stories-through-the-fable-planner-agent.md) has Fable plan each
`plan:fable` story and the re-plans the escalation ladder sends to it, through a `fable-planner` agent that a Sonnet
session starts while it follows a runbook in `docs/runbooks/`, and it rejects a `/` command on Fable because no template
command runs on it. The template ships two Claude Code commands that run on Fable
([ADR-0908](project-template/0908-a-person-starts-plan-fable-and-replan-fable-to-plan-on-fable.md)): `/plan-fable` plans
any work, an issue included, and writes the usual `PLAN.md`, and `/replan-fable` re-plans one step that two re-plans on
Opus left failing, or that needs a design Opus can't settle. A person starts each. Each stops when its session isn't on
Fable, hands the reading that only gathers facts to Sonnet subagents, which write `PLAN-CONTEXT.md`, and leaves
executing, reviewing and landing to the commands that run on Sonnet. The agent and the runbooks do the same work by
hand, with their own copy of the plan format and the re-plan rules, which the template's commands keep current.

## Decision

1. **Marcin starts each Fable run with a template command,** in a Claude Code session on Fable: `/plan-fable #<n>` plans
   one `plan:fable` story, an epic's kickoff story included, and `/replan-fable <N>` re-plans one step. No coordinating
   command and no agent of the project's own starts a Fable run, and the project keeps no runbook for one.
2. **A Fable plan runs as any plan:** `/orchestrate-plan` executes it on Sonnet, and `/review-plan-diff`, `/ship-plan`,
   `/run-feedback` and `/finish-plan` review and land it, as for a `plan:opus` story.
3. **The ladder is the template's, on every tier:** `/orchestrate-plan`, or the coordinator of `/run-issues`, re-plans a
   step marked `[?]` or `[!]` on Opus up to twice; after that, or when a re-plan needs a timing-critical design, Marcin
   runs `/replan-fable <N>`, which re-plans the step on Fable up to twice; a step that still fails after that stops the
   session, which asks Marcin. Every escalation carries the failing output, the oracle's first difference and what the
   earlier re-plans tried.
4. **A Fable run stays small as the commands keep it:** one run plans one story or re-plans one step, and its Sonnet
   subagents gather the story's acceptance, the files involved, the failing output and the cited passages of the sources
   into `PLAN-CONTEXT.md`. A source that `docs/references/` lacks is summarized there ahead of time by a Sonnet session,
   or by a step of the plan from the facts and sources the plan gives. A kickoff story's plan writes the epic's design
   documents in its steps, and Marcin, or a Sonnet session he asks, refines the epic's `## Proposed stories` from them
   before `/decompose-issue` files its stories.
5. **The tiers, the allowance and the ledger hold as ADR-1016 says.** After each `/plan-fable` or `/replan-fable` run,
   Marcin, or a Sonnet session he asks, adds its line to the ledger comment in the planning repository.

## Options considered

- **The `fable-planner` agent and the runbooks (ADR-1016 as written).** Rejected: a coordinating session follows a
  runbook for what one command does, and the project keeps its own copy of rules the template's commands keep current.
- **Fable re-plans every failed step of a `plan:fable` story, as ADR-1016 decision 5 says.** Rejected:
  `/orchestrate-plan` hands each re-plan to Opus, so keeping that rule takes a coordinator of the project's own; a step
  of a plan Fable designed is re-planned within that design, which Opus settles in most cases, and `/replan-fable` takes
  the rest.
- **The template's commands, started by Marcin, with the project's tiers and ledger (chosen).**

## Consequences

- ADR-1016 decisions 2, 5 and 7 read as this record says, and its decisions 1, 3, 4, 6 and 8 hold. ADR-1016 stays as
  written beyond its status line, which names this record.
- `AGENTS.md`'s "Model routing and Fable budget" section and the original brief name the commands, and the repository
  holds no `fable-planner` agent and no `docs/runbooks/` folder.
- A Fable run needs a Claude Code session on Fable: each command stops in a session on another model and says to run
  `/model fable` first, as ADR-0908 decision 4 says. A session in another tool does everything but a Fable run.
- No coordinator writes the ledger, so its line is a step Marcin takes, or asks a Sonnet session to take, after each
  run.

## References

- [ADR-1016](1016-fable-plans-the-timing-critical-stories-through-the-fable-planner-agent.md): the planning tiers and
  the Fable budget.
- [ADR-1031](1031-a-change-to-a-decision-record-is-planned-on-opus-unless-it-meets-a-fable-criterion.md): a change to a
  decision record is planned on Opus unless it meets a Fable criterion.
- The template's [ADR-0908](project-template/0908-a-person-starts-plan-fable-and-replan-fable-to-plan-on-fable.md) and
  [ADR-0097](project-template/0097-planning-runs-on-opus-and-every-other-stage-on-sonnet.md).
- [The original brief](../designs/emulator-prompt.md), "Which model runs what" and "Fable budget".

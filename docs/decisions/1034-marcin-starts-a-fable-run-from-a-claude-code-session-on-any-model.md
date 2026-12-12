# 1034. Marcin starts a Fable run from a Claude Code session on any model

- **Status:** Accepted
- **Date:** 2026-12-12
- **Deciders:** Marcin Polewski
- **Amends:** 1016, 1032

## Context

[ADR-1032](1032-fable-runs-through-the-templates-plan-fable-and-replan-fable.md) decision 1 has Marcin start each Fable
run with the template's `/plan-fable` or `/replan-fable` in a Claude Code session on Fable, and
[ADR-1016](1016-fable-plans-the-timing-critical-stories-through-the-fable-planner-agent.md) decision 2 reads as it
says. The template's
[ADR-0909](project-template/0909-a-session-on-any-model-starts-plan-fable-which-hands-the-planning-to-a-subagent-on-fable.md)
has both commands run from a session on any model: a session on Fable plans itself, and a session whose system prompt
names another model, such as a Claude Code cloud session, gathers the facts with Sonnet subagents, hands the planning
to one subagent on Fable through the Agent tool, relays its questions and does the dry run, the commits and the posts
itself. Either command stops and says so where Fable isn't available. A cloud session keeps its own model whatever a
command's front matter names, so a rule that asks for a session on Fable keeps Marcin from starting a Fable run there.

## Decision

1. **Marcin starts each Fable run from a Claude Code session on any model,** with `/plan-fable #<n>` or
   `/replan-fable <N>`, as ADR-0909 says: a session on Fable plans itself, and a session on another model coordinates
   while one subagent on Fable plans. ADR-1032 decision 1 and ADR-1016 decision 2 read this way, and the rest of both
   holds: Marcin alone starts a Fable run, and no coordinating command and no agent of the project's own starts one.
2. **The plan is written on Fable or not at all.** Where the session can't start a subagent on Fable, or Fable isn't
   available, the command stops and says so, as ADR-0909 decision 5 says, and the story or step waits, as ADR-1016
   says of a model that isn't available.

## Options considered

- **Keep a session on Fable (ADR-1032 as written).** Rejected: the template's commands run from a session on any
  model, and the rule keeps Marcin from starting a Fable run in a cloud session, whose model a command's front matter
  doesn't set.
- **The template's commands, started from a Claude Code session on any model (chosen).**

## Consequences

- `AGENTS.md`'s "Model routing and Fable budget" section and the original brief say that either command runs from a
  session on any model and stops only where Fable isn't available.
- ADR-1016 and ADR-1032 stay as written beyond their status lines, which name this record.
- A question the Fable planner asks, and a step the dry run fails, pass through the coordinating session, as ADR-0909
  says, so a run from a session on another model takes a message to the planner and back for each.

## References

- [ADR-1032](1032-fable-runs-through-the-templates-plan-fable-and-replan-fable.md): Fable runs through the template's
  `/plan-fable` and `/replan-fable`.
- [ADR-1016](1016-fable-plans-the-timing-critical-stories-through-the-fable-planner-agent.md): the planning tiers and
  the Fable budget.
- The template's
  [ADR-0909](project-template/0909-a-session-on-any-model-starts-plan-fable-which-hands-the-planning-to-a-subagent-on-fable.md)
  and [ADR-0908](project-template/0908-a-person-starts-plan-fable-and-replan-fable-to-plan-on-fable.md).
- [The original brief](../designs/emulator-prompt.md), "How Marcin starts each kind of work".

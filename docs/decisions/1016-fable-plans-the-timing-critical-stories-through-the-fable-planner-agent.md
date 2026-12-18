# 1016. Fable plans the timing-critical stories, through the Fable planner agent

- **Status:** Accepted (amended by 1031, 1032, 1034 and 1048)
- **Date:** 2026-12-06
- **Deciders:** Marcin Polewski
- **Supersedes:** project-template ADR-0097, in part: a `plan:fable` story is planned on Fable, not on Opus

## Context

The template plans on Opus and runs every other stage on Sonnet
([ADR-0097](project-template/0097-planning-runs-on-opus-and-every-other-stage-on-sonnet.md)). Some of this project's
designs are expensive to get wrong and no source settles them: the clock and bus, the VIC-II's raster and bus timing,
the Worker protocol, the SID's catch-up, the audio pacing, the 1541's rotation and serial bus. A stronger model,
Fable, plans those better, but it is available only in Claude Code, only to Marcin, and within a weekly allowance.
No built-in command runs on it.

## Decision

1. **Every story carries one tier label,** set when its epic's stories are written:
   - `plan:fable`: design that is timing-critical or that every later epic builds on, each Fable epic's kickoff
     story, and anything that changes a decision record.
   - `plan:opus`: work whose design a port, the oracle or an earlier design document mostly settles.
   - `plan:pattern`: another member of a family whose first plan is committed as `docs/plans/<family>-<name>.md` and
     named on a `Pattern plan:` line in the story.
2. **Fable runs only through the template's `/plan-fable` and `/replan-fable`,** which Marcin starts in a Claude Code
   session on Fable ([ADR-1032](1032-fable-runs-through-the-templates-plan-fable-and-replan-fable.md)): `/plan-fable`
   plans one `plan:fable` story, `/replan-fable` re-plans one step. No agent, runbook or coordinating command starts
   a Fable run.
3. **Everything else runs as the template says:** `plan:opus` and `plan:pattern` stories are planned by the built-in
   commands on Opus, and executing, reviewing, landing and feedback run on Sonnet.
4. **A tier is raised, never lowered.** A `plan:pattern` story that does not fit its example becomes `plan:opus`; a
   `plan:opus` story that needs a timing-critical design or a change to a decision record becomes `plan:fable`, and
   its session stops.
5. **The ladder:** Opus re-plans a failed step of its stories up to twice, then the step goes to Fable through
   `/replan-fable`. In a `plan:fable` story the executor retries a failed step up to twice with the oracle's first
   difference, Fable re-plans it, and after two Fable re-plans that still fail the session asks Marcin.
6. **A missing model stops the session.** Nothing is planned on a weaker model to get around a limit, and a spent
   weekly allowance means Fable's stories wait.
7. **Each Fable run is one purpose and small:** a Sonnet subagent first writes `PLAN-CONTEXT.md`, the story's
   acceptance, files, failing output and cited source passages, and the planner opens other files only when that is
   not enough. Source summaries, context packs, issue filing, runbooks, execution, reviews and landing never use
   Fable.
8. **A ledger comment on the initiative,** in the private planning repository, gets one line per Fable run; the
   weekly budget is measured from it.

## Options considered

- **The template's routing alone, Opus for every plan.** Rejected: the designs named above are where a wrong plan
  costs weeks of execution.
- **Fable for every plan.** Rejected: the allowance does not cover it, and a port's plan gains little.
- **Fall back to Opus when the allowance is spent.** Rejected: the story's tier says which model its design needs;
  waiting a week costs less than a wrong design.
- **A custom `/` command on Fable.** Rejected: the template's commands name their models, and the one tool that has
  Fable reaches it through an agent.
- **Three tiers, Fable through one agent (chosen).**

## Consequences

- `AGENTS.md` lists this override and carries the rules in a section of its own, so every session in every tool
  follows them.
- `/run-epic` and `/run-issues` plan on Opus, so they run on an epic only for stories that are not `plan:fable`, or
  once those have their pull requests open.
- A session in a tool without Fable can do everything but plan a `plan:fable` story.
- The test harnesses turn decisions into labour: once a step has a pass or fail check, the executor works alone, and
  Fable's share shrinks as the oracle's scope grows.

## References

- [The original brief](../designs/emulator-prompt.md), "Which model runs what", and "Fable budget".
- The template's [ADR-0003](project-template/0003-agent-work-is-planned-on-a-frontier-model-and-executed-on-a-cheaper-one.md)
  and [ADR-0057](project-template/0057-planning-is-private-and-execution-is-public.md).

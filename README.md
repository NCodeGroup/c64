# NCode C64

A fully compatible Commodore 64 emulator for the web, exact to the cycle, in TypeScript and WebAssembly.

[//]: # "Badges: to show the CI status, add this line below, with the repository's owner and name:"
[//]: # "[![CI](https://github.com/OWNER/REPO/actions/workflows/ci.yml/badge.svg)](https://github.com/OWNER/REPO/actions/workflows/ci.yml)"
[//]: # "Badges: to show the OpenSSF Scorecard, add this line below, with the repository's owner and name:"
[//]: # "[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/OWNER/REPO/badge)](https://scorecard.dev/viewer/?uri=github.com/OWNER/REPO)"
[//]: # "Badges: once the project is registered at bestpractices.dev, record its number as docs/best-practices-criteria.md says, then add the OpenSSF Best Practices badge that page shows."

Issues and discussion are welcome, and code is by invitation while the design settles, as [CONTRIBUTING.md](CONTRIBUTING.md) says.

## Goal

The goal is an open-source Commodore 64 emulator that runs in a web browser and behaves as the real machine does in every clock cycle, so that demos, fast loaders and copy-protected disks that depend on exact timing work. It should look, sound and feel like a real C64 on a real television, and run at exactly the machine's own speed on today's desktop and mobile browsers.

As designed, and built epic by epic:

- **The core** is TypeScript that runs as plain JavaScript in a Worker: the 6510, the VIC-II, the CIAs, the PLA, a true 1541, the Datasette and the cartridges. The SID is libresidfp compiled to WebAssembly.
- **The page** is React and MUI, and draws the screen with WebGL2, with an optional CRT look.
- **Every chip is checked against independent sources:** public test suites, and a per-cycle trace compared with VirtualC64's.

[The design](docs/designs/emulator-design.md) describes the whole of it, and [the decision records](docs/decisions/README.md) say why.

## Status

The design is written and the emulator is being built. The repository holds the design documents, the decision records, the source summaries in [docs/references/](docs/references/), the lookup tables in [docs/lookups/](docs/lookups/README.md) with their tests, and the workspace the emulator is built in. Its `core` package holds the master clock, the state layout and the 6510, which passes every file of SingleStepTests and Klaus Dormann's functional test; its `web` package holds the first page, which runs the machine in a Worker on the ROM images its ROM manager keeps in your browser, takes a `.prg` you pick and plays it; the other packages hold only their manifests and, in `embed`, an entry module and its build settings. [ROADMAP.md](ROADMAP.md) lists the nine epics that build it, each with its issue.

## Site

The emulator's home is <https://c64.ncode.io/>. [.github/workflows/pages.yml](.github/workflows/pages.yml) builds the page and publishes it there with GitHub Pages on every push to `main`, then checks the live site: Cloudflare's proxy in front of it adds the headers that make the page cross-origin isolated ([the decision](docs/decisions/1004-the-site-is-github-pages-behind-cloudflare-which-adds-the-isolation-headers.md)). Its About page, at <https://c64.ncode.io/about/>, links the source at the commit the site was built from, and its `licenses.txt` holds [NOTICE.md](NOTICE.md) and the licence texts ([the decision](docs/decisions/1000-the-project-is-licensed-under-gpl-3-0-or-later.md)).

## ROMs

NCode C64 never ships or downloads Commodore's ROMs. You supply your own KERNAL, BASIC, character and 1541 ROM images, which stay in your browser's storage and are sent nowhere ([the decision](docs/decisions/1011-commodores-roms-come-from-the-user-a-local-folder-or-ci-secrets.md)). For a visitor without them, the design includes the free MEGA65 Open ROMs as a built-in profile, which runs machine-code programs but not BASIC programs or disks ([the decision](docs/decisions/1012-the-site-offers-the-mega65-open-roms-as-a-free-rom-profile.md)).

## Trademarks

Commodore 64 is a trademark of its owner. NCode C64 is not affiliated with or endorsed by that owner, and uses the name only to say which machine it emulates.

## Development

The quickest way to start is the dev container: open the repository in a GitHub Codespace, or in VS Code with the Dev Containers extension, and [.devcontainer/devcontainer.json](.devcontainer/devcontainer.json) installs PowerShell 7 and the project's tools and packages, so the commands below run as they are. [CONTRIBUTING.md](CONTRIBUTING.md) says what to install without it.

Run from the repository root in PowerShell 7.6 or later:

| Task | Command |
|---|---|
| Build | `pnpm run build` |
| Test | `pnpm run test` |
| Lint and check the formatting | `pnpm run lint` |
| Format, with Biome's safe fixes | `pnpm run format` |
| Run the page on Vite's dev server, cross-origin isolated | `pnpm --filter @ncode-c64/web run dev` |
| Serve the page's build, from `packages/web/dist/`, cross-origin isolated | `pnpm --filter @ncode-c64/web run preview` |
| Serve the page's build without the isolation headers, so it runs on the transfer path | `pnpm --filter @ncode-c64/web run preview:transfer` |

## AI-Assisted Workflow

This repository is set up for plan-then-execute coding: Claude Opus plans each change into `PLAN.md`, a cheaper model executes it one verified step at a time, and any step that needs a decision goes back to Opus. The stories whose design is timing-critical are planned on a stronger model, as the section "Model routing and Fable budget" of [AGENTS.md](AGENTS.md) says. [AGENTS.md](AGENTS.md) is the index of the instructions every agent follows.

Work in Claude Code or GitHub Copilot, and switch whenever you like: both have the same commands, and `PLAN.md` is the only state they share, so one can plan and the other execute. Each bills its own subscription.

| Tool | Plan | Execute | Re-plan one step | Review | Land, then finish |
|---|---|---|---|---|---|
| Claude Code | `/plan-feature <what to build>` (or `/plan-bugfix`, `/plan-refactor`, `/plan-tests`, …), or `/plan-issue #42` for an issue, then review `PLAN.md` | `/orchestrate-plan` | `/replan-step N` | `/review-plan-diff` | `/ship-plan`, then `/finish-plan` |
| Copilot Chat in VS Code | The Copilot Planner agent on Opus, or `/plan-feature` or `/plan-issue #42` | Run all steps with subagents, or Execute next step | Re-plan with the planner | Review the work | `/ship-plan`, then `/finish-plan` |
| Copilot CLI | `copilot --model claude-opus-5.5`, then `/plan-feature` or `/plan-issue #42` | `/model claude-sonnet-5.5`, then `/orchestrate-plan` | `/replan-step N` | `/review-plan-diff` | `/ship-plan`, then `/finish-plan` |

In Claude Code, plan in Accept edits mode and execute in Auto. A `plan:fable` story is planned on Fable with `/plan-fable #<number>`, and `/orchestrate-plan` executes it as it does any plan; `/replan-fable N` re-plans a step on Fable once Opus re-planned it twice without success.

Each plan gets its own git worktree under `.claude/worktrees/`, in every tool, so several sessions can work on different plans at once.

The workflow files come from a Copier template, which owns them: never edit `.template/`, `.template-version`, `.githooks/pre-push`, `.github/instructions/project-template.instructions.md`, `.copier-answers.yml`, `CLAUDE.md`, `.claude/rules/agents.md` or the commands, agents and skills the template generates. To change how agents work here, edit `AGENTS.md` or a file it lists. To pull in template improvements, run `.\.template\Update-Project.ps1`: it updates itself, replaces the template's files, merges template changes into the shared settings files, and never touches `AGENTS.md` or this README. To plan the update first, with a trial run, the project files that need changing and the checks, run `/plan-template-update`. The weekly `template-update` workflow opens an issue, labeled `template-update`, when a newer template version is out, and closes it once the project has updated; `/plan-issue` plans it.

## Project

- [CONTRIBUTING.md](CONTRIBUTING.md): how to set up, build, test and propose a change.
- [SECURITY.md](SECURITY.md): how to report a vulnerability privately.
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), [GOVERNANCE.md](GOVERNANCE.md) and [ROADMAP.md](ROADMAP.md): how we work together, who decides, and where the project is going.
- [docs/architecture.md](docs/architecture.md) and [docs/assurance-case.md](docs/assurance-case.md): how the project is built, and why it meets its security requirements.
- [docs/designs/emulator-design.md](docs/designs/emulator-design.md), [docs/designs/cpu.md](docs/designs/cpu.md), [docs/designs/vic-ii.md](docs/designs/vic-ii.md) and [docs/designs/sid.md](docs/designs/sid.md): the design of the emulator, of its CPU, of its VIC-II and of its SID.
- [docs/decisions/](docs/decisions/README.md): the decisions behind the design, the project's and the template's.
- [docs/references.md](docs/references.md) and [docs/lookups/](docs/lookups/README.md): every source the design rests on, and the data tables taken from them.
- [NOTICE.md](NOTICE.md): the upstream projects NCode C64 builds on, with their licences.
- [docs/replies.md](docs/replies.md): the replies the maintainers post to people outside the project.
- `CHANGELOG.md`: in the Keep a Changelog format, what the product does until its first stable release, while `AGENTS.md`'s Landing section says `pre-release: untracked`, and what changed in each release from then on. The first plan creates it.

## License

NCode C64 is licensed under `GPL-3.0-or-later`, an SPDX license expression; [LICENSE.txt](LICENSE.txt) holds its text. [NOTICE.md](NOTICE.md) credits the upstream projects it builds on, each under its own licence.

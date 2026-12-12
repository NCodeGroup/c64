### Added

- `node tools/ci-timing.mjs` prints how long the newest completed runs of a workflow took, `ci.yml` and 10 runs by default: each run's wall time, each job's time and each step of 30 seconds or more, then each job's median and longest time; `--workflow`, `--runs` and `--input` pick the workflow, the number of runs and a saved JSON file instead of GitHub.
- CI caches the oracle's whole build tree, keyed by the runner image, the lock and patches and the runner's sources, so a change to the runner's sources recompiles only the runner, and MSVC compiles the oracle's files in parallel with `/MP`.

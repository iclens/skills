# icLens Skills

Agent skills for [icLens](https://iclens.io) on the Internet Computer. Most
work with or without an Astelon, the shared workspace for a team. Each skill teaches a coding agent one task end to end,
including the mistakes that break it. Every skill is written from the source
of the tools it describes.

| Skill | Use it to |
| --- | --- |
| [connect-iclens-application](skills/connect-iclens-application/SKILL.md) | Preview a setup code, review the build and verify each canister and site separately |
| [instrument-icp-canister](skills/instrument-icp-canister/SKILL.md) | Add Rust or Motoko instrumentation to a release and check business outcomes, coverage and upgrades |
| [instrument-icp-frontend](skills/instrument-icp-frontend/SKILL.md) | Collect visitor data with consent and configure events, Goals, source maps, flags, surveys and replay |
| [check-telemetry-sender](skills/check-telemetry-sender/SKILL.md) | Diagnose missing telemetry by checking the sender, deployment, network and store permissions |
| [iclens-grafana-and-prometheus](skills/iclens-grafana-and-prometheus/SKILL.md) | Chart Performance in Grafana and check the health of Prometheus scrapes and upstream reads |
| [iclens-alerts](skills/iclens-alerts/SKILL.md) | Choose an application alert or draft a custom rule for review |
| [investigate-iclens-application](skills/investigate-iclens-application/SKILL.md) | Investigate a slow or failing application and distinguish missing evidence from a confirmed cause |
| [investigate-with-astelon](skills/investigate-with-astelon/SKILL.md) | Answer workspace questions with read-only OQL queries over ICP MCP |
| [iclens-tutor](skills/iclens-tutor/SKILL.md) | Learn one step at a time, from public inspection to workspace setup and permissions |
| [prepare-iclens-cloud-engine](skills/prepare-iclens-cloud-engine/SKILL.md) | Check Cloud Engine placement and call safety, then verify an optional reviewed Rust or Motoko build |
| [investigate-iclens-website](skills/investigate-iclens-website/SKILL.md) | Explain changes in website conversion, visits, browser speed, errors and feature tests from existing evidence |
| [operate-iclens-canister](skills/operate-iclens-canister/SKILL.md) | Review one canister’s health, permissions, upgrade or recovery plan before a person acts |

## Install

With the [skills CLI](https://www.npmjs.com/package/skills):

```bash
npx skills add iclens/skills
```

In Claude Code, as one plugin:

```bash
claude plugin marketplace add iclens/skills
claude plugin install iclens@iclens
```

Or copy a skill's folder into your agent's skills folder, for example
`.claude/skills/instrument-icp-canister/`.

The skills work alongside the Internet Computer's own skills
([dfinity/icskills](https://github.com/dfinity/icskills)), which cover
icp-cli, stable memory and Motoko in general.

## Format

Each skill follows the [Agent Skills](https://agentskills.io/specification)
format: `skills/<name>/SKILL.md`, with frontmatter that names when to use the
skill and when not to. Test prompts for each skill are in
`evaluations/<name>.json`, and the files some of them need are in
`evaluations/fixtures/`.

Run `node evaluations/check.mjs` for a dependency-free structural check.
For the public pull request checks, use Node 24.22.2 and Cargo, then run
`npm ci --ignore-scripts` and `npm test`. These checks use no model account.

See the [evaluation guide](evaluations/README.md) for the offline schedule,
local integration tests and scoring rules. The optional
`node evaluations/run.mjs SKILL ["CASE NAME"]` uses your Claude account.

## Contributing

One skill per pull request. Test every command in the skill on a clean
project before opening it, and add evaluation cases for each mistake the skill
lists. Questions: hello@iclens.io.

## License

Apache-2.0

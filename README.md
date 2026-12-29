# icLens Skills

Agent skills for [icLens](https://iclens.io) on the Internet Computer. Most
work with or without an Astelon, the shared workspace for a team. Each skill teaches a coding agent one task end to end,
including the mistakes that break it. Every skill is written from the source
of the tools it describes.

| Skill | Use it to |
| --- | --- |
| [connect-iclens-application](skills/connect-iclens-application/SKILL.md) | Preview a setup code, review the build and verify each canister and site separately |
| [instrument-icp-canister](skills/instrument-icp-canister/SKILL.md) | Build icLens into a Rust or Motoko canister's normal release, with business outcomes and a coverage check in CI |
| [instrument-icp-frontend](skills/instrument-icp-frontend/SKILL.md) | Measure a site's real visits with `@iclens/rum`: consent first, one reviewed list of names |
| [check-telemetry-sender](skills/check-telemetry-sender/SKILL.md) | Diagnose missing telemetry by checking the sender, deployment, network and store permissions |
| [iclens-grafana-and-prometheus](skills/iclens-grafana-and-prometheus/SKILL.md) | Chart Performance data in Grafana, and scrape a canister with Prometheus |
| [iclens-alerts](skills/iclens-alerts/SKILL.md) | Choose or draft an alert for an application, with or without an Astelon, and hand it to a person to save |
| [investigate-iclens-application](skills/investigate-iclens-application/SKILL.md) | Find out why an app is slow or failing: from an alert to the evidence, the cause and, on request, a fix for review |
| [investigate-with-astelon](skills/investigate-with-astelon/SKILL.md) | Answer questions about a team's canisters from their Astelon over ICP MCP |
| [iclens-tutor](skills/iclens-tutor/SKILL.md) | Guide a newcomer through icLens one step at a time |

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

## Renamed skills

`astelon-alert-rules` is now `iclens-alerts`, and
`astelon-grafana-and-prometheus` is now `iclens-grafana-and-prometheus`. If you
installed the old ones, remove their folders and add the new ones.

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

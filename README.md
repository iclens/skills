# icLens Skills

Agent skills for [icLens](https://iclens.io) and icLens Astelon on the
Internet Computer. Each skill teaches a coding agent one task end to end,
including the mistakes that break it. Every skill is written from the source
of the tools it describes.

| Skill | Use it to |
| --- | --- |
| [connect-iclens-application](skills/connect-iclens-application/SKILL.md) | Build an app from a console setup code with no source change, then verify what arrived from each canister and site |
| [instrument-rust-canister](skills/instrument-rust-canister/SKILL.md) | Add metrics, logs and traces to a Rust canister and send them to an Astelon |
| [instrument-motoko-canister](skills/instrument-motoko-canister/SKILL.md) | Add metrics, logs and traces to a Motoko canister and send them to an Astelon |
| [check-telemetry-sender](skills/check-telemetry-sender/SKILL.md) | Work out why a canister's telemetry is not arriving, and fix it |
| [monitor-icp-frontend](skills/monitor-icp-frontend/SKILL.md) | Measure a site's real visits with `@iclens/rum`, consent first |
| [astelon-grafana-and-prometheus](skills/astelon-grafana-and-prometheus/SKILL.md) | Chart an Astelon's metrics in Grafana, and scrape a canister with Prometheus |
| [astelon-alert-rules](skills/astelon-alert-rules/SKILL.md) | Draft alert and recording rules, and hand them to a person to save |
| [investigate-with-astelon](skills/investigate-with-astelon/SKILL.md) | Answer questions about a team's canisters from their Astelon over ICP MCP |
| [iclens-tutor](skills/iclens-tutor/SKILL.md) | Guide a newcomer through icLens one step at a time |

## Install

With the [skills CLI](https://www.npmjs.com/package/skills):

```bash
npx skills add iclens/skills
```

Or copy a skill's folder into your agent's skills folder, for example
`.claude/skills/instrument-rust-canister/`.

The skills work alongside the Internet Computer's own skills
([dfinity/icskills](https://github.com/dfinity/icskills)), which cover
icp-cli, stable memory and Motoko in general.

## Format

Each skill follows the [Agent Skills](https://agentskills.io/specification)
format: `skills/<name>/SKILL.md`, with frontmatter that names when to use the
skill and when not to. Test prompts for each skill are in
`evaluations/<name>.json`.

## Contributing

One skill per pull request. Test every command in the skill on a clean
project before opening it, and add evaluation cases for each mistake the skill
lists. Questions: hello@iclens.io.

## License

Apache-2.0

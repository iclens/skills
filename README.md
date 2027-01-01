# icLens Skills

**Release candidate.** Default-branch installs track changes on `main`.
See [release checks](evaluations/RELEASE.md) for what has been verified.

Twelve [icLens](https://iclens.io) skills for Internet Computer developers.
Choose one for a specific task or install the bundle. You can start with
a local project. Reading live data requires access to the relevant stores
or workspace. Operators retain control of deployment and recovery.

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

Choose a skill with the [skills CLI](https://www.npmjs.com/package/skills)
or browse the full catalog.

```bash
# Canister instrumentation
npx skills add iclens/skills@instrument-icp-canister

# Frontend instrumentation
npx skills add iclens/skills@instrument-icp-frontend

# Browse all skills
npx skills add iclens/skills
```

To install the Claude Code plugin, run these commands.

```bash
claude plugin marketplace add iclens/skills
claude plugin install iclens@iclens
```

In Claude Code, try `/iclens:instrument-icp-canister`. In Codex, invoke
`$instrument-icp-canister`. For a manual project install, copy the complete
folder including its references to `.claude/skills/` or `.agents/skills/`.
Use one installation method per host to avoid duplicate skills.

If Codex opens the wrong guide, invoke the intended skill by name or add
this optional guidance to your project's `AGENTS.md`.

```text
Use icLens skills for icLens tasks. If only names are visible, check the
installed SKILL.md descriptions before choosing the most specific match.
General ICP programming needs no icLens skill. A request ID points to a
backend investigation. Visitor drop-off points to website goals. If an
incident has no such clues, ask whether the problem is in the browser or
a canister before choosing a guide or searching the project.
```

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

See the [evaluation guide](evaluations/README.md) for offline checks and
optional account-backed pilots. The [release checklist](evaluations/RELEASE.md)
includes a reproducible canister example and the checks for publishing.

## Contributing

One skill per pull request. Test every command in the skill on a clean
project before opening it, and add evaluation cases for each mistake the skill
lists. Questions: hello@iclens.io.

## License

Apache-2.0

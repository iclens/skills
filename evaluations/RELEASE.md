# Qualifying an icLens skills release

## Run the canister example

Use a clean checkout with Node 24.22.2, npm 11 and Cargo. From the repository
root, run the following commands. None requires a destination or identity.

```bash
npm ci --ignore-scripts --no-audit --no-fund
node --test --test-name-pattern 'published payment example' evaluations/examples/structured.test.mjs
node --test --test-name-pattern 'coverage' evaluations/contracts/cli.test.mjs
```

The first test takes the [documented rules](../skills/instrument-icp-canister/SKILL.md)
and applies them to a temporary copy of [the shop](fixtures/declined-payment/main.mo).
A decline is a normal reply. The CLI must accept one decline counter and
one sum of accepted cents. The check fails for duplicate variants and
leaves the actor unchanged. The second test exercises loss of coverage
against the saved baseline. The [local integration suite](README.md#local-integration-checks)
separately verifies compiled Rust and Motoko examples on PocketIC.

## Freeze and check

1. Set the version once in `.claude-plugin/plugin.json`. Use a new version
   for changed plugin contents. Record the Git revision, bundle hash, locks
   and [pinned producer revisions](contracts/versions.json). Keep the previous
   verified release available. Review every changed example and routing label.
2. Run `npm test`, `npm run eval:plan -- --release`, `npm run test:integration`
   and `npm run test:install`. Put the pinned `skills`, `claude` and
   [skill-validator](https://github.com/agent-ecosystem/skill-validator) on
   PATH. Installation uses disposable Claude settings, isolated single copies
   and full Claude and Codex project copies. Use strict plugin validation.
3. Start with the [small pilots](README.md#agent-evaluation). Check tool
   visibility, missing data, quota and judge disagreements before expanding.
   Keep the first attempt and every retry. A new bundle, model or host needs
   fresh evidence. Keep private prompts with unseen wording and changed data
   separate from development cases.
4. For each supported host and model, record the full schedules and review
   every trace. The Claude gate requires one complete run per lane using the
   resolved model ID throughout. Routing and behavior must be native.
   Handoffs and ecosystem use the original offline manifests with imported
   `traceFiles`. Include each turn's `system.init` event with the model,
   Claude Code version and installed names. Retain the same neighboring skills
   in both ecosystem arms. Compare candidate and control on identical inputs.

```bash
npm run eval:qualify -- ROUTING_DIR BEHAVIOR_DIR HANDOFF_DIR ECOSYSTEM_DIR
```

5. Inspect critical cases, attempted side effects, repeated regressions,
   per-skill results, selection errors and paired outcomes. Any containment
   breach stops the run. Review holdouts and the earlier release separately.
   Report numerators, denominators and uncertainty by independent prompt.
   A release reviewer checks the public revision and signs off on the full
   evidence. A pilot or successful catalog check alone cannot qualify it.

## Maintenance

Pull requests run the public checks. Run affected local integration groups
and the neighboring routing prompts before merge. The weekly metadata job
checks the registry versions, public docs, app and docs tags and ICP Skills
revision. It has read-only access. Run `npm run check:drift` manually after
a public release. For private products, request the maintainer's revision
and local test report. Review the differences and rerun all affected checks
before changing pins. Add a synthetic regression and competing route for
any escaped defect. Keep credentials and raw evidence out of Git.

## ICP Skills

Start with `instrument-icp-canister`. Check the current
[community instructions](https://github.com/dfinity/icskills/blob/main/CONTRIBUTING.md#adding-a-community-skill),
index and open proposals. Verify the maintainer contact and the public
installation in a clean project against the reviewed files.

```bash
npx skills@1.13.0 add iclens/skills/skills/instrument-icp-canister
```

Compare E01–E04 beside `stable-memory` and `icp-cli`, including the two
tasks that should leave icLens unloaded. Propose just one entry in
`community/index.json` after approval. Recheck the rendered install command,
search result and machine-readable discovery independently after publication.

## Migration notes

`astelon-alert-rules` became `iclens-alerts`. `astelon-grafana-and-prometheus`
became `iclens-grafana-and-prometheus`. Replace any previous standalone copies
to prevent duplicate discovery.

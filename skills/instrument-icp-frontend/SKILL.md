---
name: instrument-icp-frontend
description: "Use when adding icLens browser analytics to an ICP website with @iclens/rum or Vite. Configure consent and approved events, diagnose missing error groups or set up experiments and replay. For existing visit data use investigate-iclens-website."
license: Apache-2.0
compatibility: "CLI 0.6.0 source setup uses @iclens/rum 0.3.1. Manual examples also cover 0.3.0. Node 24.22.2, Vite 7 or 8, TypeScript and TanStack Router 1.121.34 or later for the React provider."
metadata:
  title: "Instrument an ICP Frontend"
  category: Observability
  summary: "Use @iclens/rum to measure visits and confirmed outcomes with consent and a reviewed event catalog."
  keywords: "RUM, real user monitoring, frontend, Web Vitals, page views, browser errors, consent, event catalog, iclens.catalog.json, observeAgent, RumProvider, Vite, React, @iclens/rum, collector, icLens, Astelon, observability"
---

# Instrument an ICP Frontend

## Source setup for Visitors

For a console setup code, preview `iclens setup CODE --preview`. If needed,
select the Vite browser entry with `--site-entry PATH`. The diff adds
`@iclens/rum/start` with unknown initial consent, a checkbox, disposal on
hot reload and `public/iclens.json`. Use a single consent owner. If the
site already has a consent manager, wire its choices to the SDK manually.
After approved setup use the site's own build. Check the published
`/iclens.json` against the collector and site ID. Verify zero collector
requests before consent, a fresh receipt after a test visitor opts in,
and no further reporting after withdrawal. Avoid a second initialization
when adding the optional features below.

The generated checkbox starts unchecked on every load. If the site
already saves a preference, test withdrawal and a reload through its
own consent manager. Test replay with separate consent. An analytics
opt-in alone must leave replay off.

## What This Is

`@iclens/rum` measures what visitors experience and sends it to a **collector**,
a canister the site's owner controls. The user sees it as **Visitors**.

Names are sent as numbers the collector approved. The project keeps the list in
`iclens.catalog.json`.

## Rules

1. **Consent first.** Send no measurements until the visitor agrees. Never grant for
   them, and never add a second consent control. A site without one gets a
   notice and a setting. See [Consent](references/consent.md). For
   [replay](references/replay.md), require a separate opt-in. Exclude
   payment and other private flows even with consent. Use only approved
   numeric screen and action codes. Abort capture on entry or withdrawal.
   Never promise deletion of stored recordings.
2. **Keep content out of telemetry.** No URLs, search text, names, principals or amounts
   tied to a person. An event's values come from a short list or a range.
3. **A code is permanent.** The collector stores numbers, so a reused code
   changes what old reports say.
4. **Measurement never breaks the site.** Do not wait for it before rendering.

## Step 1: Look before adding

Check both the source and what actually shipped. A temporary connect build
can add an opt-in and page speed measurements without editing the project.
Replace that build when switching to the permanent integration. Do not layer
two collectors or consent controls on one page.

Search the source, and tell the user what you found:

- **`@iclens/rum`**: extend what is there. Never start it twice.
- **Other analytics**: leave it alone. Its event list helps you choose names.
- **Consent**: a consent manager, a banner or a stored choice. If the site has
  none, say so and offer the notice in `references/consent.md`. The owner
  approves its wording before release.
- **The agent**: every `HttpAgent.create`, `new HttpAgent` and `createActor`.
- **The product**: every page in the router, and the journeys that matter to the
  owner, with each step and how it can fail.

**Asked for everything, or for full coverage?** Propose one list and agree on it
before you write code: all pages, the features, the outcomes that count, the
goals, visitors and visits. At the end, go through the list and name
anything you left out. A name in the catalog that no code records is not covered.

The collector's ID and the site's number are `frontend.collector` and
`frontend.site` in the selected deployment's `.iclens/connect-N/manifest.json`. If there is
none, ask the owner to confirm both for the intended environment from **Site settings** in the console.

## Step 2: Install and add the plugin

Check the installed SDK, lockfile and peer requirements before adding
dependencies. Confirm that the resolved version exports the Vite plugin.

```bash
node --input-type=module -e "import('@iclens/rum/vite')"
```

A successful import confirms the plugin. On failure check resolution and
ask before installing a compatible version with the project's package
manager. Preserve other dependencies. Recheck before making edits.

Add the plugin to the project's own `vite.config.ts`, next to its other plugins:

```ts
import { iclensRum } from '@iclens/rum/vite';

const { ICLENS_RUM_COLLECTOR: id, ICLENS_RUM_APP: app } = process.env;

// in plugins:
iclensRum({ collector: id && app ? { id, app: Number(app) } : null })
```

This example reads both public values in the release build and disables
collection if either is missing. Existing plugins may supply the collector
directly. Do not set `quickStart`, which is for sites without
`@iclens/rum` in their code. If the site has a Content Security Policy, for
example in `.ic-assets.json5`, allow the configured host in `connect-src`
(default `https://icp-api.io`).

## Step 3: Name things once

Write `iclens.catalog.json` in the project root. Include both `schema` and
the `sampling` denominator even in a minimal catalog. If the collector is
already in use, preserve its codes so old reports keep their meaning.

```json
{
  "schema": "iclens.rum.catalog.v1",
  "sampling": 1,
  "build": "web-1",
  "routes": { "other": { "code": 0, "paths": ["*"] }, "order": { "code": 1, "paths": ["/orders/:id"] } },
  "features": { "search": 0, "export_panel": 1 },
  "requests": { "call": 0, "pay": 1, "asset": 2, "gateway": 3, "other": 4 },
  "events": {
    "payment_declined": { "code": 1, "purpose": "The shop canister declined a payment." },
    "order_placed": { "code": 2, "purpose": "The shop canister confirmed an order.",
      "attributes": { "method": ["card", "wallet"], "items": { "minimum": 1, "maximum": 50 } } }
  },
  "spans": { "pay": { "code": 1, "kind": "client" } }
}
```

- **Routes** hold the pattern, never a real path. `/orders/:id` is one route
  for every order. Read the project's router and list them all.
- **Features** are parts of the site a person would name.
- **Events** are outcomes the user wants to count. Agree on the list with them.
- To drop a name, move it to `retired` with its code, which stays reserved:
  `"retired": { "events": { "order_placed": 2 } }`.
- **To rename one, do both**: move the old name to `retired` with its code, and
  give the new name a code never used before. Changing only the name fails
  `catalog check --against` the published catalog, and so does giving a used
  code to something else. Run that check before you finish.

Generate the types and include both files in the proposed change.

```bash
npm exec --no -- iclens-rum catalog build --module src/iclens.catalog.ts
```

## Step 4: Start it, following the site's consent

Check the generated exports first. For call timing alone, use the
requests-only example in step 6. The example below uses the full
catalog from step 3. Every start requires `policyApproved: true` after
policy review. The visitor's separate choice still controls collection.
Keep optional signals such as errors and sessions off unless approved.
Checking a signal does not authorize enabling it.

```ts
// src/analytics.ts
import { rum, icpRequestOperation } from '@iclens/rum/facade';
import { settings } from '@iclens/rum/settings';
import { ceilings, requests, routePaths } from './iclens.catalog';
import { consentManager } from './consentManager'; // the site's own

export function startAnalytics() {
  if (!settings) return; // no collector in this build
  rum.start({
    ...ceilings,
    ...settings.connection,
    // Only with a matching approved grouping policy:
    events: { ...ceilings.events, errors: { origins: ['handled'] } },
    policyApproved: true,
    accounting: { visitors: true, sessions: true }, // step 8
    consent: {
      get: () => {
        const { analytics } = consentManager.state();
        return analytics === undefined ? 'unknown' : analytics ? 'granted' : 'denied';
      },
      subscribe: (changed) => consentManager.onChange(changed),
    },
    instrumentation: {
      routes: routePaths,
      webVitals: true,
      errors: true,
      requestOperation: icpRequestOperation(requests),
    },
    onDiagnostic: (code) => console.warn('icLens', code),
  });
}

// Only for errors approved for grouping, after consent.
export function recordHandledError(error: Error) {
  return rum.current?.captureError(error);
}
```

Start once in the browser. Choose one source of consent.

- The manager above owns the decision. Change it in the manager and have
  `subscribe` notify on every change and return an unsubscribe function.
  This adapter has no `set`, so `rum.setTrackingConsent` rejects.
- With `storageKey`, call `await rum.setTrackingConsent(choice)` for each
  change. It reads storage at startup and follows changes from other tabs.
  A direct write in this tab can leave tracking active.

Test refusal without reloading.

`errors: true` counts errors. The `events.errors.origins` line opts into
grouping handled errors. Use `rum.current?.captureError(error)` on the
active instance. Omit the grouping option and helper unless the site and
collector policy approve them. Test with an approved synthetic error.

Withdrawal stops collection and requests deletion of eligible visitor and
session records. Aggregates can remain. Verify the result before promising deletion.

### Routes only

Keep `schema`, `sampling` and `routes`. Whenever you define paths, include
exactly one fallback path `"*"` as in the catalog above. Without it the
generator rejects the catalog. For routes alone it omits `ceilings` and
`requests`. Use this alternative with the site's consent adapter. Keep
the generated connection, including any custom gateway.

```ts
import type { ConsentOption } from '@iclens/rum';
import { rum } from '@iclens/rum/facade';
import { settings } from '@iclens/rum/settings';
import { routePaths } from './iclens.catalog';

export function startRoutes(consent: ConsentOption) {
  if (!settings) return;
  rum.start({
    ...settings.connection,
    policyApproved: true,
    consent,
    instrumentation: { routes: routePaths },
  });
}
```

## Step 5: Pages and features

While collecting, `routes: routePaths` observes the current matching
`location.pathname` and distinct matching paths after `pushState`,
`replaceState` or `popstate`. Query-only, hash-only and memory-router
changes without a new pathname need a router hook instead.

For router-owned tracking, remove automatic `instrumentation.routes`.
After opt-in, report the initial visible page once and each subsequent
committed navigation once, including Back and Forward. Map the route
locally to a generated numeric code. Never send raw URLs, hashes or
parameters. A business event does not create a page view.

```ts
import { rum } from '@iclens/rum/facade';
import { routes } from './iclens.catalog';

// Call from the router when an order page becomes visible.
export function orderPageVisible() {
  rum.trackPageView(routes.order);
}
```

With React and TanStack Router, put the names on the routes instead, and
**remove `routes` from `instrumentation`**, or each page counts twice:

```tsx
// src/routes.tsx
import { RumProvider, useFeatureView, type RumRouteData } from '@iclens/rum/react';
import { features, routes } from './iclens.catalog';

declare module '@iclens/rum/react' { interface RumNames { routes: typeof routes; features: typeof features } }
declare module '@tanstack/react-router' { interface StaticDataRouteOption { rum?: RumRouteData } }

const order = createRoute({ getParentRoute: () => root, path: '/orders/$id',
  staticData: { rum: { route: 'order', feature: 'search' } } });

export const App = () => (
  <RumProvider router={router} routes={routes} features={features}>
    <RouterProvider router={router} />
  </RumProvider>
);
```

Use the hook only for a part that is not a route and is sometimes hidden:
`useFeatureView('export_panel', { enabled: open })`.

## Step 6: Canister calls

Wrap each agent at its creation point. Preserve distinct hosts and identities.

For **call timing only**, a catalog with `schema`, `sampling` and
`"requests": { "call": 0 }` generates `requests` but no `ceilings`, even
with a build name. Use the approved code for your site. Start once with
the existing consent adapter after policy review. Skip startup if already
configured. Pass the returned agent to each actor.

```ts
import type { HttpAgent } from '@icp-sdk/core/agent';
import type { ConsentOption } from '@iclens/rum';
import { rum, observeAgent } from '@iclens/rum/facade';
import { settings } from '@iclens/rum/settings';
import { requests } from './iclens.catalog';

export function startCallTiming(consent: ConsentOption) {
  if (!settings) return;
  rum.start({ ...settings.connection, policyApproved: true, consent });
}

export function measureCalls(agent: HttpAgent) {
  return observeAgent(agent, rum, { operation: requests.call });
}
```

For the full catalog in step 3, add method-specific codes and reply rules.

```ts
// src/agent.ts
import { HttpAgent } from '@icp-sdk/core/agent';
import { rum, observeAgent } from '@iclens/rum/facade';
import { events, requests, spans } from './iclens.catalog';

export async function createAgent(host: string, shopId: string) {
  return observeAgent(await HttpAgent.create({ host }), rum, {
    operation: requests.call, // every call without its own rule
    methods: [{ canisterId: shopId, method: 'pay', operation: requests.pay, span: spans.pay,
      replies: { declined: events.payment_declined } }],
  });
}
```

**Use the agent that `observeAgent` returns for every actor.** It is a new
agent. Actors made from the original one still work, but are not measured.

`replies` records an event for a reply variant, with no code at the call.

## Step 7: Business events

Record an event where the outcome is **known**, not at the click:

```ts
const reply = await shop.place_order(items);
if ('ok' in reply) track('order_placed', { method: 'card', items });
```

`track` comes from the generated file. Type checking catches unknown literal choices. Numeric ranges
are enforced at runtime. For `items`, 1 and 50 survive and 51 is omitted. Do not record in the browser what `replies` or the canister
already counts, unless the user wants both sides.

**Failures people see** are outcomes too. Record one event, such as
`error_shown`, in the one place that shows errors, with a short code from the
project's own list. Never send the message.

## Step 8: Choose what to count

Only enable `accounting` for approved use. Explain the random identifier
before consent. Confirm **How many came** and **Visits** in the site's
recording settings. Keep the corresponding options off when unnecessary.

## Step 9: Measure a journey

Follow [Events and Goals](references/events-and-goals.md) to record 2–5
ordered steps in one visit. The editor accepts 1–1,440 minutes and defaults
to 30. For a drop in recorded conversion, use `investigate-iclens-website`
before proposing new instrumentation.

## Step 10: Review collector rules

The browser reports `refused_code` for a metric outside the intersection
of local and collector approvals. This says nothing about event delivery.
For events, compare the deployed site, build and event catalog with the
collector policy. Check `rum.current?.status()` for `revision` and event
diagnostics including `rejected`. Follow
[Collector policies](references/collector-policies.md) before release.
Never renumber an event to bypass a rejection.

## Optional capabilities

Check the installed exports, collector policy and available console controls
first. If any required capability is missing, keep the feature off and
identify the missing support. Use only the requested guide.

- [Source maps](references/source-maps.md) for a specific release and asset.
- [Flags and experiments](references/flags-and-experiments.md) for assignment and exposure.
- [Surveys and feedback](references/surveys-and-feedback.md) for a separately approved response.
- [Session replay](references/replay.md) for an independent visitor choice.

## Step 11: Check in CI

```bash
npm exec --no -- iclens-rum catalog build --module src/iclens.catalog.ts
git diff --exit-code src/iclens.catalog.ts
git show origin/main:iclens.catalog.json > published.json
npm exec --no -- iclens-rum catalog check --against published.json
```

This fails when the generated file is old, or a published code changed, was
reused or disappeared. The last two lines need the catalog on the main branch.

## Confirm it

Run the project's type check and build, and show the user the files changed.
Search the source for each event in the catalog, and list any that nothing
records.

Use an isolated test visit. Record the starting counts and time range. Check
refusal, explicit agreement, withdrawal in the same tab, navigation and reload.
Verify new measurements only while consent is active. Distinguish queued
data and withdrawal requests from measurements made after refusal.
Compare **Websites → Visitors → Pages** with the approved route codes. A
fallback code can combine several paths. Page views alone do not prove
sessions, returning visitors, errors or events. Verify each enabled signal
separately against the collector policy.

If nothing arrives, check in this order: the released collector ID
and app number, visitor opt-in, then access to the configured host through
`connect-src`. Compare metric and event diagnostics with the active
policy. Report the first failing step.

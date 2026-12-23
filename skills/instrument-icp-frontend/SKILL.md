---
name: instrument-icp-frontend
description: "Make icLens visitor measurement a lasting part of a website or web app that uses the Internet Computer, with @iclens/rum: follow the site's existing consent, add the Vite plugin, name routes, features, requests and events once in iclens.catalog.json with generated types, time every canister call through one agent, and record a business event where its outcome is known. Works wherever the collector's data goes: an Astelon, a Cloud Engine or a separate store. Use when a user wants page views, Web Vitals, errors, feature use, product events or canister call timings from real browsers in icLens, says RUM or frontend analytics for an ICP site, asks to track a click, an order or another event on a site that has @iclens/rum or iclens.catalog.json, or sees refused_code. Do NOT use for a first look from an ic1_ setup code (use connect-iclens-application), for canister code (use instrument-icp-canister), for other analytics products, or to design a consent banner."
license: Apache-2.0
compatibility: "@iclens/rum with the @iclens/rum/vite entry, Node 24, Vite 7 or 8, TypeScript; TanStack Router 1.121.34 or later for the React provider"
metadata:
  title: "Instrument an ICP Frontend"
  category: Observability
  summary: "Measure a site's real visits with @iclens/rum: consent first, names from one reviewed catalog, outcomes where they are known."
  keywords: "RUM, real user monitoring, frontend, Web Vitals, page views, browser errors, consent, event catalog, iclens.catalog.json, observeAgent, RumProvider, Vite, React, @iclens/rum, collector, icLens, Astelon, observability"
---

# Instrument an ICP Frontend

## What This Is

`@iclens/rum` measures what visitors experience and sends it to a **collector**,
a canister the site's owner controls. The user sees it as **Visitors**.

Names are sent as numbers the collector approved. The project keeps the list in
`iclens.catalog.json`.

## Rules

1. **Consent first.** Nothing is sent until the visitor agrees. Never grant for
   them, and never add a second consent control.
2. **Never send content.** No URLs, search text, names, principals or amounts
   tied to a person. An event's values come from a short list or a range.
3. **A code is permanent.** The collector stores numbers, so a reused code
   changes what old reports say.
4. **Measurement never breaks the site.** Do not wait for it before rendering.

## Step 1: Look before adding

Search the source, and tell the user what you found:

- **`@iclens/rum`**: extend what is there. Never start it twice.
- **Other analytics**: leave it alone. Its event list helps you choose names.
- **Consent**: a consent manager, a banner or a stored choice. If the site has
  none, stop and ask how visitors will agree. That is the owner's decision.
- **The agent**: every `HttpAgent.create`, `new HttpAgent` and `createActor`.

The collector's ID and the site's number are `frontend.collector` and
`frontend.site` in the newest `.iclens/connect-N/manifest.json`. If there is
none, ask the user to copy them from **Site settings** in the console.

## Step 2: Install and add the plugin

Install `@iclens/rum` with the project's package manager. Then check that this
version has the Vite plugin:

```bash
node --input-type=module -e "import('@iclens/rum/vite')"
```

No output means it does. If it fails with `ERR_PACKAGE_PATH_NOT_EXPORTED`, the
version is too old. Update it, and if npm has nothing newer, say so and stop.

Add the plugin to the project's own `vite.config.ts`, next to its other plugins:

```ts
import { iclensRum } from '@iclens/rum/vite';

const { ICLENS_RUM_COLLECTOR: id, ICLENS_RUM_APP: app } = process.env;

// in plugins:
iclensRum({ collector: id && app ? { id, app: Number(app) } : null })
```

Set both variables only in the build that is released. Without them nothing is
sent. They are not secrets. Do not set `quickStart`, which is for sites without
`@iclens/rum` in their code. If the site has a Content Security Policy, for
example in `.ic-assets.json5`, its `connect-src` must allow `https://icp-api.io`.

## Step 3: Name things once

Write `iclens.catalog.json` in the project root. If the collector is in use
already, start with the codes it holds, or old reports change their meaning.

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

Generate the types, and commit both files:

```bash
npm exec -- iclens-rum catalog build --module src/iclens.catalog.ts
```

## Step 4: Start it, following the site's consent

```ts
// src/analytics.ts
import { rum, icpRequestOperation } from '@iclens/rum/facade';
import { settings } from '@iclens/rum/settings';
import { ceilings, requests, routePaths } from './iclens.catalog';
import { consentManager } from './consentManager'; // the site's own

export function startAnalytics() {
  if (!settings) return; // no collector in this build
  rum.start({
    ...settings.connection,
    ...ceilings,
    policyApproved: true,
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
```

Call it once in the browser's entry file, not on a server. `subscribe` returns
the function that stops listening. If the site only stores a choice in
`localStorage` as `granted` or `denied`, use `consent: { storageKey: 'its-key' }`.

Taking consent back also asks the collector to erase the visitor's data.

## Step 5: Pages and features

`routes: routePaths` above counts every page change by itself, in any framework.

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

Wrap the agent in the one place that creates it. If there are several, bring
them together first.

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

`track` comes from the generated file. A value outside the catalog is a type
error. Do not record in the browser what `replies` or the canister
already counts, unless the user wants both sides.

## Step 8: Let the collector accept it

The collector drops a code it did not approve and the console prints
`refused_code`. Do not change the code to get past it. Write the policy files:

```bash
npm exec -- iclens-rum catalog build --policy policy --app APP --revision N
```

APP is the site's number and N the revision the collector holds now, which can
differ for each file. **These files replace what the collector holds.** They do
not add to it, so compare them with the current policy first. Settings outside
the catalog, such as visitor and session counting, error details, span
attributes and Web Vitals by route, are lost unless you add them to the files.

An owner applies them before the site is released. You do not:

- `events.json` and `traces.json`: in **Site settings**, under **Approved
  details and timelines**, choose **Edit approved policy** and paste each one.
- `collection.json`, for routes, features and requests: the console cannot
  import it. Whoever administers the collector passes it to its
  `apply_configuration` method.

The policy admits only the `build` name in the catalog, so keep that name.

## Step 9: Check in CI

```bash
npm exec -- iclens-rum catalog build --module src/iclens.catalog.ts
git diff --exit-code src/iclens.catalog.ts
git show origin/main:iclens.catalog.json > published.json
npm exec -- iclens-rum catalog check --against published.json
```

This fails when the generated file is old, or a published code changed, was
reused or disappeared. The last two lines need the catalog on the main branch.

## Confirm it

Run the project's type check and build, and show the user the files changed.
After the release they open the site and make their own choice. After a refusal,
nothing goes to the collector. A few minutes after agreeing, the visit shows
under **Visitors**.

If nothing arrives, check in this order: the build had both variables, the
visitor agreed, `connect-src` allows the host, no `refused_code`. Then add the
project note from `instrument-icp-canister`, step 7, if it is missing.

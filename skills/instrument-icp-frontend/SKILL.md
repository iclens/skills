---
name: instrument-icp-frontend
description: "Make icLens visitor measurement a lasting part of a website or web app that uses the Internet Computer, with @iclens/rum: consent and a privacy setting, visitors and sessions, page views and Web Vitals, errors, features, canister call times, business events and funnels, with every name kept once in iclens.catalog.json. Works wherever the collector's data goes: an Astelon, a Cloud Engine or a separate store. Use when a user wants any of these from real browsers in icLens, asks where people drop out, says RUM or frontend analytics for an ICP site, asks to track a click, an order or another event on a site that has @iclens/rum or iclens.catalog.json, or sees refused_code. Do NOT use for a first look from an ic1_ setup code (use connect-iclens-application), for canister code (use instrument-icp-canister), for other analytics products, or for a consent banner without icLens."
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
   them, and never add a second consent control. A site without one gets a
   notice and a setting: see `references/consent.md`.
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
  none, say so and offer the notice in `references/consent.md`. The owner
  approves its wording before release.
- **The agent**: every `HttpAgent.create`, `new HttpAgent` and `createActor`.
- **The product**: every page in the router, and the journeys that matter to the
  owner, with each step and how it can fail.

**Asked for everything, or for full coverage?** Propose one list and agree on it
before you write code: all pages, the features, the outcomes that count, the
funnels, and visitors and sessions. At the end, go through the list and name
anything you left out. A name in the catalog that no code records is not covered.

The collector's ID and the site's number are `frontend.collector` and
`frontend.site` in the newest `.iclens/connect-N/manifest.json`. If there is
none, ask the user to copy them from **Site settings** in the console.

## Step 2: Install and add the plugin

Install `@iclens/rum@latest` with the project's package manager. Then check that this
version has the Vite plugin:

```bash
node --input-type=module -e "import('@iclens/rum/vite')"
```

No output means it does. If it fails, install `@iclens/rum@latest`. If that has
no plugin either, say so and stop.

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
```

Call it once in the browser's entry file, not on a server. `subscribe` returns
the function that stops listening. If the site only stores a choice in
`localStorage` as `granted` or `denied`, use `consent: { storageKey: 'its-key' }`.

Taking consent back also asks the collector to erase the visitor's records.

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

**Failures people see** are outcomes too. Record one event, such as
`error_shown`, in the one place that shows errors, with a short code from the
project's own list. Never send the message.

## Step 8: Visitors and sessions

`accounting` in step 4 counts them. The browser keeps a random identifier only
after the visitor agrees, so the consent text must mention it. Leave the line
out if the owner does not want them. **Funnels need sessions.**

The collector must allow it too. The owner opens the site in the console, then
**Settings**, **Privacy**, and turns on **Count visitors** and **Sessions**.
How long each is kept is set there as well.

## Step 9: Funnels

A funnel shows how many sessions got from one event to the next, and where they
stopped. It is a report over events, so there is nothing to build in the site
except the events. For each journey:

1. **Write the steps in order**, for example `checkout_started`, then
   `payment_submitted`, then `order_placed`. At least two, and no fixed maximum.
2. **Give every step its own event**, recorded where it really happens. The
   first is the start of the journey. Without it nobody can see who gave up.
3. **Record failures as their own events**, such as `payment_declined`, so a
   drop can be explained.
4. **Check the time it takes.** All steps must fall in one session and within
   30 minutes at most. A journey over several days does not fit: compare counts
   of its events instead.

There is no limit on how many funnels a site has, but one build sends at most 32
kinds of event. Share events between funnels, and use an attribute instead of
several similar events.

Give the user each funnel's steps. They open **Events** for the site, choose
**Funnels**, then **Edit funnel**. The page address keeps the steps, so it can be
bookmarked. Nothing shows until visitors who agreed have been through it.

## Step 10: Let the collector accept it

The collector drops a code it did not approve and the browser console prints
`refused_code`. Do not change the code to get past it. Write the policy files:

```bash
npm exec -- iclens-rum catalog build --policy policy --app APP --revision N
```

APP is the site's number and N the revision the collector holds now, which can
differ for each file. An owner applies them before the site is released. You do
not. In the site's **Settings**, **Collection**, under **Approved details and
timelines**, they choose **Edit approved policy** and paste each file:

| File | Policy | What it does |
| --- | --- | --- |
| `collection.json` | **Pages, features and requests** | Adds names. Visitor, session and comparison settings stay. |
| `events.json` | **Errors and events** | **Replaces** the whole policy |
| `traces.json` | **Timelines** | **Replaces** the whole policy |

Before replacing one, compare it with the policy the editor shows. The catalog
has no error details or span attributes, so copy `errors` and any attributes
from the current policy into the new file, or they are lost. A collector's own
`apply_configuration` method replaces everything in `collection.json` too, so
prefer the console.

If the console says a code already means something else, the site was set up with
other names. Give yours an unused code.

The policy admits only the `build` name in the catalog, so keep that name.

## Step 11: Check in CI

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
Search the source for each event in the catalog, and list any that nothing
records.

After the release they open the site and make their own choice. After a refusal,
nothing goes to the collector. A few minutes after agreeing, the visit shows
under **Visitors**.

If nothing arrives, check in this order: the build had both variables, the
visitor agreed, `connect-src` allows the host, no `refused_code`. Then add the
project note from `instrument-icp-canister`, step 7, if it is missing.

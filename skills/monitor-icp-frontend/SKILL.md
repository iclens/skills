---
name: monitor-icp-frontend
description: "Add icLens real user monitoring (@iclens/rum) to a website or web app served from the Internet Computer, or any site whose visitors call canisters: install the package, paste the configuration the icLens console generates for the site, initialise it once on the client, wire the site's consent banner to setTrackingConsent, map routes and canister calls to approved numeric codes, handle refused_code diagnostics, and verify the first visit. Covers what the site owner does in Observability › Frontends (site, collector, record, connect) and what the code does. Use when a user wants page views, Web Vitals, errors, request timings or custom measures from real browsers in icLens, or says RUM, frontend monitoring or analytics for an ICP site. Do NOT use for canister-side instrumentation (use instrument-rust-canister or instrument-motoko-canister), for third-party analytics products, or to build a consent banner from scratch."
license: Apache-2.0
compatibility: "@iclens/rum 0.1.0; an icLens Astelon with a frontend and collector set up in Observability › Frontends; a browser bundler (Vite, webpack, esbuild or similar)"
metadata:
  title: "Monitor an ICP Frontend"
  category: Observability
  summary: "Measure a site's real visits with @iclens/rum: consent first, approved codes only, stored in a collector you own."
  keywords: "RUM, real user monitoring, frontend, Web Vitals, LCP, page views, browser errors, consent, setTrackingConsent, collector, @iclens/rum, asset canister, analytics, icLens, Astelon, observability"
---

# Monitor an ICP Frontend

## What This Is

`@iclens/rum` measures what real browsers experience: page views, Web Vitals,
requests and canister calls, errors, resource timings, responsiveness and
custom measures. It sends them to a **collector canister** the site owner
owns, which the Astelon reads.

Two rules shape all of it:

- **Consent first.** Consent starts as `unknown`, and `unknown` sends nothing.
  Only the visitor's choice, passed by the site, turns recording on.
- **Codes, not content.** Every route, operation, event and measure is a
  small number the collector approved. URLs, search terms and identifiers
  never leave the browser. A code the collector has not approved is refused.

So the codes and settings come from the console, not from the agent.

## Prerequisites

- The site owner has an Astelon, and in **Observability › Frontends › New** has
  completed **Site**, **Collector** (needs the Connections and Team groups) and
  **Record**. They copy the configuration from **Connect** (or from **Site
  settings**), together with the instructions for a coding agent. Ask them for
  both; never invent a collector ID, app number or code.
- The site's consent banner or consent manager. If it has none, stop and tell
  the user: recording without a consent choice is not possible, and building
  a banner is their decision.
- The project's package manager and build already working.

## Mistakes That Break It

1. **Hardcoding `consent: 'granted'`.** The generated configuration starts
   with `consent: "unknown"`. Keep it. Pass the visitor's actual choice when it
   is known and every time it changes. Granting by default records people who
   did not agree.

2. **Inventing codes.** Routes, operations, measures, events and actions are
   numbers approved on the collector. A code outside that set is dropped and
   reported as the diagnostic `refused_code`. Add codes in the console's
   **Collection** settings, then copy the configuration again.

3. **Initialising more than once.** Create one instance per page load, on the
   client only. In SSR frameworks, guard with a client-only entry or
   `typeof window !== 'undefined'`. Never await it before rendering the app.

4. **Editing the generated options.** The collector ID, `app`,
   `releaseCode`, network host, approved code lists and trace propagation
   origins must match the collector's certified policy. Adapt where the code
   lives, not what it says.

5. **Reusing a release code.** `releaseCode` (0–63) and the build identity
   are how "did this release make it worse?" is answered. A new build gets the
   identity chosen for it in **Site settings**.

6. **Missing the network host in the Content Security Policy.** The SDK calls
   the collector through the IC host in the configuration. If the site sets
   `connect-src` (for example in `.ic-assets.json5`), allow that host.

7. **Measuring canister calls twice.** Use either the generated
   `createRumFetch` agent or `observeActor`, not both on the same actor.

8. **Assuming a delivery from a true return.** `trackEvent` returning true
   means queued in the page; `flush()` resolving true means accepted by the
   collector.

## Implementation

### 1. Install

With the project's package manager:

```bash
npm install @iclens/rum@0.1.0
```

If the canister-call option is on, the configuration also imports
`HttpAgent` from `@icp-sdk/core/agent`; the project normally has it already.

### 2. Add the generated module

Put the configuration from **Connect** in its own module, for example
`src/rum.js`, unchanged. Its shape:

```js
import { createRum } from '@iclens/rum';
const collectorId = '<from the console>';
const host = '<from the console>';
const onDiagnostic = code => {
  if (code === 'refused_code') console.warn('Ruvitra refused an unapproved code; review Collection.', code);
  else console.warn('Ruvitra diagnostic:', code);
};
const options = {
  collectorId, app: 0, releaseCode: 0, host,
  policyApproved: true,
  consent: 'unknown',
  accounting: { visitors: false, sessions: false },
  instrumentation: { routes: { '*': 0 }, webVitals: true, errors: true },
  // ...the remaining approved settings, exactly as generated
};
export const rum = await createRum({ ...options, onDiagnostic });
// Call this from your consent banner with the visitor's current choice.
export function setRumTrackingConsent(choice) { return rum.setTrackingConsent(choice); }
```

With canister calls on, the module also exports an `agent` built with the
SDK's fetch. Use that `agent` for the app's actors so their calls are
measured.

### 3. Load it once, without blocking

```js
// main.js / the client entry
import('./rum.js').catch(error => console.warn('RUM not started', error));
```

Use a dynamic import so a failure never stops the app. When the app needs the
exported `agent`, await the module where actors are created instead.

### 4. Wire consent

Find where the site learns the visitor's choice. Call the function with
`'granted'` or `'denied'` on load (if a stored choice exists) and on every
change:

```js
import { setRumTrackingConsent } from './rum.js';
consentManager.onChange(state => setRumTrackingConsent(state.analytics ? 'granted' : 'denied'));
```

`'denied'` stops recording and clears what is pending. For a "forget me"
action, call `rum.deleteAnalyticsData()`. Visitor and session counting stay
off unless the owner switched them on in **Record**.

### 5. Routes and calls (only with approved codes)

- **Routes**: `instrumentation.routes` maps paths to codes. An exact path
  wins, then the longest matching `/prefix/*`, then `'*'`. Paths are compared
  in the browser and only the code is sent; query strings and hashes never
  are. With routes configured, the SDK follows `pushState`, `replaceState`
  and back/forward itself, so single-page apps need no manual page-view
  calls. `rum.trackPageView(code)` exists for navigation that does not touch
  the history API.
- **Canister calls**: `observeActor(actor, rum, { methodName: operationCode })`
  measures each call after its reply or rejection.
- **Your own work**: `rum.observeOperation(code, async () => …)`,
  `rum.recordMeasurement(code, ms)`, `rum.trackEvent(code)`,
  `rum.startSpan(code)`, each with an approved code.

### 6. Build

Run the project's existing build and show the files changed. Do not change
the bundler's output paths or hashing.

## Deploy & Test

1. Deploy the site as usual (for an asset canister, `icp deploy <frontend>`).
2. Open it in a browser, accept the analytics choice in the banner, and
   navigate a few pages.
3. In the browser console there should be no `Ruvitra diagnostic` warnings.
   `refused_code` means a code is not approved: fix it in **Collection**, not
   in code.
4. Open it again, decline, and check that nothing new is sent.

## Verify It Works

1. **Site settings** shows the first batch from the visit.
2. **Observability › Frontends** shows page views and Web Vitals for the
   site within a few minutes.
3. With consent declined, a new visit does not appear.

No data? Check in this order: the banner reported a choice; the module
loaded (Network tab shows calls to the configured host); no CSP error in the
console; no `refused_code` diagnostics; the site is the one configured in
**Site**.

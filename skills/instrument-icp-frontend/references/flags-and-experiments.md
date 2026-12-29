# Flags and experiments

Use public binary flags for presentation only. Enforce access on the backend.
Keep the existing assignment mechanism when one exists. For optional
collector delivery wrap one client per application and assignment scope.

```ts
import { rum } from '@iclens/rum/facade';
import { createRollouts } from '@iclens/rum/rollouts';

export function checkoutFlag(collectorId: string, app: number, unitKey: string) {
  const client = createRollouts({ collectorId, app, unitKey });
  return {
    refresh: () => client.refresh(),
    read: () => client.status().fresh ? client.assignment(0) : undefined,
    exposed(variant: 0 | 1, version: number, eventCode: number) {
      const tracker = rum.current;
      if (!tracker) return false;
      tracker.setFeatureFlag(0, variant);
      return tracker.trackFlagExposure(eventCode, 0, version);
    },
    dispose: () => client.dispose(),
  };
}
```

Use an approved stable local `unitKey` for repeat visits. Omitting it can
change the assignment on reload. Never send the key in telemetry.

Render the safe default first. Refresh in the background. Use the approved
slot (0–7), fallback on an absent assignment and dispose on logout. Raising
the share keeps the version. A new version can reassign visitors.

Include `flag_exposed` in the generated local ceiling and active collector
policy with numeric attributes `flag` (0–7), `variant` (0–1) and `version`
(1–4294967295). Enable sessions on both sides. Include the flag in
`comparisons.featureFlags` at startup, for example `[{ flag: 0, variant: 0 }]`
when displaying variant 0. Call `exposed` with the rendered
variant, its version and the approved `flag_exposed` code only after the
component is visible in a consented session.
Test repeat renders for a single exposure in that document and session.
Check both variants, exposure coverage and release mix before interpreting
differences. Do not invent extra variants or count every render.

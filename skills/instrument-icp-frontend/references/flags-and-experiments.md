# Flags and experiments

Use public binary flags for presentation only. Enforce access on the backend.
Keep the existing assignment mechanism when one exists. For optional
collector delivery wrap one client per application and assignment scope.

```ts
import { createRollouts } from '@iclens/rum/rollouts';

export function checkoutFlag(collectorId: string, app: number) {
  const client = createRollouts({ collectorId, app });
  return {
    refresh: () => client.refresh(),
    read: () => client.status().fresh ? client.assignment(0) : undefined,
    dispose: () => client.dispose(),
  };
}
```

Render the safe default first. Refresh in the background. Use the approved
slot (0–7), fallback on an absent assignment and dispose on logout. Raising
the share keeps the version. A new version can reassign visitors.

Lookup alone measures nothing. For an approved test, include the flag in
`comparisons.featureFlags` at startup and update `setFeatureFlag` with the
actual variant. After the component is visible and a consented session exists,
use `trackFlagExposure(eventCode, slot, version)` with the approved event.
Test repeat renders for a single exposure in that document and session.
Check both variants, exposure coverage and release mix before interpreting
differences. Do not invent extra variants or count every render.

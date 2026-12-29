# Separately approved replay

A visit or analytics choice never authorizes replay. Require collector
support, the site's explicit `replayApproved: true` option and a separate
affirmative visitor choice. Leave replay off if any is missing.

With the existing `init` client, start only after both choices. Substitute
the site's approved layout and numeric codes.

```ts
import type { init } from '@iclens/rum/start';

export async function beginReplay(metrics: ReturnType<typeof init>, consent: AbortSignal) {
  if (consent.aborted) return;
  return metrics.replay({ consent, layout: 1, screens: [1, 2], actions: [1] });
}
```

Use a fresh abort controller per approval. Record approved screen and action
codes only. Omit private flows, field values, URLs, text and identifiers.
Check the reconstructed layout with synthetic data. Never take DOM snapshots.
Abort on either withdrawal or entry to a private flow. Stop the recorder
and discard pending capture. Test analytics-only, denied and disabled cases
for zero replay uploads. A local stop does not prove stored data was erased.

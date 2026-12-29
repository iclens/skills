# Separately approved replay

A visit or analytics choice never authorizes replay. Require collector
support, the site's explicit `replayApproved: true` option and a separate
affirmative visitor choice. Leave replay off if any is missing.

Set `options.replayApproved` on the existing `init` client only after
site approval. Enable `options.accounting.sessions` and the matching
collector policy with consent. Wait for a page view and a live session.
The collector must enable replay and sample that session. An absent
recorder is a valid outcome. Start only after both choices. Substitute
the site's approved layout and numeric codes.

```ts
import type { init } from '@iclens/rum/start';

export async function beginReplay(metrics: ReturnType<typeof init>, consent: AbortSignal) {
  if (consent.aborted) return;
  const clip = await metrics.replay({ consent, layout: 1, screens: [1, 2], actions: [1] });
  if (!clip || consent.aborted) return;
  return {
    show: (code: 1 | 2) => clip.screen(code),
    select: () => clip.action(1),
    failed: () => clip.trigger('failure'),
    stop: () => clip.stop(),
  };
}
```

Call `show` when the approved screen appears, `select` on the actual action,
and `failed` to request upload only on a real, approved failure.
Use a fresh abort controller per approval. Record approved screen and action
codes only. Omit private flows, field values, URLs, text and identifiers.
Check the reconstructed layout with synthetic data. Never take DOM snapshots.
Abort on either withdrawal or entry to a private flow. Stop the recorder
and discard pending capture. Test analytics-only, denied and disabled cases
for zero replay uploads. A local stop does not prove stored data was erased.

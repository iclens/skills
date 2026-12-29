# Surveys and feedback

Check the form's active version, schedule, audience, sampling, flag target,
cooldown and response type. An ordinary telemetry grant does not grant inbox
access. Review who can read responses and how long they are kept.

Use a dedicated empty element only after host approval and the visitor's
applicable choice. For example, trigger a survey after a confirmed event.

```ts
import { createFeedback } from '@iclens/rum/feedback';

export function survey(element: HTMLElement, collectorId: string, app: number) {
  const form = createFeedback(element, { collectorId, app, allowComment: false });
  return { afterEvent: (code: number) => form.open({ eventCode: code }),
    dispose: () => form.dispose() };
}
```

Use `open()` for manual feedback. Respect an ineligible or dismissed form.
Only submit the intended response. Free text needs both local permission
and collector approval. Keep it out of analytics, logs and replay. Verify
that unrelated input is absent. Dispose on logout or withdrawal.

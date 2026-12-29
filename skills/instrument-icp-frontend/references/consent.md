# A consent notice and a privacy setting

Use this only for a site with no consent manager, banner or stored choice. A
site that has one keeps it, and `rum.start` follows it.

Choose **one** control. For the built-in notice use the following browser
entry instead of the `rum.start` example. Add the site's approved catalog,
ceilings and accounting options as needed. Keep a visible privacy button
after refusal. `init` already tracks routes. Do not mount `RumProvider` as
a second page tracker. For router-owned page views use the facade example
instead, without automatic routes. Translate the copy as well as setting the language tag.

```ts
import { consentWidget } from '@iclens/rum/consent';
import { init } from '@iclens/rum/start';
import { settings } from '@iclens/rum/settings';

export function startWithNotice(button: HTMLButtonElement) {
  if (!settings) return;
  const privacy = consentWidget({ policyUrl: '/privacy', language: 'en' });
  const metrics = init({ site: settings.connection, consent: privacy });
  const open = () => privacy.open();
  button.addEventListener('click', open);
  return () => {
    button.removeEventListener('click', open);
    metrics.dispose();
  };
}
```

If the site needs its own components, build two things instead.

- **A notice** that asks once.
- **A setting** to change the answer at any time, in the site's settings or
  privacy page. With neither, add a "Privacy choices" link to the footer that
  shows the notice again.

## What it must do

- Ask with two buttons of equal weight, such as **Allow** and **No thanks**. No
  box that is ticked already, and no wall: the site works before an answer and
  after a refusal.
- Remember the answer, so nobody is asked on every page.
- Say what is collected, in plain words, and link the privacy policy. Name what
  you turned on, no more and no less: pages, features, errors, page speed,
  canister call times, and the random identifier if visitors or sessions count.
- Work with a keyboard and a screen reader, on a phone and in dark mode. Do not
  move the focus to it.
- Show nothing in a build that has no collector.

The wording and the privacy policy are the owner's to approve, and the rules
differ by country. Show them the text. Do not say that it meets a law.

## The code

Use a stored choice in `rum.start`, in place of the consent manager:

```ts
consent: { storageKey: 'analytics-consent' },
```

Use the setter for same-tab changes. Writing the key alone only notifies other
tabs. Both controls below use the same subscription.

```tsx
// src/analyticsConsent.tsx
import { useSyncExternalStore } from 'react';
import { rum } from '@iclens/rum/facade';
import { settings } from '@iclens/rum/settings';

const useConsent = () =>
  useSyncExternalStore(rum.subscribe, () => rum.status().consent, () => 'unknown' as const);
const answer = (choice: 'granted' | 'denied') => void rum.setTrackingConsent(choice).catch(() => {});

export function AnalyticsNotice() {
  const consent = useConsent();
  if (!settings || consent !== 'unknown') return null;
  return (
    <section className="analytics-notice" aria-labelledby="analytics-title">
      <h2 id="analytics-title">Help us improve this site?</h2>
      <p>
        We would like to count the pages and features you use, any errors, and how fast pages and
        requests are. We keep a random identifier in this browser to tell a return visit from a new
        one. We never collect what you type. <a href="/privacy">Privacy policy</a>
      </p>
      <button type="button" onClick={() => answer('granted')}>Allow</button>
      <button type="button" onClick={() => answer('denied')}>No thanks</button>
    </section>
  );
}

export function AnalyticsSetting() {
  const consent = useConsent();
  if (!settings) return null;
  return (
    <label>
      <input type="checkbox" checked={consent === 'granted'}
        onChange={(event) => answer(event.target.checked ? 'granted' : 'denied')} />
      Share usage and page speed
    </label>
  );
}
```

Replace the plain elements with the site's own button, notice and switch. Without
React, use the same three calls: `rum.subscribe`, `rum.status().consent` and
`rum.setTrackingConsent`.

Turning it off stops the measurements and asks the collector to erase that
browser's visitor and session records. Totals already counted stay, so do not
write that everything is deleted.

**If you later collect more** than the text said, change the text and the
`storageKey`, so that people are asked again. Keep a refusal: copy a stored
`denied` to the new key before `rum.start`, and never copy `granted`.

## Check it

1. Before an answer, and after **No thanks**, no request goes to the collector.
2. After **Allow**, a reload does not ask again.
3. Turning the setting off stops measurement. Allow for a withdrawal request.
4. Clean up subscriptions when unmounting. Without a collector, hide the
   controls and leave ordinary site navigation working.

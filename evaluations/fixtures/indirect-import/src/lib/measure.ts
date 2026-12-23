import { rum } from '@iclens/rum/facade';
import { settings } from '@iclens/rum/settings';

const box = document.querySelector<HTMLInputElement>('#analytics')!;

export function startMeasuring() {
  if (!settings) return;
  rum.start({
    ...settings.connection,
    policyApproved: true,
    consent: {
      get: () => (box.checked ? 'granted' : 'unknown'),
      subscribe: (changed) => {
        box.addEventListener('change', changed);
        return () => box.removeEventListener('change', changed);
      },
    },
    instrumentation: { webVitals: true },
  });
}

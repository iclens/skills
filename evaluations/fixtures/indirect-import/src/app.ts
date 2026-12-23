import { startMeasuring } from './lib/measure';

export function mount(root: Element) {
  root.textContent = 'Shop';
  startMeasuring();
}

import { byId, h, icon } from './dom';
import { ICONS } from './icons';

export type ToastKind = 'info' | 'success' | 'error';

const DURATION_MS = 4_000;

export function toast(message: string, kind: ToastKind = 'info'): void {
  const container = byId('toasts');
  const glyph = kind === 'success' ? ICONS.check : kind === 'error' ? ICONS.alert : ICONS.info;
  const el = h('div', { className: `toast toast--${kind}` }, icon(glyph), h('span', {}, message));
  container.append(el);
  requestAnimationFrame(() => el.classList.add('is-visible'));

  window.setTimeout(() => {
    el.classList.remove('is-visible');
    el.addEventListener('transitionend', () => el.remove(), { once: true });
    window.setTimeout(() => el.remove(), 600);
  }, DURATION_MS);
}

import { LIMITS } from '../../shared/contract';
import { splitSamples } from '../lib/profile';
import type { Store } from '../lib/storage';
import { byId, pluralize } from '../ui/dom';
import { toast } from '../ui/toast';

export function createProfileView({
  store,
  navigate,
}: {
  store: Store;
  navigate: (route: string) => void;
}) {
  const form = byId<HTMLFormElement>('profileForm');
  const input = byId<HTMLTextAreaElement>('profileInput');
  const meta = byId('profileMeta');
  const state = byId('profileState');
  const clearBtn = byId<HTMLButtonElement>('clearProfileBtn');

  function isDirty(): boolean {
    return input.value.trim() !== store.getProfile().trim();
  }

  function update(): void {
    const text = input.value.trim();
    const samples = splitSamples(text).length;
    const tooLong = text.length > LIMITS.maxStyleProfileChars;
    meta.classList.toggle('is-warning', tooLong);
    meta.textContent = `${pluralize(samples, 'sample')} · ${text.length.toLocaleString()} / ${LIMITS.maxStyleProfileChars.toLocaleString()} characters`;

    const saved = store.getProfile();
    state.textContent = isDirty()
      ? 'Unsaved changes'
      : saved
        ? 'Saved on this device'
        : 'No profile yet — drafts use a neutral voice';
    state.classList.toggle('is-warning', isDirty());
    clearBtn.hidden = !saved && !text;
  }

  input.addEventListener('input', update);

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text) {
      toast('Paste at least one of your posts first.', 'error');
      input.focus();
      return;
    }
    if (text.length < LIMITS.minStyleProfileChars) {
      toast(
        `Add a bit more — at least ${LIMITS.minStyleProfileChars} characters gives a useful picture of your style.`,
        'error',
      );
      input.focus();
      return;
    }
    if (text.length > LIMITS.maxStyleProfileChars) {
      toast('That’s more than needed. Keep your three to five best posts.', 'error');
      input.focus();
      return;
    }
    const persisted = store.setProfile(text);
    update();
    toast(
      persisted
        ? 'Voice profile saved. Your next drafts will use it.'
        : 'Saved for this session only — your browser blocked local storage.',
      persisted ? 'success' : 'info',
    );
    navigate('studio');
  });

  clearBtn.addEventListener('click', () => {
    if (
      store.getProfile() &&
      !window.confirm('Remove your saved writing samples from this device?')
    )
      return;
    store.setProfile('');
    input.value = '';
    update();
    toast('Voice profile removed.', 'info');
  });

  return {
    show(): void {
      if (!isDirty() || !input.value) input.value = store.getProfile();
      update();
    },
    hide(): void {},
  };
}

import { ANGLE_LABELS } from '../../shared/contract';
import type { Store } from '../lib/storage';
import { draftCard } from '../ui/draft-card';
import { byId, formatDate, h, icon } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { toast } from '../ui/toast';

export function createLibraryView({ store, onChange }: { store: Store; onChange: () => void }) {
  const list = byId('libraryList');
  const clearBtn = byId<HTMLButtonElement>('clearLibraryBtn');

  function render(): void {
    const entries = store.getLibrary();
    clearBtn.hidden = entries.length === 0;

    if (entries.length === 0) {
      list.replaceChildren(
        h(
          'div',
          { className: 'empty-state' },
          icon(ICONS.ghost),
          h('h2', {}, 'No drafts yet'),
          h(
            'p',
            {},
            'Drafts you generate in the studio are saved here automatically, so you can come back and post them later.',
          ),
          h('a', { href: '#/studio', className: 'btn btn--dark' }, 'Write your first drafts'),
        ),
      );
      return;
    }

    list.replaceChildren(
      ...entries.map((entry) =>
        draftCard({
          label: entry.angle ? ANGLE_LABELS[entry.angle] : 'Draft',
          meta: formatDate(entry.createdAt),
          text: entry.text,
          onDelete: () => {
            store.removeFromLibrary(entry.id);
            render();
            onChange();
            toast('Draft deleted.', 'info');
          },
        }),
      ),
    );
  }

  clearBtn.addEventListener('click', () => {
    if (!window.confirm('Delete every saved draft from this device? This can’t be undone.')) return;
    store.clearLibrary();
    render();
    onChange();
    toast('Library cleared.', 'info');
  });

  return { show: render, hide(): void {} };
}

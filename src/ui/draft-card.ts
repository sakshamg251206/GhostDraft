import { LIMITS } from '../../shared/contract';
import { copyToClipboard, h, icon } from './dom';
import { ICONS } from './icons';
import { toast } from './toast';

export interface DraftCardOptions {
  label: string;
  text: string;
  meta?: string;
  onDelete?: () => void;
}

/** Renders a post draft: hook emphasised, body with preserved line breaks, and actions. */
export function draftCard({ label, text, meta, onDelete }: DraftCardOptions): HTMLElement {
  const [hook = '', ...rest] = text.split(/\n{2,}/);
  const chars = text.length;
  const overLimit = chars > LIMITS.linkedInMaxChars;

  const copyBtn = h(
    'button',
    { type: 'button', className: 'btn btn--outline btn--sm' },
    icon(ICONS.copy),
    h('span', {}, 'Copy'),
  );
  copyBtn.addEventListener('click', async () => {
    const ok = await copyToClipboard(text);
    if (!ok) {
      toast('Couldn’t copy automatically. Select the text and copy it manually.', 'error');
      return;
    }
    copyBtn.classList.add('is-done');
    copyBtn.replaceChildren(icon(ICONS.check), h('span', {}, 'Copied'));
    toast('Draft copied — paste it into LinkedIn.', 'success');
    window.setTimeout(() => {
      copyBtn.classList.remove('is-done');
      copyBtn.replaceChildren(icon(ICONS.copy), h('span', {}, 'Copy'));
    }, 2_000);
  });

  const deleteBtn = onDelete
    ? h(
        'button',
        {
          type: 'button',
          className: 'btn btn--icon',
          'aria-label': `Delete ${label} draft`,
          title: 'Delete draft',
          onclick: onDelete,
        },
        icon(ICONS.trash),
      )
    : null;

  return h(
    'article',
    { className: 'draft-card' },
    h(
      'header',
      { className: 'draft-card__header' },
      h('span', { className: 'draft-card__label' }, label),
      meta ? h('span', { className: 'draft-card__meta' }, meta) : null,
    ),
    h(
      'div',
      { className: 'draft-card__text' },
      h('p', { className: 'draft-card__hook' }, hook),
      ...rest.map((paragraph) => h('p', {}, paragraph)),
    ),
    h(
      'footer',
      { className: 'draft-card__footer' },
      h(
        'span',
        {
          className: `char-count${overLimit ? ' char-count--over' : ''}`,
          title: `LinkedIn allows up to ${LIMITS.linkedInMaxChars.toLocaleString()} characters`,
        },
        `${chars.toLocaleString()} / ${LIMITS.linkedInMaxChars.toLocaleString()} chars`,
      ),
      h('div', { className: 'draft-card__actions' }, deleteBtn, copyBtn),
    ),
  );
}

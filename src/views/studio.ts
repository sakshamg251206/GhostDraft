import { ANGLE_LABELS, LIMITS, countWords, draftToText, type Draft } from '../../shared/contract';
import { ApiError, requestDrafts } from '../lib/api';
import { Dictation, joinSpoken, type DictationState } from '../lib/dictation';
import { splitSamples } from '../lib/profile';
import { createId, type Store } from '../lib/storage';
import { draftCard } from '../ui/draft-card';
import { byId, h, icon, pluralize } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { toast } from '../ui/toast';

export interface StudioOptions {
  store: Store;
  onLibraryChange: () => void;
}

export function createStudio({ store, onLibraryChange }: StudioOptions) {
  const notes = byId<HTMLTextAreaElement>('notesInput');
  const meta = byId('notesMeta');
  const micBtn = byId<HTMLButtonElement>('micBtn');
  const micIcon = micBtn.querySelector<HTMLElement>('.mic-btn__icon')!;
  const micLabel = micBtn.querySelector<HTMLElement>('.mic-btn__label')!;
  const dictationStatus = byId('dictationStatus');
  const generateBtn = byId<HTMLButtonElement>('generateBtn');
  const clearBtn = byId<HTMLButtonElement>('clearNotesBtn');
  const results = byId('resultsRegion');
  const banner = byId('profileBanner');

  let inFlight: AbortController | null = null;
  let saveTimer: number | undefined;
  let wasDictating = false;
  /** Notes text present before the current dictation began. */
  let dictationBase = '';

  // ── Dictation ────────────────────────────────────────────
  const dictation = new Dictation({
    onTranscript(finalText, interim) {
      notes.value = joinSpoken(joinSpoken(dictationBase, finalText), interim);
      notes.scrollTop = notes.scrollHeight;
      updateMeta();
    },
    onStateChange: renderMic,
    onError(message) {
      toast(message, 'error');
      persistNotes();
    },
  });

  function renderMic(state: DictationState): void {
    const active = state !== 'idle';
    micBtn.classList.toggle('is-recording', active);
    micBtn.setAttribute('aria-pressed', String(active));
    micIcon.replaceChildren(icon(active ? ICONS.stop : ICONS.mic));
    micLabel.textContent = active ? 'Stop' : 'Dictate';
    notes.readOnly = active;
    dictationStatus.textContent =
      state === 'starting'
        ? 'Starting microphone…'
        : state === 'listening'
          ? 'Listening — speak naturally'
          : '';
    // Save once dictation finishes (not on the initial render, before notes are restored).
    if (!active && wasDictating) persistNotes();
    wasDictating = active;
  }

  if (dictation.isSupported) {
    renderMic('idle');
    micBtn.addEventListener('click', () => {
      if (dictation.isActive) {
        dictation.stop();
        notes.focus();
      } else {
        dictationBase = notes.value;
        dictation.start();
      }
    });
  } else {
    micIcon.replaceChildren(icon(ICONS.mic));
    micBtn.disabled = true;
    micBtn.title = 'Voice dictation isn’t supported in this browser';
    dictationStatus.textContent =
      'Voice dictation isn’t available in this browser — type your notes instead.';
  }

  // ── Notes ────────────────────────────────────────────────
  function persistNotes(): void {
    window.clearTimeout(saveTimer);
    store.setNotes(notes.value);
  }

  function updateMeta(): void {
    const words = countWords(notes.value);
    const chars = notes.value.trim().length;
    const tooLong = chars > LIMITS.maxTranscriptChars;
    const needed = LIMITS.minTranscriptWords - words;
    meta.classList.toggle('is-warning', tooLong);
    meta.textContent = tooLong
      ? `${chars.toLocaleString()} / ${LIMITS.maxTranscriptChars.toLocaleString()} characters — please shorten`
      : needed > 0
        ? `${pluralize(words, 'word')} · ${needed} more to go`
        : `${pluralize(words, 'word')} · ready`;
  }

  notes.value = store.getNotes();
  updateMeta();
  notes.addEventListener('input', () => {
    updateMeta();
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(persistNotes, 400);
  });
  notes.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void generate();
    }
  });

  clearBtn.addEventListener('click', () => {
    dictation.stop();
    notes.value = '';
    persistNotes();
    updateMeta();
    notes.focus();
  });

  // ── Generation ───────────────────────────────────────────
  async function generate(): Promise<void> {
    if (inFlight) return;
    dictation.stop();

    const transcript = notes.value.trim();
    const words = countWords(transcript);
    if (words < LIMITS.minTranscriptWords) {
      toast(
        `Add a little more — at least ${LIMITS.minTranscriptWords} words gives the writer something to work with.`,
        'error',
      );
      notes.focus();
      return;
    }
    if (transcript.length > LIMITS.maxTranscriptChars) {
      toast('Your notes are too long. Trim them down and try again.', 'error');
      notes.focus();
      return;
    }

    inFlight = new AbortController();
    setBusy(true);
    renderLoading();

    try {
      const styleProfile = store.getProfile();
      const drafts = await requestDrafts(
        styleProfile ? { transcript, styleProfile } : { transcript },
        { signal: inFlight.signal },
      );
      saveDrafts(drafts);
      renderResults(drafts);
    } catch (error) {
      if (error instanceof ApiError && error.code === 'aborted') {
        results.replaceChildren();
      } else {
        renderError(
          error instanceof Error ? error.message : 'Something went wrong. Please try again.',
        );
      }
    } finally {
      inFlight = null;
      setBusy(false);
    }
  }

  generateBtn.addEventListener('click', () => void generate());

  function setBusy(busy: boolean): void {
    generateBtn.disabled = busy;
    generateBtn.setAttribute('aria-busy', String(busy));
    clearBtn.disabled = busy;
    micBtn.disabled = busy || !dictation.isSupported;
  }

  function saveDrafts(drafts: Draft[]): void {
    const createdAt = new Date().toISOString();
    const persisted = store.addToLibrary(
      drafts.map((draft) => ({
        id: createId(),
        createdAt,
        angle: draft.angle,
        text: draftToText(draft),
      })),
    );
    onLibraryChange();
    if (!persisted) {
      toast('Drafts are ready, but your browser blocked saving them to the library.', 'info');
    }
  }

  // ── Result states ────────────────────────────────────────
  function renderLoading(): void {
    const cancel = h('button', { type: 'button', className: 'btn btn--ghost btn--sm' }, 'Cancel');
    cancel.addEventListener('click', () => inFlight?.abort());
    results.replaceChildren(
      h(
        'div',
        { className: 'results__status', role: 'status' },
        h(
          'span',
          { className: 'wave', 'aria-hidden': 'true' },
          h('span'),
          h('span'),
          h('span'),
          h('span'),
          h('span'),
        ),
        h(
          'div',
          {},
          h('p', { className: 'results__status-title' }, 'Writing your drafts…'),
          h('p', { className: 'results__status-sub' }, 'This usually takes 5–20 seconds.'),
        ),
        cancel,
      ),
      h(
        'div',
        { className: 'results__grid', 'aria-hidden': 'true' },
        ...[0, 1, 2].map(() =>
          h(
            'div',
            { className: 'draft-card draft-card--skeleton' },
            h('span', { className: 'skeleton skeleton--label' }),
            h('span', { className: 'skeleton skeleton--title' }),
            h('span', { className: 'skeleton' }),
            h('span', { className: 'skeleton' }),
            h('span', { className: 'skeleton skeleton--short' }),
          ),
        ),
      ),
    );
    results.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
  }

  function renderError(message: string): void {
    const retry = h(
      'button',
      { type: 'button', className: 'btn btn--dark btn--sm' },
      icon(ICONS.refresh),
      h('span', {}, 'Try again'),
    );
    retry.addEventListener('click', () => void generate());
    results.replaceChildren(
      h(
        'div',
        { className: 'alert alert--error', role: 'alert' },
        icon(ICONS.alert),
        h(
          'div',
          { className: 'alert__body' },
          h('p', { className: 'alert__title' }, 'We couldn’t write your drafts'),
          h('p', {}, message),
        ),
        retry,
      ),
    );
  }

  function renderResults(drafts: Draft[]): void {
    const again = h(
      'button',
      { type: 'button', className: 'btn btn--outline btn--sm' },
      icon(ICONS.refresh),
      h('span', {}, 'Write three more'),
    );
    again.addEventListener('click', () => void generate());
    const heading = h(
      'h2',
      { className: 'results__title', tabindex: '-1' },
      'Your drafts are ready.',
    );
    results.replaceChildren(
      h(
        'div',
        { className: 'results__header' },
        h(
          'div',
          {},
          heading,
          h(
            'p',
            { className: 'results__sub' },
            'Pick the one that sounds most like you, copy it and give it a final read before posting. All three are saved in your library.',
          ),
        ),
        again,
      ),
      h(
        'div',
        { className: 'results__grid' },
        ...drafts.map((draft, index) =>
          draftCard({
            label: `${index + 1} · ${ANGLE_LABELS[draft.angle]}`,
            text: draftToText(draft),
          }),
        ),
      ),
    );
    heading.focus({ preventScroll: true });
    results.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
  }

  // ── Voice profile banner ─────────────────────────────────
  function renderBanner(): void {
    const profile = store.getProfile();
    if (profile) {
      const samples = splitSamples(profile).length;
      banner.className = 'profile-banner profile-banner--set';
      banner.replaceChildren(
        icon(ICONS.check),
        h('span', {}, `Writing in your voice, based on ${pluralize(samples, 'sample post')}.`),
        h('a', { href: '#/profile' }, 'Edit'),
      );
    } else {
      banner.className = 'profile-banner';
      banner.replaceChildren(
        icon(ICONS.user),
        h('span', {}, 'Tip: add a few of your past posts so the drafts sound like you.'),
        h('a', { href: '#/profile' }, 'Add writing samples'),
      );
    }
  }

  return {
    show(): void {
      renderBanner();
      updateMeta();
    },
    hide(): void {
      dictation.stop();
    },
  };
}

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

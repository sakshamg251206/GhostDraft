import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_LIBRARY_ENTRIES, STORAGE_KEYS, Store, type LibraryEntry } from '../src/lib/storage';
import { splitSamples } from '../src/lib/profile';

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  clear() {
    this.data.clear();
  }
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
}

const entry = (id: string): LibraryEntry => ({
  id,
  text: `post ${id}`,
  createdAt: '2026-01-01T00:00:00.000Z',
});

describe('Store', () => {
  let backend: MemoryStorage;
  let store: Store;

  beforeEach(() => {
    backend = new MemoryStorage();
    store = new Store(backend);
  });

  it('round-trips the voice profile and removes it when blank', () => {
    store.setProfile('My style');
    expect(store.getProfile()).toBe('My style');
    store.setProfile('  ');
    expect(backend.getItem(STORAGE_KEYS.profile)).toBeNull();
  });

  it('adds library entries newest-first and caps the size', () => {
    store.addToLibrary([entry('a')]);
    store.addToLibrary([entry('b')]);
    expect(store.getLibrary().map((e) => e.id)).toEqual(['b', 'a']);

    store.setLibrary(Array.from({ length: MAX_LIBRARY_ENTRIES + 5 }, (_, i) => entry(String(i))));
    expect(store.getLibrary()).toHaveLength(MAX_LIBRARY_ENTRIES);
  });

  it('removes a single entry and clears the library', () => {
    store.setLibrary([entry('a'), entry('b')]);
    store.removeFromLibrary('a');
    expect(store.getLibrary().map((e) => e.id)).toEqual(['b']);
    store.clearLibrary();
    expect(store.getLibrary()).toEqual([]);
  });

  it('ignores corrupted or invalid library data', () => {
    backend.setItem(STORAGE_KEYS.library, '{not json');
    expect(store.getLibrary()).toEqual([]);
    backend.setItem(STORAGE_KEYS.library, JSON.stringify([entry('ok'), { id: 1 }, null]));
    expect(store.getLibrary().map((e) => e.id)).toEqual(['ok']);
  });

  it('keeps working in memory when storage throws', () => {
    const broken = new MemoryStorage();
    broken.setItem = () => {
      throw new DOMException('quota', 'QuotaExceededError');
    };
    const fragile = new Store(broken);
    expect(fragile.setProfile('Still here')).toBe(false);
    expect(fragile.getProfile()).toBe('Still here');
  });

  it('works without any storage backend', () => {
    const memoryOnly = new Store(null);
    memoryOnly.setNotes('draft notes');
    expect(memoryOnly.getNotes()).toBe('draft notes');
  });

  it('migrates data saved by the original version of the app', () => {
    backend.setItem('gd_style_profile', 'Legacy profile');
    backend.setItem(
      'gd_history',
      JSON.stringify([
        { id: 'x1', text: 'Old post', date: '2025-05-01T10:00:00.000Z' },
        { bad: true },
      ]),
    );
    store.migrateLegacy();

    expect(store.getProfile()).toBe('Legacy profile');
    expect(store.getLibrary()).toEqual([
      { id: 'x1', text: 'Old post', createdAt: '2025-05-01T10:00:00.000Z' },
    ]);
    expect(backend.getItem('gd_style_profile')).toBeNull();
    expect(backend.getItem('gd_history')).toBeNull();
  });

  it('does not overwrite newer data during migration', () => {
    store.setProfile('Current');
    backend.setItem('gd_style_profile', 'Legacy');
    store.migrateLegacy();
    expect(store.getProfile()).toBe('Current');
  });
});

describe('splitSamples', () => {
  it('splits on dashed separator lines, including the legacy "--- Post 1 ---" style', () => {
    expect(splitSamples('first\n---\nsecond')).toEqual(['first', 'second']);
    expect(splitSamples('--- Post 1 ---\nalpha\n\n--- Post 2 ---\nbeta')).toEqual([
      'alpha',
      'beta',
    ]);
  });
  it('treats text without separators as a single sample', () => {
    expect(splitSamples('just one post')).toEqual(['just one post']);
    expect(splitSamples('   ')).toEqual([]);
  });
});

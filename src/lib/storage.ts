import type { PostAngle } from '../../shared/contract';

/** A single saved draft in the user's local library. */
export interface LibraryEntry {
  id: string;
  createdAt: string;
  text: string;
  angle?: PostAngle;
}

export const STORAGE_KEYS = {
  profile: 'ghostdraft:v1:profile',
  library: 'ghostdraft:v1:library',
  notes: 'ghostdraft:v1:notes',
} as const;

/** Keys written by the original single-file version of the app. */
const LEGACY_KEYS = { profile: 'gd_style_profile', history: 'gd_history' } as const;

export const MAX_LIBRARY_ENTRIES = 90;

/**
 * Thin, failure-tolerant wrapper around Web Storage.
 *
 * localStorage can be unavailable (private mode, blocked cookies) or full.
 * Every access is guarded so the app keeps working in memory instead of
 * crashing; `write` reports whether data was actually persisted.
 */
export class Store {
  private readonly memory = new Map<string, string>();

  constructor(private readonly backend: Storage | null = safeLocalStorage()) {}

  read(key: string): string | null {
    try {
      const value = this.backend?.getItem(key);
      if (value !== null && value !== undefined) return value;
    } catch {
      /* fall through to the in-memory copy */
    }
    return this.memory.get(key) ?? null;
  }

  write(key: string, value: string): boolean {
    this.memory.set(key, value);
    try {
      this.backend?.setItem(key, value);
      return this.backend !== null;
    } catch {
      return false;
    }
  }

  remove(key: string): void {
    this.memory.delete(key);
    try {
      this.backend?.removeItem(key);
    } catch {
      /* ignore */
    }
  }

  getProfile(): string {
    return this.read(STORAGE_KEYS.profile) ?? '';
  }

  setProfile(profile: string): boolean {
    if (!profile.trim()) {
      this.remove(STORAGE_KEYS.profile);
      return true;
    }
    return this.write(STORAGE_KEYS.profile, profile);
  }

  getNotes(): string {
    return this.read(STORAGE_KEYS.notes) ?? '';
  }

  setNotes(notes: string): void {
    if (notes) this.write(STORAGE_KEYS.notes, notes);
    else this.remove(STORAGE_KEYS.notes);
  }

  getLibrary(): LibraryEntry[] {
    const raw = this.read(STORAGE_KEYS.library);
    if (!raw) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(isLibraryEntry) : [];
    } catch {
      return [];
    }
  }

  setLibrary(entries: LibraryEntry[]): boolean {
    return this.write(STORAGE_KEYS.library, JSON.stringify(entries.slice(0, MAX_LIBRARY_ENTRIES)));
  }

  /** Adds entries to the front of the library (newest first). */
  addToLibrary(entries: LibraryEntry[]): boolean {
    return this.setLibrary([...entries, ...this.getLibrary()]);
  }

  removeFromLibrary(id: string): void {
    this.setLibrary(this.getLibrary().filter((entry) => entry.id !== id));
  }

  clearLibrary(): void {
    this.remove(STORAGE_KEYS.library);
  }

  /** One-time import of data saved by the original version of the app. */
  migrateLegacy(): void {
    const legacyProfile = this.read(LEGACY_KEYS.profile);
    if (legacyProfile && !this.read(STORAGE_KEYS.profile)) this.setProfile(legacyProfile);

    const legacyHistory = this.read(LEGACY_KEYS.history);
    if (legacyHistory && !this.read(STORAGE_KEYS.library)) {
      try {
        const parsed: unknown = JSON.parse(legacyHistory);
        if (Array.isArray(parsed)) {
          const entries = parsed.flatMap((item): LibraryEntry[] => {
            if (typeof item !== 'object' || item === null) return [];
            const { id, text, date } = item as Record<string, unknown>;
            if (typeof text !== 'string' || !text.trim()) return [];
            return [
              {
                id: typeof id === 'string' ? id : createId(),
                text,
                createdAt: typeof date === 'string' ? date : new Date().toISOString(),
              },
            ];
          });
          if (entries.length) this.setLibrary(entries);
        }
      } catch {
        /* unreadable legacy data is simply skipped */
      }
    }

    this.remove(LEGACY_KEYS.profile);
    this.remove(LEGACY_KEYS.history);
  }
}

export function createId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function isLibraryEntry(value: unknown): value is LibraryEntry {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.id === 'string' &&
    typeof entry.text === 'string' &&
    typeof entry.createdAt === 'string'
  );
}

function safeLocalStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/**
 * Live dictation built on the browser's Web Speech API.
 *
 * Chrome ends a recognition session after a pause in speech, so while the user
 * still wants to dictate we transparently restart it, accumulating finalised
 * text across sessions.
 */

// Minimal typings: the Web Speech API is not yet in TypeScript's DOM lib.
interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly [index: number]: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  readonly resultIndex: number;
  readonly results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionErrorEventLike {
  readonly error: string;
}
interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

export type DictationState = 'idle' | 'starting' | 'listening';

export interface DictationCallbacks {
  /** Called with all text finalised so far in this dictation, plus the in-progress phrase. */
  onTranscript(finalText: string, interimText: string): void;
  onStateChange(state: DictationState): void;
  onError(message: string): void;
}

const ERROR_MESSAGES: Record<string, string> = {
  'not-allowed':
    'Microphone access was blocked. Allow it in your browser’s site settings, or type instead.',
  'service-not-allowed':
    'Speech recognition is disabled in this browser. You can type your notes instead.',
  'audio-capture': 'No microphone was found. Check your device, or type your notes instead.',
  network: 'Speech recognition needs an internet connection. You can type your notes instead.',
  'language-not-supported':
    'Speech recognition doesn’t support your browser language. Try typing instead.',
};

export function getSpeechRecognition(win: Window = window): SpeechRecognitionConstructor | null {
  const w = win as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export class Dictation {
  private recognition: SpeechRecognitionLike | null = null;
  private wantsToListen = false;
  private finalText = '';
  private state: DictationState = 'idle';

  constructor(
    private readonly callbacks: DictationCallbacks,
    private readonly Recognition: SpeechRecognitionConstructor | null = getSpeechRecognition(),
    private readonly lang = navigator.language || 'en-US',
  ) {}

  get isSupported(): boolean {
    return this.Recognition !== null;
  }

  get isActive(): boolean {
    return this.wantsToListen;
  }

  start(): void {
    if (!this.Recognition || this.wantsToListen) return;
    this.wantsToListen = true;
    this.finalText = '';
    this.setState('starting');
    this.recognition ??= this.create();
    this.safeStart();
  }

  stop(): void {
    if (!this.wantsToListen) return;
    this.wantsToListen = false;
    try {
      this.recognition?.stop();
    } catch {
      /* already stopped */
    }
    this.setState('idle');
  }

  private create(): SpeechRecognitionLike {
    const recognition = new this.Recognition!();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = this.lang;

    recognition.onstart = () => {
      if (this.wantsToListen) this.setState('listening');
    };

    recognition.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const text = result?.[0]?.transcript ?? '';
        if (result?.isFinal) this.finalText = joinSpoken(this.finalText, text);
        else interim += text;
      }
      this.callbacks.onTranscript(this.finalText, interim.trim());
    };

    recognition.onerror = (event) => {
      // "no-speech" and "aborted" are routine; the session simply restarts.
      if (event.error === 'no-speech' || event.error === 'aborted') return;
      this.wantsToListen = false;
      this.setState('idle');
      this.callbacks.onError(
        ERROR_MESSAGES[event.error] ?? 'Dictation stopped unexpectedly. Please try again.',
      );
    };

    recognition.onend = () => {
      if (this.wantsToListen) this.safeStart();
      else this.setState('idle');
    };

    return recognition;
  }

  private safeStart(): void {
    try {
      this.recognition?.start();
    } catch {
      // start() throws if a session is already running; that's fine.
    }
  }

  private setState(state: DictationState): void {
    if (this.state === state) return;
    this.state = state;
    this.callbacks.onStateChange(state);
  }
}

/** Joins two chunks of recognised speech with exactly one space. */
export function joinSpoken(existing: string, addition: string): string {
  const a = existing.trimEnd();
  const b = addition.trim();
  if (!a) return b;
  if (!b) return a;
  return `${a} ${b}`;
}

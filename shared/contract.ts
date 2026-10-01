/**
 * The API contract shared by the browser client and the Node server.
 *
 * Keeping limits and validation in one place means the UI can give instant
 * feedback while the server remains the source of truth.
 */

export const LIMITS = {
  /** Minimum number of words in a brain dump before drafting is useful. */
  minTranscriptWords: 10,
  /** Upper bound on the brain dump (~10 minutes of speech). */
  maxTranscriptChars: 8_000,
  /** Upper bound on the pasted style samples. */
  maxStyleProfileChars: 12_000,
  /** A style profile shorter than this carries too little signal to be useful. */
  minStyleProfileChars: 50,
  /** LinkedIn's hard limit for the body of a post. */
  linkedInMaxChars: 3_000,
} as const;

export const POST_ANGLES = ['story', 'contrarian', 'insight'] as const;
export type PostAngle = (typeof POST_ANGLES)[number];

export const ANGLE_LABELS: Record<PostAngle, string> = {
  story: 'Story-led',
  contrarian: 'Contrarian take',
  insight: 'Direct insight',
};

export interface GenerateRequest {
  transcript: string;
  styleProfile?: string;
}

export interface Draft {
  angle: PostAngle;
  hook: string;
  body: string;
  cta: string;
}

export interface GenerateResponse {
  drafts: Draft[];
}

export interface ApiErrorBody {
  error: { code: ApiErrorCode; message: string };
}

export type ApiErrorCode =
  | 'invalid_request'
  | 'payload_too_large'
  | 'rate_limited'
  | 'not_configured'
  | 'upstream_error'
  | 'upstream_timeout'
  | 'not_found'
  | 'method_not_allowed'
  | 'internal_error';

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; message: string };

export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed === '' ? 0 : trimmed.split(/\s+/).length;
}

/** Validates and normalises an untrusted `/api/generate` request body. */
export function validateGenerateRequest(input: unknown): ValidationResult<GenerateRequest> {
  if (typeof input !== 'object' || input === null) {
    return { ok: false, message: 'Request body must be a JSON object.' };
  }
  const { transcript, styleProfile } = input as Record<string, unknown>;

  if (typeof transcript !== 'string') {
    return { ok: false, message: '`transcript` must be a string.' };
  }
  const cleanTranscript = transcript.trim();
  if (countWords(cleanTranscript) < LIMITS.minTranscriptWords) {
    return {
      ok: false,
      message: `Please share at least ${LIMITS.minTranscriptWords} words so there is something to work with.`,
    };
  }
  if (cleanTranscript.length > LIMITS.maxTranscriptChars) {
    return {
      ok: false,
      message: `Your notes are too long (max ${LIMITS.maxTranscriptChars.toLocaleString('en-US')} characters).`,
    };
  }

  if (styleProfile !== undefined && styleProfile !== null && typeof styleProfile !== 'string') {
    return { ok: false, message: '`styleProfile` must be a string when provided.' };
  }
  const cleanProfile = typeof styleProfile === 'string' ? styleProfile.trim() : '';
  if (cleanProfile.length > LIMITS.maxStyleProfileChars) {
    return {
      ok: false,
      message: `Your style samples are too long (max ${LIMITS.maxStyleProfileChars.toLocaleString('en-US')} characters).`,
    };
  }

  return {
    ok: true,
    value: cleanProfile
      ? { transcript: cleanTranscript, styleProfile: cleanProfile }
      : { transcript: cleanTranscript },
  };
}

/**
 * Validates a list of drafts. Used by the server on the model's output and by
 * the client on the server's response, so neither trusts the other blindly.
 */
export function parseDrafts(input: unknown): ValidationResult<Draft[]> {
  const list =
    typeof input === 'object' && input !== null && 'drafts' in input
      ? (input as { drafts: unknown }).drafts
      : input;

  if (!Array.isArray(list) || list.length === 0) {
    return { ok: false, message: 'Expected a non-empty list of drafts.' };
  }

  const drafts: Draft[] = [];
  for (const [index, raw] of list.entries()) {
    if (typeof raw !== 'object' || raw === null) {
      return { ok: false, message: `Draft ${index + 1} is not an object.` };
    }
    const { angle, hook, body, cta } = raw as Record<string, unknown>;
    if (typeof hook !== 'string' || typeof body !== 'string' || !hook.trim() || !body.trim()) {
      return { ok: false, message: `Draft ${index + 1} is missing its hook or body.` };
    }
    drafts.push({
      angle: isPostAngle(angle) ? angle : (POST_ANGLES[index % POST_ANGLES.length] as PostAngle),
      hook: hook.trim(),
      body: normaliseNewlines(body).trim(),
      cta: typeof cta === 'string' ? cta.trim() : '',
    });
  }
  return { ok: true, value: drafts };
}

/** Joins a draft into the exact text a user would paste into LinkedIn. */
export function draftToText(draft: Pick<Draft, 'hook' | 'body' | 'cta'>): string {
  return [draft.hook, draft.body, draft.cta].filter((part) => part.trim() !== '').join('\n\n');
}

function isPostAngle(value: unknown): value is PostAngle {
  return typeof value === 'string' && (POST_ANGLES as readonly string[]).includes(value);
}

/** Models occasionally return literal "\n" sequences instead of real newlines. */
function normaliseNewlines(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/\\n/g, '\n');
}

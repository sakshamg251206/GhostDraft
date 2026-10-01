import {
  parseDrafts,
  type ApiErrorCode,
  type Draft,
  type GenerateRequest,
} from '../../shared/contract';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: ApiErrorCode | 'network_error' | 'aborted',
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const CLIENT_TIMEOUT_MS = 60_000;

/** Requests three drafts from the GhostDraft server. */
export async function requestDrafts(
  request: GenerateRequest,
  { signal, fetchImpl = fetch }: { signal?: AbortSignal; fetchImpl?: typeof fetch } = {},
): Promise<Draft[]> {
  const timeout = AbortSignal.timeout(CLIENT_TIMEOUT_MS);
  const combined = signal ? anySignal([signal, timeout]) : timeout;

  let response: Response;
  try {
    response = await fetchImpl('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal: combined,
    });
  } catch (error) {
    if (signal?.aborted) throw new ApiError('Cancelled.', 'aborted');
    if (timeout.aborted) {
      throw new ApiError(
        'This is taking longer than expected. Please try again.',
        'upstream_timeout',
      );
    }
    void error;
    throw new ApiError(
      'Could not reach the GhostDraft server. Check your connection and try again.',
      'network_error',
    );
  }

  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const apiError = (payload as { error?: { code?: ApiErrorCode; message?: string } } | null)
      ?.error;
    throw new ApiError(
      apiError?.message ?? `The server responded with an error (${response.status}).`,
      apiError?.code ?? 'internal_error',
    );
  }

  const drafts = parseDrafts(payload);
  if (!drafts.ok) {
    throw new ApiError(
      'The server returned an unexpected response. Please try again.',
      'upstream_error',
    );
  }
  return drafts.value;
}

/** `AbortSignal.any` with a fallback for browsers that predate it. */
function anySignal(signals: AbortSignal[]): AbortSignal {
  if (typeof AbortSignal.any === 'function') return AbortSignal.any(signals);
  const controller = new AbortController();
  for (const s of signals) {
    if (s.aborted) {
      controller.abort(s.reason);
      break;
    }
    s.addEventListener('abort', () => controller.abort(s.reason), { once: true });
  }
  return controller.signal;
}

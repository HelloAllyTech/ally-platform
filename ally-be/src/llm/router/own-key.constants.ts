/**
 * MESH2: OpenRouter refused a builder's own key (401, 402, 403) on a live call. The call log
 * emits this; the own-key service marks the account's key failing and alerts the builder at once.
 */
export const OWN_KEY_REFUSED_EVENT = 'model_call.own_key_refused';
export const OWN_KEY_REFUSED_CODE = 'own_key_refused';

export interface OwnKeyRefused {
  chatbotId: string | null;
  accountId: string | null;
}

/**
 * OpenRouter refusing a builder's OWN key (401 bad, 402 no credit, 403 blocked) is logged as
 * `own_key_refused`, so the call log marks the key failing and tells the builder.
 */
export function ownKeyErrorCode(
  decision: { keySource?: 'ally' | 'own' } | null | undefined,
  error: unknown,
): string | undefined {
  if (decision?.keySource !== 'own') return undefined;
  const e = error as any;
  const status = e?.status ?? e?.statusCode ?? e?.response?.status;
  return status === 401 || status === 402 || status === 403
    ? OWN_KEY_REFUSED_CODE
    : undefined;
}

/**
 * RO1 D (M12-6): how Ally names itself to OpenRouter on every model call, so its calls show
 * under the app's name in OpenRouter's activity and rankings. `X-OpenRouter-Title` is the
 * current header; `X-Title` is the older one OpenRouter still reads. ally-ai sends the same
 * (`app/core/llm/dispatch.py`). Never a key or anything about a bot or a person.
 */
export const OPENROUTER_APP_HEADERS: Readonly<Record<string, string>> = {
  'HTTP-Referer': 'https://helloally.ai',
  'X-OpenRouter-Title': 'Ally',
  'X-Title': 'Ally',
};

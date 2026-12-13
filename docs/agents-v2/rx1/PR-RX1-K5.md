# PR RX1 K5: a Hinglish chat stays Hinglish

Part 2 of RX1, finding K5 (`family-D-F-G-K.md` on the family A branch). It was taken out of the E+K PR (#622) because it changes which approved safety text a Hinglish visitor gets. Approved 13 Dec.

## What changes

- `replyLanguageOf` (`chatbot/engine/reply-language.ts`) returns `hi-latn` for a stored `hi-Latn` locale when the message itself has no language cue (a name and a number, or "ok"). Before, every stored `hi*` locale gave Devanagari.
- The fixed replies and buttons follow it. So does the safety reply, because `crisis-alert.service` also calls `replyLanguageOf`: a visitor whose locale is Hinglish gets the approved Hinglish crisis text, not the Devanagari one.
- No crisis text, keyword rule, policy row, crisis prompt or risk model changed. The risk check decides the same; only the language of an approved text changes.

## Needs approval / gate

- None left. The change was approved on 13 Dec.
- Rule 6's held-out gate measures the reply family (crisis, check-in and so on), not its language, so this change can't move it.

## Before and after

|                                                 | Before (master)   | After                    |
| ----------------------------------------------- | ----------------- | ------------------------ |
| "Sneha 98200 12345", stored locale `hi-Latn`    | `hi` (Devanagari) | `hi-latn`                |
| "ok", stored locale `hi-latn`                   | `hi`              | `hi-latn`                |
| "Sneha 98200 12345", stored locale `hi-IN`      | `hi`              | `hi` (unchanged)         |
| `reply-language.spec.ts` + `src/chatbot/safety` | 179 passed        | 182 passed (3 new cases) |

## Not done

- Using the language the conversation has settled into when no locale is stored. That needs a decision about which signal wins.

## How to test

```bash
cd ally-be
JEST_MAX_WORKERS=1 npx jest src/chatbot/engine/test/reply-language.spec.ts src/chatbot/safety --forceExit
```

Manual: proposal b50b2360-fffc-4ea2-b089-fb7cec606b18

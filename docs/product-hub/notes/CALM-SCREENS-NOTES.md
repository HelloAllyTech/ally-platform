# The new menu, two places in Decisions, and one set of words (12-30)

Branch `feat/product-hub-calm-screens`, on top of [`QUESTIONS-AND-ROLES-NOTES.md`](QUESTIONS-AND-ROLES-NOTES.md).

## Menu
- **Ideas · Decisions · Roadmap · Settings**, for everyone. A role decides what you can do, not what you see.
- "Home" is called Ideas. Its address, `/product-hub`, is unchanged.
- Bugs is one of Settings' tools now, behind the same gate. Its waiting count shows on Settings and on its line
  in the Tools menu. `/product-hub/bugs…` links still work.

## Decisions is two places
- **PRDs** (`/needs-you/prds`, `PrdsPage`): the shelf, or, while there is no metric, the PRDs one card at a time.
- **Questions** (`/needs-you`): everything else that waits. Old links, with `?q=`, `?d=`, `?show=` or `?tag=`,
  open here as before.
- `isPrdRow` is the only rule for which place a row is in. The Decisions badge is the two counts together.
- Decisions opens on PRDs, or on Questions when only questions wait. On a phone the two are one picker.
- "Decided" is still one list for both. Opened from PRDs it shows under Questions.

## Words
- On screen: Note, PRD, Release. Never opportunity, theme, candidate, draft, piece or lock.
- "Opportunity" became PRD, "piece" section, "locked" agreed, "theme" subject, and the stage "To Build" Approved.
  "Idea" stays: it is what a PRD is before it is one. OPP codes stay as numbers.
- `__tests__/hubWords.test.ts` fails when a retired word returns to a word file.
- Code names, addresses, API keys, logs and what the models are told keep the old words, on purpose.
- Text already stored (old notifications, old version labels) keeps the words it was written with.
- The Roadmap's own button for work that is already decided is "Add to Roadmap", so "New PRD" means one thing.

## Test
`npx vitest run src/pages/ProductHub` in `ally-web/apps/ally-admin-dashboard`; `npx jest src/product-hub` in `ally-be`.

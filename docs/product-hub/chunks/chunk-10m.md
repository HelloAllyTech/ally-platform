# Chunk 10m: Answer it myself

**The gap (prod, 2026-12-09):** the owner answers a check twice and the judge still finds it unmet.
After two asks (`INTERVIEW_LIMITS.ASKS_PER_CHECK`) the interview stops asking it, and it waits
under "Asked twice, still open" for someone who knows. While the Hub is owner-only there is nobody
to pass it to, so the piece can never lock and the idea can never become an Opportunity. Start again
did nothing: the check was still left out.

## What changed

- **Admin.** Each row under "Asked twice, still open" has **Answer it myself** next to Pass to….
  Pass to… offers it too when nobody else can see the Hub. The line under the heading now says
  "Pass each to them, or answer it yourself." Taking a check back says "It's back with you. Its
  next question will come up in the chat." (a continuation of the owner's choice, [FP-1070]). The
  owner answers the new question in the composer, as for any question. Pass to… is unchanged when
  someone else can take the check.
- **ally-be.** `POST /v1/product-hub/ideas/:id/interview/questions/:questionId/take-back` with
  `{ criterionKey }` (`InterviewService.takeBack`). It checks the toggle and that the idea is the
  caller's, and accepts only a check that is stuck now on that card. It records a `take_back` move
  and starts a deep pass on the card's piece, as Start again does.
- **Rules** (`interview.rules.ts`): `takenBackSince` is the take-back's version of
  `declinedSince`. `askAgainSince` takes the later of the two, so asks before it stop counting.
  `stuckChecks` is the one definition of a stuck check, used by the view and by `takeBack`. Every
  place that counted asks reads `askAgainSince`: the turns, the view's `stuck` and `passFirst`, and
  the gateway's `since`, which feeds `askedEnough` and `checkQuestion`. The check gets up to two
  more asks, then waits again, and can be taken back again.

- **Stuck rows on narrow screens** stack the check, then its question, then the actions. From `sm`
  up they sit in one row. At 390px the question used to squeeze to one word per line.
- **When the page waits on the reader themself.** The view now sends `deciderUserId` on bet
  decisions and `strategyOwnerUserId` on conflicts (additive). When either is the signed-in user,
  the page says "This waits on your decision in Needs you." (a bet decision) or "This waits on your
  answer in Strategy." (a conflict card, which lives on the Strategy feed, not in Needs you), with a
  link. It no longer says "nothing is needed from you". When someone else is named (the usual
  case, now that the product owner is Sandeep), the page is unchanged.

**Unchanged:** the ask limit, the judge, passing when other people exist, and everything outside
the Hub.

## Storage

The marker is a row in the existing `product_hub_question_moves`, with `kind = 'take_back'` on the
check's last card. `note` holds the check's key, because a card can serve more than one check. That
needed one additive migration, `1995020000000-AddProductHubQuestionTakeBack`, which widens the
kind CHECK. `down` deletes the `take_back` rows and narrows the CHECK back. A question card row
could not carry the marker without a new status or column: no existing status means "asks before
this don't count", and a copied card would show in the chat. Nothing else reads `take_back` moves.
Chains and send-back count only pass, pass on and send back, and the inbox maps no event for it.

## Not done here

**"Waiting on me" in the Roadmap list** is worked out in the admin from Needs you items and bet
decisions only. It never counts the owner's own interview, so a stuck check (or a waiting question)
on their own idea doesn't show there. To fix that, the ideas list would need a per-idea "waits on
you" flag. That means the pieces view for each idea, because stuck needs the checks' verdicts. Left
for a later chunk.

Manual: none. The Hub is Dark and owner-only.

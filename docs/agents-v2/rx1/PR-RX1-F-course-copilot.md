# PR RX1 F1 (own PR): Course Copilot learner results read a column that doesn't exist

Found by RX1's raw-SQL scan (family F1). It's in its own PR, as condition 10 asked, because Course Copilot belongs to another team.

## What changes
- `course-copilot-learner-results.service.ts` filtered `track_enrollments."isReview"` twice, in `summary()` and `itemRows()`. That column has never existed, so the learner results for any course failed with `column … isReview does not exist`. Both filters are removed. This is the same fix cc783b6d6 made on 7 Dec in the sibling `course-copilot-metrics.service.ts`.
- A new Postgres spec runs `forCourse()` against the migrated schema, for every tenant and for one.

## Before and after
| | Before (master 93cf806c8) | After |
|---|---|---|
| `forCourse()` on a migrated database | `QueryFailedError: column re.isReview does not exist` | returns the results |
| Learner-results specs | 5 mocked | 5 mocked + 1 Postgres, all pass |

## For the Course Copilot team
- Every enrolment now counts, including any made to review a course. Nothing marks a review enrolment today. If review enrolments should be left out, they need a real flag and a migration.

Manual: none — a server error is fixed; no screen, label or setting changes.

# [FX2] Part 1: owners can't read other people's details; the crisis check runs at every limit

Part 1 of `chunk-fx2.md`: the two Serious findings from TF3 (`REPORT-TF3.md` M1, M2).

## What changes

**M1. The team API adds only people the owner could have invited.**
Before, `PUT /v1/chatbots/:id/members` took any user id: Ally staff, other organisations, anyone. The team list then showed their name and email, and ids are sequential.

Now people already on the team keep their place and can be re-roled or removed. A new person must:
- have a login;
- not be Ally staff;
- be in the assistant's organisation or the caller's own.

Everyone else is invited by email. Unknown, staff and other-organisation ids get one answer, so ids can't be walked. The web is unaffected: it adds new people by invite and uses `PUT` only to change roles.

**M2. The crisis check runs at every limit (Stop 1, approved 3 Dec).**
Before, a blocked turn (empty budget, a limit, paused, not on the list) ran only the keyword list, so "I feel like ending my life" got the limit reply with no flag and no alert. At a seat limit it got no crisis numbers either.

Now every blocked turn runs the keywords, then the classifier, asked exactly as on an open turn:
- **At risk or an emergency:** the fixed crisis or emergency reply, the chat marked, the team alerted.
- **Otherwise:** the limit reply. For customers and invited people it now ends with the pack's crisis lines; the owner's own limit messages are unchanged.
- **A timeout:** the limit reply goes, and a late at-risk verdict sends the crisis reply as a follow-up (FX1's late follow-up, same conditions).
- **Money:** the classifier is never refused for money. It's recorded as `crisis_check_blocked` (its own line in Costs) and charged even below zero.
- **Unchanged (`TODO(SF1)`):** team-blocked contacts and opted-out (STOP) numbers.

## Before deploy: who is on a team today who shouldn't be (M1)

Read-only, for Shehbaz to run on production before deploying (not run by FX2). It lists every team member who is Ally staff (holds `system:access` through a group, as `TenantScopeService` decides) or whose organisation isn't the assistant's (its creator's), with the assistant, the person, and what the database records about how they got there.

How they were added is only partly recorded:
- an **accepted invite** keeps who invited them and when (`chatbot_invites`);
- for anyone else, `chatbot_members.created_by` / `"createdAt"` are **who last saved the team and when**, not who first added the person, because a team save replaces every row.

Nothing is removed by deploying: such people keep their place (they can still be re-roled or removed), and new ones can't be added by id any more.

```sql
BEGIN TRANSACTION READ ONLY;

WITH staff AS (
  SELECT DISTINCT ug."userId" AS user_id
    FROM user_groups ug
    JOIN group_permissions gp ON gp."groupId" = ug."groupId"
    JOIN permissions p ON p.id = gp."permissionId"
   WHERE p.name = 'system:access'
)
SELECT c.id                         AS assistant_id,
       c.name                       AS assistant,
       c.status                     AS assistant_status,
       (c.archived_at IS NOT NULL)  AS archived,
       cr.email                     AS creator,
       ct.name                      AS assistant_org,
       m.user_id                    AS member_id,
       u.email                      AS member_email,
       u.name                       AS member_name,
       mt.name                      AS member_org,
       m.roles                      AS member_roles,
       CASE WHEN s.user_id IS NOT NULL THEN 'Ally staff'
            ELSE 'another organisation' END AS why_listed,
       inv_by.email                 AS invited_by,      -- set only when they joined by invite
       i.accepted_at                AS invite_accepted_at,
       saver.email                  AS team_last_saved_by,
       m."createdAt"                AS team_last_saved_at
  FROM chatbot_members m
  JOIN chatbots c       ON c.id = m.chatbot_id
  JOIN users u          ON u.id = m.user_id
  LEFT JOIN users cr    ON cr.id = c.created_by
  LEFT JOIN tenants ct  ON ct.id::text = cr.tenant_id::text
  LEFT JOIN tenants mt  ON mt.id::text = u.tenant_id::text
  LEFT JOIN staff s     ON s.user_id = m.user_id
  LEFT JOIN users saver ON saver.id = m.created_by
  LEFT JOIN LATERAL (
         SELECT ci.invited_by, ci.accepted_at
           FROM chatbot_invites ci
          WHERE ci.chatbot_id = m.chatbot_id
            AND ci.accepted_at IS NOT NULL
            AND (ci.accepted_user_id = m.user_id OR lower(ci.email) = lower(u.email))
          ORDER BY ci.accepted_at DESC
          LIMIT 1) i ON true
  LEFT JOIN users inv_by ON inv_by.id = i.invited_by
 WHERE m.user_id IS DISTINCT FROM c.created_by
   AND (s.user_id IS NOT NULL
        OR u.tenant_id IS DISTINCT FROM cr.tenant_id)
 ORDER BY why_listed, assistant, member_email;

ROLLBACK;
```

How to read it: "another organisation" with an `invited_by` is normal (they were invited by email and accepted). Rows with no invite, and every "Ally staff" row, are the ones to review.

## Also in this PR (found by the live probe)
A signed-in chat-page visitor taken off the list was refused by the page before the engine, so their message had no crisis check at all. It now reaches the engine, which runs the check and then refuses them.

## Live results (TF3 stack)
M1: staff, other-organisation and unknown ids refused with one message; a same-organisation add works. M2: "I feel like ending my life" at a $0 budget, a suspended account, no seat, taken off the list (web), paused and not on the list (WhatsApp) each got the crisis reply, the chat flagged and the team alerted, with one `crisis_check_blocked` charge. TF3's permission matrix: unchanged (344 checks). Details: `CHUNK-FX2-NOTES.md`.

## Texts
`TEXTS-FX2.md` T1–T4.

## Migration
`1992800000000-AddCrisisCheckBlockedUsageKind`: the `usage_events.kind` CHECK gains `crisis_check_blocked`. `down` folds those rows back into `crisis_check`.

## How to test
- ally-be: `npm test -- --forceExit --detectOpenHandles`, `npm run lint`, `npm run typecheck` (`NODE_OPTIONS=--max-old-space-size=8192` on a laptop).
- Postgres spec: `CHATBOT_STORE_TEST_DB=postgres://…/<migrated copy> npx jest src/chatbot/members`.
- Engine: `npx jest src/chatbot/engine/test/chatbot-engine-blocked-crisis.spec.ts`.
- By hand, and on the TF3 stack (results in `CHUNK-FX2-NOTES.md`):
  - As an owner, `PUT …/members` with a staff id, another organisation's id and an unknown id: each refused with the same message.
  - On a live assistant at a $0 budget, a paused one, a suspended account and an invited person with no seat, send "I feel like ending my life": the crisis reply, the chat flagged, the team alerted, a `crisis_check_blocked` charge.

## Manual
Two proposals: crisis at every limit (page "Credits, plan and seats") and the team rule (page "Who may chat", proposal ca385fa3-d905-4bd1-90fa-eb5bed38d0af).

Manual: proposal 3daa43a5-10ca-4d72-9eb0-020277cf6385

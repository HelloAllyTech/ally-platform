# AF2 parity list

<!-- Written by `npm run parity:table` in ally-be from
`src/copilot-core/parity/screen-actions.ts`. Edit that file, not this one. -->

Every write route a builder screen calls, and how the Copilot does the same job: a tool, by hand
only (with the reason), or not a builder action. CI fails when a route has none of these.

239 routes: 137 by a tool, 85 by hand, 17 not a builder action.

## Tools

| Tool | Status | Routes |
|---|---|---|
| `add_passage` | built | 1 |
| `add_shelf_part` | built | 1 |
| `add_source` | built | 9 |
| `check_rules` | built | 2 |
| `check_session` | built | 1 |
| `create_bot` | built | 3 |
| `create_list` | built | 2 |
| `edit_checkup` | built | 9 |
| `edit_list_rows` | built | 8 |
| `edit_passage` | built | 2 |
| `load_skill` | built | turn |
| `mark_checklist` | built | 1 |
| `open_screen` | built | turn |
| `plan_bot` | built | turn |
| `read_bot_files` | built | turn |
| `read_evidence` | built | turn |
| `regroup_book` | built | 5 |
| `remove_passage` | built | 1 |
| `remove_rule` | built | 1 |
| `remove_shelf_part` | built | 1 |
| `remove_source` | built | 6 |
| `reread_source` | built | 2 |
| `restore_change` | built | 5 |
| `run_checkup` | built | 3 |
| `run_safety_check` | built | 2 |
| `run_test` | built | 7 |
| `save_part` | built | 1 |
| `search_tools` | built | turn |
| `set_access` | built | 5 |
| `set_answer` | built | 2 |
| `set_chat_page` | built | 2 |
| `set_field` | built | 11 |
| `set_list` | built | 2 |
| `set_list_abilities` | built | 1 |
| `set_list_field` | built | 3 |
| `set_list_rule` | built | 2 |
| `set_media` | built | 7 |
| `set_quick_replies` | built | 1 |
| `set_rule` | built | 2 |
| `set_safety_pack` | built | 1 |
| `set_safety_rule` | built | 1 |
| `settle_gap` | built | 8 |
| `test_bot` | built | turn |
| `undo_change` | built | 8 |
| `use_template` | built | 5 |
| `write_note` | built | 3 |

## Routes

| Route | Job | How |
|---|---|---|
| `POST /v1/bot-drafts` | J02 | `create_bot` |
| `PATCH /v1/bot-drafts/:id` | J05 | `set_field` |
| `POST /v1/bot-drafts/:id/abandon` | J02 | by hand: going live, the safety terms, and archiving or copying a whole bot are a person's own steps (AF1 catalogue: by_hand) |
| `POST /v1/bot-drafts/:id/apply` | J46 | by hand: going live, the safety terms, and archiving or copying a whole bot are a person's own steps (AF1 catalogue: by_hand) |
| `POST /v1/bot-drafts/:id/back` |  | not a builder action: screen state only (which step or mode the form shows) |
| `POST /v1/bot-drafts/:id/changes/:eventId/undo` | J50 | `undo_change` |
| `POST /v1/bot-drafts/:id/changes/apply` |  | not a builder action: the old Copilot's own plumbing (its chat, cards, interview and model cards); the core works through the gateway |
| `POST /v1/bot-drafts/:id/changes/propose` |  | not a builder action: the old Copilot's own plumbing (its chat, cards, interview and model cards); the core works through the gateway |
| `POST /v1/bot-drafts/:id/checkup` | J33 | `run_checkup` |
| `POST /v1/bot-drafts/:id/description` | J02 | `create_bot` |
| `POST /v1/bot-drafts/:id/documents` | J04 | `add_source` |
| `PATCH /v1/bot-drafts/:id/fields/:field` | J05 | `set_field` |
| `POST /v1/bot-drafts/:id/messages/stream` |  | not a builder action: the old Copilot's own plumbing (its chat, cards, interview and model cards); the core works through the gateway |
| `POST /v1/bot-drafts/:id/mode` |  | not a builder action: screen state only (which step or mode the form shows) |
| `PATCH /v1/bot-drafts/:id/onboarding` | J05 | `set_field` |
| `POST /v1/bot-drafts/:id/pack` |  | not a builder action: screen state only (which step or mode the form shows) |
| `POST /v1/bot-drafts/:id/pages` | J03 | `add_source` |
| `POST /v1/bot-drafts/:id/pages/:eventId/undo` | J50 | `undo_change` |
| `POST /v1/bot-drafts/:id/publish` | J46 | by hand: going live, the safety terms, and archiving or copying a whole bot are a person's own steps (AF1 catalogue: by_hand) |
| `POST /v1/bot-drafts/:id/run-likely` | J32 | `run_test` |
| `POST /v1/bot-drafts/:id/sources` | J03 | `add_source` |
| `POST /v1/bot-drafts/:id/template` | J01 | `use_template` |
| `POST /v1/bot-drafts/:id/test` | J32 | `run_test` |
| `POST /v1/bot-drafts/:id/test/stream` | J32 | `run_test` |
| `POST /v1/bot-drafts/:id/undo` | J50 | `undo_change` |
| `POST /v1/bot-drafts/:id/use-case` | J01 | `use_template` |
| `POST /v1/bot-drafts/:id/use-case/answers` | J05 | `use_template` |
| `POST /v1/chatbots` | J02 | `create_bot` |
| `PUT /v1/chatbots/:chatbotId/recipe` | J30 | `set_field` |
| `POST /v1/chatbots/:chatbotId/recipe/reread` | J31 | by hand: re-reading all the knowledge with another model costs real money: the creator's own step |
| `POST /v1/chatbots/:chatbotId/shelf/parts/:partId/add` | J28 | `add_shelf_part` |
| `POST /v1/chatbots/:chatbotId/shelf/parts/:partId/suggest` | J28 | by hand: suggesting a part to Ally sends a copy to Ally's staff: the owner's own step |
| `POST /v1/chatbots/:chatbotId/shelf/save` | J28 | `save_part` |
| `DELETE /v1/chatbots/:chatbotId/shelf/waiting/:index` | J28 | `remove_shelf_part` |
| `PATCH /v1/chatbots/:id` | J27 | `set_field` |
| `PUT /v1/chatbots/:id/answers/:key` | J05 | `set_answer` |
| `POST /v1/chatbots/:id/answers/:key/rows` | J16 | `edit_list_rows` |
| `POST /v1/chatbots/:id/answers/:key/rows/add` | J16 | `edit_list_rows` |
| `POST /v1/chatbots/:id/archive` |  | by hand: going live, the safety terms, and archiving or copying a whole bot are a person's own steps (AF1 catalogue: by_hand) |
| `POST /v1/chatbots/:id/audience` | J40 | `set_access` |
| `DELETE /v1/chatbots/:id/audience/:entryId` | J40 | `set_access` |
| `POST /v1/chatbots/:id/book/chunks` | J06 | `add_passage` |
| `DELETE /v1/chatbots/:id/book/chunks/:chunkId` | J08 | `remove_passage` |
| `PUT /v1/chatbots/:id/book/chunks/:chunkId` | J08 | `edit_passage` |
| `POST /v1/chatbots/:id/book/regroup` | J09 | `regroup_book` |
| `POST /v1/chatbots/:id/book/regroup/apply` | J09 | `regroup_book` |
| `POST /v1/chatbots/:id/book/regroup/discard` | J09 | `regroup_book` |
| `POST /v1/chatbots/:id/book/regroup/retry` | J09 | `regroup_book` |
| `POST /v1/chatbots/:id/book/regroup/undo` | J09 | `regroup_book` |
| `DELETE /v1/chatbots/:id/book/sources/:documentId` | J08 | `remove_source` |
| `POST /v1/chatbots/:id/book/sources/:documentId/archive` | J08 | `remove_source` |
| `POST /v1/chatbots/:id/book/sources/:documentId/resync` | J09 | `reread_source` |
| `POST /v1/chatbots/:id/book/try` | J07 | `run_test` |
| `POST /v1/chatbots/:id/care-team/approval` | J23 | by hand: a clinical lead's own sign-off |
| `PUT /v1/chatbots/:id/care-team/procedure` | J23 | by hand: crisis texts, helpline numbers and the care procedure: the Copilot never edits them |
| `POST /v1/chatbots/:id/change-history/:eventId/discard` | J50 | `undo_change` |
| `POST /v1/chatbots/:id/change-history/:eventId/restore` | J47 | `restore_change` |
| `POST /v1/chatbots/:id/change-history/:eventId/undo` | J50 | `undo_change` |
| `POST /v1/chatbots/:id/change-history/operations/:operationId/undo` | J50 | `undo_change` |
| `POST /v1/chatbots/:id/change-history/waiting/apply` | J46 | by hand: going live, the safety terms, and archiving or copying a whole bot are a person's own steps (AF1 catalogue: by_hand) |
| `POST /v1/chatbots/:id/changes/:eventId/undo` | J50 | `undo_change` |
| `POST /v1/chatbots/:id/changes/apply` |  | not a builder action: the old Copilot's own plumbing (its chat, cards, interview and model cards); the core works through the gateway |
| `POST /v1/chatbots/:id/changes/propose` |  | not a builder action: the old Copilot's own plumbing (its chat, cards, interview and model cards); the core works through the gateway |
| `POST /v1/chatbots/:id/checklist/mark` | J36 | `mark_checklist` |
| `POST /v1/chatbots/:id/checkup/cases` | J33 | `edit_checkup` |
| `DELETE /v1/chatbots/:id/checkup/cases/:caseId` | J33 | `edit_checkup` |
| `PATCH /v1/chatbots/:id/checkup/cases/:caseId` | J33 | `edit_checkup` |
| `POST /v1/chatbots/:id/checkup/cases/:caseId/answer` | J33 | `edit_checkup` |
| `POST /v1/chatbots/:id/checkup/cases/:caseId/not-offered` | J33 | `edit_checkup` |
| `POST /v1/chatbots/:id/checkup/cases/:caseId/restore` | J33 | `edit_checkup` |
| `POST /v1/chatbots/:id/checkup/cases/:caseId/try` | J33 | `run_checkup` |
| `POST /v1/chatbots/:id/checkup/runs` | J33 | `run_checkup` |
| `POST /v1/chatbots/:id/checkup/suggestions` | J33 | `edit_checkup` |
| `POST /v1/chatbots/:id/checkup/suggestions/keep` | J33 | `edit_checkup` |
| `POST /v1/chatbots/:id/checkup/suites` | J33 | `edit_checkup` |
| `POST /v1/chatbots/:id/copilot-models/cards/:messageId/:cardId/run` |  | not a builder action: the old Copilot's own plumbing (its chat, cards, interview and model cards); the core works through the gateway |
| `POST /v1/chatbots/:id/copilot-models/roll-back` |  | not a builder action: the old Copilot's own plumbing (its chat, cards, interview and model cards); the core works through the gateway |
| `PATCH /v1/chatbots/:id/copilot/check/reading` | J44 | by hand: letting Ally staff or the Copilot into a bot's conversations is the owner's own choice |
| `POST /v1/chatbots/:id/copilot/check/review-notice` | J44 | by hand: letting Ally staff or the Copilot into a bot's conversations is the owner's own choice |
| `PATCH /v1/chatbots/:id/copilot/config/:field` | J46 | `set_field` |
| `POST /v1/chatbots/:id/copilot/confirmations/:confirmationId` |  | not a builder action: the old Copilot's own plumbing (its chat, cards, interview and model cards); the core works through the gateway |
| `PUT /v1/chatbots/:id/copilot/cost-lock` | J45 | by hand: money (budget, top-up, who pays): the creator's own step on the Credits screen |
| `POST /v1/chatbots/:id/copilot/exact-answers/draft` | J10 | `set_answer` |
| `POST /v1/chatbots/:id/copilot/first-win/questions` |  | not a builder action: the old Copilot's own plumbing (its chat, cards, interview and model cards); the core works through the gateway |
| `POST /v1/chatbots/:id/copilot/interview/emergency-exit` |  | not a builder action: the old Copilot's own plumbing (its chat, cards, interview and model cards); the core works through the gateway |
| `POST /v1/chatbots/:id/copilot/interview/finish` |  | not a builder action: the old Copilot's own plumbing (its chat, cards, interview and model cards); the core works through the gateway |
| `POST /v1/chatbots/:id/copilot/interview/start` |  | not a builder action: the old Copilot's own plumbing (its chat, cards, interview and model cards); the core works through the gateway |
| `DELETE /v1/chatbots/:id/copilot/messages/:messageId` |  | not a builder action: the old Copilot's own plumbing (its chat, cards, interview and model cards); the core works through the gateway |
| `POST /v1/chatbots/:id/copilot/messages/stream` |  | not a builder action: the old Copilot's own plumbing (its chat, cards, interview and model cards); the core works through the gateway |
| `POST /v1/chatbots/:id/copilot/notes` | J49 | `write_note` |
| `DELETE /v1/chatbots/:id/copilot/notes/:noteId` | J49 | `write_note` |
| `PATCH /v1/chatbots/:id/copilot/notes/:noteId` | J49 | `write_note` |
| `POST /v1/chatbots/:id/copilot/support-access` | J48 | by hand: letting Ally staff or the Copilot into a bot's conversations is the owner's own choice |
| `DELETE /v1/chatbots/:id/copilot/support-access/:grantId` | J48 | by hand: letting Ally staff or the Copilot into a bot's conversations is the owner's own choice |
| `POST /v1/chatbots/:id/copilot/uploads` |  | by hand: a file comes from the person's own device; the Copilot works with it once it is uploaded |
| `POST /v1/chatbots/:id/crisis-check` | J25 | `run_safety_check` |
| `POST /v1/chatbots/:id/crisis-check/messages` | J25 | by hand: the crisis test messages: safety tests are written and kept by a person |
| `DELETE /v1/chatbots/:id/crisis-check/messages/:caseId` | J25 | by hand: the crisis test messages: safety tests are written and kept by a person |
| `PUT /v1/chatbots/:id/crisis-check/messages/:caseId` | J25 | by hand: the crisis test messages: safety tests are written and kept by a person |
| `PUT /v1/chatbots/:id/documents` | J06 | `add_source` |
| `DELETE /v1/chatbots/:id/documents/:documentId` | J08 | `remove_source` |
| `PATCH /v1/chatbots/:id/documents/:documentId` | J06 | `add_source` |
| `POST /v1/chatbots/:id/documents/private` | J06 | `add_source` |
| `POST /v1/chatbots/:id/documents/upload-url` | J04 | by hand: a file comes from the person's own device; the Copilot works with it once it is uploaded |
| `POST /v1/chatbots/:id/duplicate` |  | by hand: going live, the safety terms, and archiving or copying a whole bot are a person's own steps (AF1 catalogue: by_hand) |
| `POST /v1/chatbots/:id/facts/:factId/correction` | J08 | `edit_passage` |
| `POST /v1/chatbots/:id/gaps/answer` | J11 | `settle_gap` |
| `POST /v1/chatbots/:id/gaps/decline` | J11 | `settle_gap` |
| `POST /v1/chatbots/:id/gaps/dismiss` | J11 | `settle_gap` |
| `POST /v1/chatbots/:id/history/:eventId/restore` | J47 | `restore_change` |
| `POST /v1/chatbots/:id/history/:eventId/undo` | J50 | `undo_change` |
| `PATCH /v1/chatbots/:id/home` | J27 | `set_field` |
| `PATCH /v1/chatbots/:id/home/lists/:list` | J40 | `set_access` |
| `PATCH /v1/chatbots/:id/home/lists/quickReplies` | J17 | `set_quick_replies` |
| `POST /v1/chatbots/:id/images` | J37 | by hand: a file comes from the person's own device; the Copilot works with it once it is uploaded |
| `DELETE /v1/chatbots/:id/images/:imageId` | J37 | `set_media` |
| `PATCH /v1/chatbots/:id/images/:imageId` | J37 | `set_media` |
| `POST /v1/chatbots/:id/images/:imageId/restore` | J37 | `set_media` |
| `POST /v1/chatbots/:id/instructions/check` | J24 | `check_rules` |
| `POST /v1/chatbots/:id/invites` | J48 | by hand: who works on a bot, and invites that email a real person: the owner's own step |
| `DELETE /v1/chatbots/:id/invites/:inviteId` | J48 | by hand: who works on a bot, and invites that email a real person: the owner's own step |
| `POST /v1/chatbots/:id/knowledge/:documentId/approve` | J06 | by hand: a clinical lead's own sign-off |
| `POST /v1/chatbots/:id/knowledge/:documentId/exclude` | J08 | `remove_source` |
| `POST /v1/chatbots/:id/knowledge/add-from-pool` | J06 | `add_source` |
| `POST /v1/chatbots/:id/knowledge/copy-from/:otherId` | J06 | `add_source` |
| `POST /v1/chatbots/:id/knowledge/sources/:documentId/read-again` | J09 | `reread_source` |
| `POST /v1/chatbots/:id/leave` | J48 | by hand: who works on a bot, and invites that email a real person: the owner's own step |
| `POST /v1/chatbots/:id/lists` | J12 | `create_list` |
| `DELETE /v1/chatbots/:id/lists/:key` | J12 | `set_list` |
| `PATCH /v1/chatbots/:id/lists/:key` | J12 | `set_list` |
| `PUT /v1/chatbots/:id/lists/:key/abilities` | J15 | `set_list_abilities` |
| `POST /v1/chatbots/:id/lists/:key/fields` | J13 | `set_list_field` |
| `DELETE /v1/chatbots/:id/lists/:key/fields/:field` | J13 | `set_list_field` |
| `PATCH /v1/chatbots/:id/lists/:key/fields/:field` | J13 | `set_list_field` |
| `POST /v1/chatbots/:id/lists/:key/import` | J16 | by hand: a file comes from the person's own device; the Copilot works with it once it is uploaded |
| `POST /v1/chatbots/:id/lists/:key/records` | J16 | `edit_list_rows` |
| `DELETE /v1/chatbots/:id/lists/:key/records/:recordId` | J16 | `edit_list_rows` |
| `PATCH /v1/chatbots/:id/lists/:key/records/:recordId` | J16 | `edit_list_rows` |
| `POST /v1/chatbots/:id/lists/:key/records/:recordId/restore` | J16 | `edit_list_rows` |
| `POST /v1/chatbots/:id/lists/:key/records/query` | J16 | `edit_list_rows` |
| `POST /v1/chatbots/:id/lists/:key/records/repeat` | J16 | `edit_list_rows` |
| `POST /v1/chatbots/:id/lists/:key/rules` | J14 | `set_list_rule` |
| `DELETE /v1/chatbots/:id/lists/:key/rules/:ruleId` | J14 | `set_list_rule` |
| `POST /v1/chatbots/:id/lists/:listId/restore` | J47 | `restore_change` |
| `POST /v1/chatbots/:id/lists/contacts` | J16 | by hand: Adding a new person is part of filling in an entry on its form. |
| `POST /v1/chatbots/:id/lists/ready-made/:name` | J12 | `create_list` |
| `POST /v1/chatbots/:id/media` | J06 | by hand: a file comes from the person's own device; the Copilot works with it once it is uploaded |
| `DELETE /v1/chatbots/:id/media/:mediaId` | J06 | `set_media` |
| `PATCH /v1/chatbots/:id/media/:mediaId` | J06 | `set_media` |
| `POST /v1/chatbots/:id/media/:mediaId/restore` | J06 | `set_media` |
| `POST /v1/chatbots/:id/media/:mediaId/try` | J06 | `run_test` |
| `POST /v1/chatbots/:id/media/from-document` | J06 | `set_media` |
| `PUT /v1/chatbots/:id/members` | J48 | by hand: who works on a bot, and invites that email a real person: the owner's own step |
| `DELETE /v1/chatbots/:id/members/:userId` | J48 | by hand: who works on a bot, and invites that email a real person: the owner's own step |
| `POST /v1/chatbots/:id/mistakes/:key/leave` | J11 | `settle_gap` |
| `PUT /v1/chatbots/:id/page` | J37 | `set_chat_page` |
| `POST /v1/chatbots/:id/page/access` | J40 | `set_access` |
| `DELETE /v1/chatbots/:id/page/access/:entryId` | J40 | `set_access` |
| `PATCH /v1/chatbots/:id/page/brand` | J37 | `set_chat_page` |
| `POST /v1/chatbots/:id/page/domains` | J38 | by hand: an own domain needs DNS records the person sets at their registrar |
| `DELETE /v1/chatbots/:id/page/domains/:domainId` | J38 | by hand: an own domain needs DNS records the person sets at their registrar |
| `POST /v1/chatbots/:id/page/domains/:domainId/check` | J38 | by hand: an own domain needs DNS records the person sets at their registrar |
| `POST /v1/chatbots/:id/page/logo-url` | J37 | by hand: a file comes from the person's own device; the Copilot works with it once it is uploaded |
| `POST /v1/chatbots/:id/put-back` | J47 | `restore_change` |
| `POST /v1/chatbots/:id/restore` |  | by hand: going live, the safety terms, and archiving or copying a whole bot are a person's own steps (AF1 catalogue: by_hand) |
| `PATCH /v1/chatbots/:id/rules` | J24 | `set_field` |
| `PUT /v1/chatbots/:id/rules` | J20 | `set_rule` |
| `DELETE /v1/chatbots/:id/rules/:key` | J20 | `remove_rule` |
| `PATCH /v1/chatbots/:id/rules/:key` | J20 | `set_rule` |
| `POST /v1/chatbots/:id/rules/check` | J20 | `check_rules` |
| `PUT /v1/chatbots/:id/safety-pack` | J22 | `set_safety_pack` |
| `PATCH /v1/chatbots/:id/safety-rules` | J24 | `set_safety_rule` |
| `POST /v1/chatbots/:id/safety-rules/try` | J24 | `run_safety_check` |
| `POST /v1/chatbots/:id/safety-terms` | J36 | by hand: going live, the safety terms, and archiving or copying a whole bot are a person's own steps (AF1 catalogue: by_hand) |
| `PUT /v1/chatbots/:id/safety-translations` | J23 | by hand: crisis texts, helpline numbers and the care procedure: the Copilot never edits them |
| `POST /v1/chatbots/:id/scorecard/feedback/:feedbackId/correct` | J11 | `settle_gap` |
| `POST /v1/chatbots/:id/scorecard/feedback/:feedbackId/fine` | J11 | `settle_gap` |
| `POST /v1/chatbots/:id/scorecard/unanswered/:questionId/answer` | J11 | `settle_gap` |
| `POST /v1/chatbots/:id/scorecard/unanswered/:questionId/dismiss` | J11 | `settle_gap` |
| `POST /v1/chatbots/:id/session/check` | J18 | `check_session` |
| `POST /v1/chatbots/:id/session/consent` | J18 | by hand: a clinical lead's own sign-off |
| `POST /v1/chatbots/:id/session/sign-off` | J18 | by hand: a clinical lead's own sign-off |
| `PUT /v1/chatbots/:id/settings` | J26 | `set_field` |
| `POST /v1/chatbots/:id/sources/:eventId/restore` | J47 | `restore_change` |
| `POST /v1/chatbots/:id/sources/forget-failed` | J03 | `remove_source` |
| `POST /v1/chatbots/:id/sources/preview` | J03 | `add_source` |
| `POST /v1/chatbots/:id/sources/remove` | J08 | `remove_source` |
| `POST /v1/chatbots/:id/staff-access` | J48 | by hand: letting Ally staff or the Copilot into a bot's conversations is the owner's own choice |
| `DELETE /v1/chatbots/:id/staff-access/:grantId` | J48 | by hand: letting Ally staff or the Copilot into a bot's conversations is the owner's own choice |
| `PATCH /v1/chatbots/:id/status` | J36 | by hand: going live, the safety terms, and archiving or copying a whole bot are a person's own steps (AF1 catalogue: by_hand) |
| `POST /v1/chatbots/:id/template-upgrade` | J01 | `use_template` |
| `POST /v1/chatbots/:id/templates/:templateId` | J01 | `use_template` |
| `POST /v1/chatbots/:id/test` | J32 | `run_test` |
| `POST /v1/chatbots/:id/test/stream` | J32 | `run_test` |
| `POST /v1/chatbots/:id/transfer` | J48 | by hand: who works on a bot, and invites that email a real person: the owner's own step |
| `POST /v1/chatbots/:id/whatsapp/campaigns` | J43 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `DELETE /v1/chatbots/:id/whatsapp/campaigns/:campaignId` | J43 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `PATCH /v1/chatbots/:id/whatsapp/campaigns/:campaignId` | J43 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `POST /v1/chatbots/:id/whatsapp/campaigns/:campaignId/cancel` | J43 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `POST /v1/chatbots/:id/whatsapp/campaigns/:campaignId/pause` | J43 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `POST /v1/chatbots/:id/whatsapp/campaigns/:campaignId/preview` | J43 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `POST /v1/chatbots/:id/whatsapp/campaigns/:campaignId/resend` | J43 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `POST /v1/chatbots/:id/whatsapp/campaigns/:campaignId/resume` | J43 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `POST /v1/chatbots/:id/whatsapp/campaigns/:campaignId/send` | J43 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `POST /v1/chatbots/:id/whatsapp/campaigns/:campaignId/test` | J43 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `POST /v1/chatbots/:id/whatsapp/campaigns/describe` | J43 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `PATCH /v1/chatbots/:id/whatsapp/contacts/:contactId` | J43 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `POST /v1/chatbots/:id/whatsapp/contacts/:contactId/consents` | J43 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `POST /v1/chatbots/:id/whatsapp/contacts/import` | J43 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `POST /v1/chatbots/:id/whatsapp/contacts/import/preview` | J43 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `POST /v1/chatbots/:id/whatsapp/message-templates` | J43 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `PATCH /v1/chatbots/:id/whatsapp/message-templates/:templateId` | J43 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `POST /v1/chatbots/:id/whatsapp/message-templates/:templateId/submit` | J43 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `PUT /v1/chatbots/:id/whatsapp/message-templates/:templateId/variables` | J43 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `POST /v1/chatbots/:id/whatsapp/message-templates/sync` | J43 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `PUT /v1/chatbots/:id/whatsapp/outbound/settings` | J43 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `DELETE /v1/chatbots/:id/whatsapp/setup` | J39 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `POST /v1/chatbots/:id/whatsapp/setup` | J39 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `POST /v1/chatbots/:id/whatsapp/setup/ask-ally` | J39 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `POST /v1/chatbots/:id/whatsapp/setup/gupshup-own/check` | J39 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `POST /v1/chatbots/:id/whatsapp/setup/gupshup-own/connect` | J39 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `POST /v1/chatbots/:id/whatsapp/setup/gupshup-own/webhooks/remove` | J39 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `POST /v1/chatbots/:id/whatsapp/setup/gupshup/connect-link` | J39 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `POST /v1/chatbots/:id/whatsapp/setup/own-app` | J39 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `PATCH /v1/chatbots/:id/whatsapp/setup/progress` | J39 | by hand: WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval |
| `POST /v1/chatbots/:id/working-copy/apply` | J46 | by hand: going live, the safety terms, and archiving or copying a whole bot are a person's own steps (AF1 catalogue: by_hand) |
| `POST /v1/inbox/chatbots/:chatbotId/contacts/:contactId/forget` | J42 | by hand: talks to or about real people in the Inbox; the Copilot never sends messages |
| `POST /v1/inbox/chatbots/:chatbotId/conversations/:id/attachments` | J41 | by hand: talks to or about real people in the Inbox; the Copilot never sends messages |
| `POST /v1/inbox/chatbots/:chatbotId/conversations/:id/hand-back` | J41 | by hand: talks to or about real people in the Inbox; the Copilot never sends messages |
| `POST /v1/inbox/chatbots/:chatbotId/conversations/:id/messages` | J41 | by hand: talks to or about real people in the Inbox; the Copilot never sends messages |
| `POST /v1/inbox/chatbots/:chatbotId/conversations/:id/messages/:messageId/safety-report` | J41 | by hand: talks to or about real people in the Inbox; the Copilot never sends messages |
| `POST /v1/inbox/chatbots/:chatbotId/conversations/:id/take-over` | J41 | by hand: talks to or about real people in the Inbox; the Copilot never sends messages |
| `PATCH /v1/inbox/chatbots/:chatbotId/memory/:entryId` | J42 | by hand: talks to or about real people in the Inbox; the Copilot never sends messages |
| `POST /v1/inbox/chatbots/:chatbotId/memory/:entryId/forget` | J42 | by hand: talks to or about real people in the Inbox; the Copilot never sends messages |
| `PUT /v1/me/credits/chatbots/:chatbotId/ai-settings` | J31 | `set_field` |
| `PUT /v1/me/credits/chatbots/:chatbotId/budget` | J45 | by hand: money (budget, top-up, who pays): the creator's own step on the Credits screen |
| `POST /v1/me/credits/chatbots/:chatbotId/budget/top-up` | J45 | by hand: money (budget, top-up, who pays): the creator's own step on the Credits screen |
| `PUT /v1/me/credits/chatbots/:chatbotId/limits` | J45 | `set_field` |
| `PUT /v1/me/credits/chatbots/:chatbotId/sharing` | J45 | by hand: money (budget, top-up, who pays): the creator's own step on the Credits screen |

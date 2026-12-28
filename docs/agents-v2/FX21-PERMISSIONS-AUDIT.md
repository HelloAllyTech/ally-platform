# FX21 permissions audit (H2, TA-2)

**What a custom login could reach before the hotfix.** Branch `fix/agents-v2-fx21-hotfix`, read on 22 Dec 2026.

## What a custom login is

A custom login is a `PLATFORM_ADMIN` that `limitNewAdmin` pins to its own organisation with an `admin_tenants` row. Its default-on toggles are written OFF, so usually only **Chatbots** (`WHATSAPP_BOT`) is on.

`PLATFORM_ADMIN` holds all five sensitive permissions. Migration 1895 cloned SUPER_DUPER_ADMIN's grants, and 1828 had cloned SUPER_ADMIN's:

- `system:access`
- `impersonate:user`
- `edit:user:role`
- `edit:super-duper-admins` (and `view:super-duper-admins`)
- `edit:global-settings`

Two toggle rules limit a restricted admin:

- `WHATSAPP_BOT` is `orgScopedRoutesOnly`. For a restricted admin it opens only routes marked `@CallerScopedRoute`, `@OrgScopedRoute` or `@OwnOrgRoute`.
- A `platformOnly` key is never granted to a restricted admin, even when ticked.

**The cause.** Several checks read `system:access`, or one of the other four permissions, as "this is Ally staff". They never asked whether the holder is confined to an `admin_tenants` allowlist. `TenantScopeService.resolveScope` and `OwnTenantScopeGuard` already ask that question.

**The fix.** There is now one rule, `PermissionsService.isAllyStaff`: the user holds `system:access` and has no `admin_tenants` restriction. Its pure core is `authorization/util/ally-staff.ts`. It is used by:

- `ChatbotStaffAccessService.isStaff`, the staff read path behind TA-2
- `StaffOnlyGuard`
- `PlatformAdminOnlyGuard`

The six routes and one controller that checked a permission alone are now behind `@PlatformAdminOnly()`.

## Reachable before the fix: all closed by the hotfix

| Where | Route | Gate before | Custom login could… | Severity | Closed by |
|---|---|---|---|---|---|
| `chatbot-staff-access.service.ts` `isStaff` (via `ChatbotAccessService.assertCanOnRoute`) | every staff-viewable bot route: bot, settings, how-it-works, safety-rules, crisis-numbers, book/chapters, book/sources, documents, documents/:id, members, home/overview, scorecard, checklist, go-live; conversations under a grant | `system:access` | read any organisation's bot: prompt, document text, member emails (TA-2) | Critical | `isStaff` → `isAllyStaff` |
| `user.controller.ts` | POST `/v1/users/assign-role`, DELETE `/v1/users/role` | `edit:user:role`, no toggle or scope; `GroupService.assignRole` has no tenant check and no platform-role refusal | make any user in any organisation a PLATFORM_ADMIN or SUPER_ADMIN, or strip roles | Critical | `@PlatformAdminOnly()` |
| `super-duper-admin.controller.ts` | all `/v1/super-duper-admins` routes | `view:` or `edit:super-duper-admins` | promote any user to SUPER_ADMIN (unrestricted); demote real ones; list staff and users across orgs | Critical | class-level `@PlatformAdminOnly()` |
| `app-version.controller.ts` | POST / PUT `/v1/app-version/app-version` | `edit:global-settings` | set the minimum mobile version for everyone (forced-update lockout) | Critical | `@PlatformAdminOnly()` |
| `learn.controller.ts` | POST `learn/scenarios/stage-director/bulk-switch` | `edit:super-duper-admins`; empty ids means every scenario | rewrite every organisation's simulations | Critical | `@PlatformAdminOnly()` |
| `staff-assistants.controller.ts` | quick-replies push, safety-translations PUT and review, retention report, memory-cutover | `StaffOnly` | push wording to every bot; mark crisis translations reviewed | Critical | `StaffOnlyGuard` → `isAllyStaff` |
| `chatbot-staff-access.controller.ts` | `/v1/staff/chatbots` search, run-mode, conversation-access | `StaffOnly` | search every organisation's bots; force run-mode | Critical | same |
| `go-live.controller.ts` | POST `staff/assistants/unpublish-backfill` | `StaffOnly` | pause live bots in every organisation | Critical | same |
| `template-admin.controller.ts` | `/v1/staff/assistant-templates` (incl. safety-fix) | `StaffOnly` + `system:access` | change global templates | Critical | same |
| `shelf-admin.controller.ts` | `/v1/staff/shelf` (all but sign-off) | `StaffOnly` + `system:access` | change global safety parts | Critical | same |
| `red-team.controller.ts` | red-team on any chatbot | `StaffOnly` | run red-team on other organisations' bots (spends) | High | same |
| `onboarding-metrics.controller.ts` | GET `/v1/staff/onboarding-metrics` | `StaffOnly` + `system:access` | cross-organisation aggregates | High | same |
| `connector.controller.ts` | GET `/v1/connectors/types` | `PlatformAdminOnly` | list connector types | Low | `PlatformAdminOnlyGuard` → `isAllyStaff` |
| `whatsapp-phone-mapping.controller.ts` | phone mappings | `PlatformAdminOnly` + own-org scope | own organisation only (meant for staff) | Low | same |
| `queue.controller.ts` | GET `/v1/queue/stats` | `system:access` | queue depths | Low | `@PlatformAdminOnly()` |

## Not reachable before the fix, because a toggle stays off for a custom login

These open if Ally ticks the toggle for a custom login. They are for the builder-group decision (Stop 3).

| Where | Gate | Toggle | If ticked |
|---|---|---|---|
| `auth.controller.ts` POST `/v1/auth/impersonate` | `impersonate:user` | USERS | `auth.service` also refuses restricted admins |
| `authorization.controller.ts` POST `change-roles` | `edit:user:role` | USERS | cross-organisation role edits (platform groups refused) |
| `settings.controller.ts` terms, privacy, turn-endpointing | `system:access` | SETTINGS | global settings |
| `settings.controller.ts` character-library, progress-dashboard, text-chat-roleplay; `helpline-admin.controller.ts` | `edit:global-settings` | USERS | tenant-scoped in the service |
| `debrief-notifier.service.ts` `team()`, `debrief-console-roles.util.ts` | `system:access` | ANALYTICS | debrief alerts and console across organisations |
| `@RequireFeatureToggle` with the default `system:access` | `system:access` | ANALYTICS (118 routes), HANDBOOK, ROLEPLAY_LAB, SETTINGS, OPERATIONAL_ADMIN_ACTIONS, CREATE_ROLEPLAYS (written OFF); `platformOnly` keys never open | per controller |

## Reachable, but only in their own organisation (no change)

- The `WHATSAPP_BOT` routes (56). Every controller is caller-scoped with team checks. `assertPlatformAdmin` reads the tenant scope.
- The code checks in `settings.service.ts`, `custom-fields.service.ts`, `user.service.ts`, `simulation-credits.service.ts`, `chat-summary.service.ts` and `character-library-access.service.ts`. Each asks the allowlist or calls `assertTenantInScope`.
- `hub-agent-sources.ts` already excludes restricted admins.
- ally-mcp keys: their reach is the account's own.

## Guard tests

- `chatbot/access/test/staff-access-matrix.spec.ts`: an other-organisation custom login gets 404 and nothing is logged on every staff-viewable route (77 routes, conversations even with a live grant). Staff still read, with one view row each.
- `auth/guards/test/staff-only.guard.spec.ts`: a pinned admin gets 404.
- `auth/guards/test/custom-login-reach.fx21.spec.ts`: `PlatformAdminOnlyGuard` refuses a pinned admin, and each route above carries it.

## Side effect for organisation-restricted admins (former MULTI_TENANT_ADMIN)

They lose the Ally-wide routes in the first table too: staff views, `StaffOnly`, `PlatformAdminOnly` and the guarded routes. That is intended, because those routes are platform-wide. Their own-organisation admin work is unchanged: it goes through `TenantScopeService`.

## Found on the way

`CustomLoginService.list()` and `remove()` look for `ASSISTANT_OWNER`, while `create()` and `assign()` grant `PLATFORM_ADMIN`. So `remove()` never takes the admin role away, and new custom logins aren't listed. This belongs to the builder-group decision (Stop 3).

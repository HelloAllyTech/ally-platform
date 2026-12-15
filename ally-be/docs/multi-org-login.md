# One email, accounts in several organisations

One person may hold an Ally account in more than one organisation, with the same email: say a
counsellor who trains with two partners. Each account is separate (its own roles, courses,
progress and data, all scoped to its organisation as everywhere else); the email is what they
share.

## The rule

`users.email`, `username` and `phone` are unique **within an organisation** (`tenant_id`), not
across Ally (migration `UsersUniquePerOrganisation1995750000000`). Adding a person whose email
already has an account in another organisation creates a second account; the same email twice in
one organisation is still refused (`addUser`, the bulk add, the platform-admin add).

## Signing in

Every sign-in that proves the email (code, emailed link, Google, Apple) ends in
`AuthService.validateUserAndIssueTokens`. (The old username-and-password login signs in to the
account whose password matches, most recently active first.)

1. Find every active or suspended account with the email, most recently active first.
2. Keep those holding one of the app's `allowedRoles`; a suspended account is never offered.
3. One left: signed in, as before. The request may name `tenantId` to choose up front.
4. Several, and the request says `supportsOrgSelection: true`: the answer is
   `{ requiresOrgSelection: true, selectionToken, organisations: [{ tenantId, name, code }] }`. The
   client shows the organisations and sends the choice to `POST /api/v2/auth/select-organisation`
   with `{ selectionToken, tenantId }`. The ticket is single use, valid 5 minutes, kept in Redis as a
   hash (`auth:org-selection:<sha256>`); the account's role and status are checked again.
5. Several, and the client did not say it can pick (an app build from before this): signed in to
   the account used most recently, so nothing breaks for it.

The list appears only after the email is proven, never on the email step: listing organisations
for a typed address would tell a stranger where that person has an account. A code is sent to an
email when any of its accounts may sign in to the app; the email is branded only when it can lead
to one organisation.

The helpline shows the picker (`components/org-picker/OrgPickerHost`, reached through
`resolveSignIn` in `utils/orgSelection`) on every sign-in screen. The Flutter app shows it for
email code, Google and Apple sign-in (`features/auth/presentation/org_picker_sheet.dart`; the
repository throws `OrgSelectionRequired`); Cancel there returns to the email step, because the code
is used up. Builds from before that, and the admin dashboard, get step 5.

## Partner sign-in

A partner portal's sign-in ([partner-sso.md](partner-sso.md)) is always for that partner's
organisation: it matches or creates the account there and never asks. An account with the same
email in another organisation is left alone.

## Other places that look people up by email

- Impersonation (`POST /v1/auth/impersonate`) takes an optional `tenantId` and refuses with `409`
  when the email has accounts in several organisations and none is named.
- Chatbot invites are claimed by the signed-in account when there is one.
- Staff tools that grant something by email (Debrief learner features, billing grants) refuse when
  the email is ambiguous; the assistant team picker prefers the caller's organisation.

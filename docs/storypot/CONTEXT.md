# Ally Storypot: context

"Your ingredients in, your story out." Organisations put in their ingredients and get short
animated videos to download or share. This file records decisions, progress and assumptions.
Read it before any Storypot work.

Branch: `feat/storypot` (local only until told otherwise). No tests are written yet by request;
the list of tests needed before a PR is at the end.

## Where the code lives

| Path | What it is | State |
| --- | --- | --- |
| `ally-web/libs/storypot-player/` | Draws a storyboard at any given time. Used by the preview and the final video | Stage 1 built |
| `ally-storypot-worker/` | Headless Chrome and ffmpeg; makes the MP4 | Built: command line, job queue, Docker image and release workflow (see Hosting the worker) |
| `ally-be/src/storypot/` | API, data, permissions, credits, queue, sharing | Not started |
| `ally-ai/app/core/storypot/` | Script and storyboard agent | Not started |
| `ally-web/apps/ally-admin-dashboard/src/pages/Storypot/`, `components/storypot/` | Organisation screens | Not started |
| `ally-web/apps/ally-admin-dashboard/src/pages/StorypotAdmin/` | Staff page | Not started |

Storypot must not import, copy or depend on Good Bots (chatbot, bot-draft, assistant-copilot,
copilot-core, whatsapp, billing, knowledge-base, course-copilot, copilot_graph, builder,
agent_runtime, checkup, assistant-workspace, assistant-only, Onboarding, AssistantHome,
AssistantInvite, AssistantsAdmin, WhatsAppBot, or their tables, prompts, toggles and permissions).

## Progress

- **Stage 1 (player, both styles, worker, sample MP4s): built and approved.**
- **Stage 2 (tables, organisation access, roles, invitations, `/storypot` area with its own
  sign-in and header, `/storypot-admin`, ingredients, website reading): built and seen running
  locally** (API calls and screens, light and dark, laptop and phone width).
- **Stage 3 (own script to storyboard, suggestions, form editor): built and seen running
  locally in sample mode.** The Claude path is written and checked as far as it can be with
  no key (it imports, its prompt renders, it refuses a non-Claude model and a missing key);
  **a real Claude answer has not been seen.**
- **Stage 4 (voice, preview, final video): built and seen running locally in sample mode.**
  The playing preview, the render queue, the worker taking a job, a crashed worker's job
  being handed out again, a job failing twice and the credits coming back, and the download
  were all seen. **The real Sarvam voice ran on 2026-12-31** (key in the local `.env`,
  `STORYPOT_VOICE_MODE=live`): seven English clips came back, the scene lengths followed
  them, and the final MP4 carries the voice over the music with each line starting inside
  its own scene (measured from the sound, not listened to by a person). A Hindi invitation was also
  voiced and made the same day. **Nobody has yet listened to either for pronunciation.**
- **Quality pass after watching those videos (2026-12-31):** a caption keeps a short phrase
  whole and cuts a long one where a new phrase begins, never on a joining word (English and
  Hindi); a short line about a day gets the calendar scene, with the day shown in Hindi in a
  Hindi video; a closing line gets a button only when it asks for something; sample mode
  uses only ingredient sentences in the video's own language; the blocks style keeps the
  calendar's headline above the caption band. Seen in fresh English and Hindi videos.
- **Also seen on 2026-12-31:** the browser preview playing the real voice clips; the staff
  Failed jobs page in the browser (laptop light, phone dark) listing a failed video and a
  failed test post, by organisation name and platform name.
- **Stage 5 (claims, checks, credits, approval, versions, download): built and seen running
  locally in sample mode**, through the API and in the browser. Claude's fact and safety
  check is written and its prompt renders; **it has not been seen answering** (no Claude key
  here), so every check seen so far came from sample mode's rules in code.
- **Stage 6 (connected accounts and sharing): built and seen running locally in test mode**,
  through the API and in the browser, with pretend accounts. Seen: only an Owner connects or
  removes; the one-time sign-in state refused for another organisation, the wrong platform
  and a second use; captions suggested; only an Owner or Approver confirms; each account its
  own post; one failing while the others post; Retry; scheduling; cancelling; removing an
  account or editing the video cancelling what had not gone out; the never-twice guard; the
  staff list. **The three real adapters (Instagram, Facebook Pages, LinkedIn) are written
  from the official documentation and have never been run against a platform**: there is no
  approved Ally app, no app id on this machine, and real posting is off. The token
  encryption path (encrypt, decrypt, refresh, delete on disconnect) is written but was not
  exercised, because no real account could be connected. The "unknown outcome" path is
  written but could not be produced in test mode.
- **Stage 7 (start from an idea or a template): built and seen running locally in sample
  mode**, through the API and in the browser. Seen: the three templates (invitation, thank
  you, explainer) ask only for what the brief and ingredients leave out, in English and
  Hindi; an idea in one sentence becomes a draft; every fact the writer used is saved as a
  claim linked to its ingredient; anything the person typed that no ingredient backs waits
  for confirmation and locks approval. **Claude writing a script has not been seen** (no key
  here): sample mode builds the script from the organisation's own ingredient sentences.
- **Stage 8 (changes by chat, with undo): built and seen running locally in sample mode**,
  through the API and in the browser at laptop, narrow and phone widths. Seen: the chat only
  proposes; each change is shown before and after; "Yes, change it" saves through the same
  call as the form's Save and makes a new version marked `chat`; Undo; "No, leave it"; a
  proposal made from an older version is refused; a request that names no change, and one
  written as an instruction to the agent, change nothing. On a laptop the storyboard, chat
  and preview sit side by side. **Claude answering a chat request has not been seen**:
  sample mode understands a short list of plain requests.

## Stage 1 decisions

1. **A storyboard is plain data.** `validateStoryboard` refuses anything that is not exactly the
   known shape, including unknown fields. Image addresses must be https or a PNG, JPEG or WebP
   data address; SVG is refused. All storyboard text is escaped before it is drawn.
2. **The player is one pure function**: `renderFrame(storyboard, seconds)` returns the whole
   picture as SVG text. Same input, same picture. The browser preview will call it on a timer and
   the worker calls it once per frame, which is why they always match. No React, no network.
3. **A style is a whole way of drawing**, not a colour set. `paper` and `blocks` each have their
   own characters, shapes, movement, caption and scene change. The organisation's three theme
   colours map onto roles inside each style.
4. **Eight scene types** in both styles: big number, one character, two characters, list, quote,
   image, calendar, call to action. Characters are drawn in code; they blink, breathe, look at
   things and react.
5. **Safe areas.** Captions stay above the bottom 20% of the frame (384 px) and faces below the
   top 250 px, because apps cover those areas with their own buttons when a vertical video plays
   full screen. This moves captions higher than in the design pictures, where they sit at the
   very bottom. The numbers are one constant (`SAFE` in `styles/pack.ts`).
6. **Layout checks are code** (`checkLayout`): a caption must fit on two lines, stay in the safe
   area, never overlap a face, and stay up long enough to read (1.2 s plus 0.3 s a word).
7. **Fonts**: Baloo 2 (paper) and Poppins (blocks). Both SIL Open Font License 1.1, both cover
   Latin and Devanagari, saved in `libs/storypot-player/src/fonts/files` with their licences.
8. **Music is made in code** from sine waves (`ally-storypot-worker/src/audio.ts`), one tune per
   style. Nothing is sampled, so there are no rights to clear.
9. **Sample mode voice**: with no voice file the voice track is silent and the output says so.
   The worker already accepts a voice file and lowers the music under it.
10. **The worker's page talks to nothing.** Fonts are embedded; every network request is refused.
    This will need one allowance in stage 4 for an organisation's images, fetched by the worker
    and handed to the page as data, never fetched by the page.
11. **Speed**: a 20 second video takes about 25 seconds on a laptop (four Chrome pages draw at
    once; frames are written in order).

## Stage 2 decisions

1. **One platform role, `STORYPOT_MEMBER`**, added to `PLATFORM_MANAGED_ROLES` (ally-be and
   ally-web). It carries no permission: it only lets a team member sign in with Ally's existing
   emailed code. What someone may do in Storypot comes from `storypot_members.role`, checked by
   `StorypotAccessGuard` on every request. The organisation always comes from the token.
2. **Inviting creates the account.** Ally's sign-in never creates accounts, so an invitation
   makes one in the organisation's tenant with only the `STORYPOT_MEMBER` group (or adds the
   group to an existing account in that tenant). An email that belongs to an account in another
   organisation is refused with a plain message.
3. **A Storypot-only person is kept on `/storypot`.** `AdminShell` and `DefaultRedirect` check
   `useStorypotOnly()` before the Good Bots "assistant only" case (which is true for anyone with
   an empty sidebar). A signed-out visitor on `/storypot` stays on Storypot's own sign-in screen.
4. **Staff gate without Good Bots code.** The staff routes use `PlatformAdminOnly()` and
   `RequireFeatureToggle(FeatureToggleKey.STORYPOT)`. `StaffOnly()` was not used: it imports
   `chatbot`.
5. **Design-system colours**, not the colours in the design pictures (decided by the user).
   Layout follows the pictures; on a laptop the pages use the full width.
6. **Sample storage.** With no `STORYPOT_S3_BUCKET` set, files are kept on this computer under
   `ally-storypot-worker/out/files` (gitignored) and the screens say "Sample mode".
7. **Uploads.** The real type is read from the file's first bytes (PNG, JPEG, WebP, PDF, Word,
   plain text). SVG, HTML and XML are refused. Pictures are redrawn as PNG, which removes hidden
   details such as location. Limits: pictures 8 MB, documents 15 MB.
8. **Private details.** Text (typed, uploaded or read from a website) is held when it seems to
   contain ID numbers, card numbers, a date of birth, case-note words, or several phone numbers
   or emails. An Owner can release it. Pictures are not read for text (no OCR): a known limit.
9. **Website reading.** Public http and https only, standard ports, robots.txt respected, 12
   pages, 1 MB a page, 5 redirects, 10 seconds. The address is resolved once, checked, and the
   connection is pinned to that address, on every redirect hop.
10. **`storypot_settings` has no organisation id.** It holds platform-wide settings only
    (prices, switches, safety rules, styles, templates, model names). Every other table has one.
11. **Staff see status only.** Opening an organisation's scripts or videos needs a reason of 10
    letters or more, is recorded in `storypot_staff_access_log` (kept even if the organisation
    is deleted), and lasts 30 minutes.
12. **Local running.** ally-be refuses to start if it would write into the main stack's Redis.
    That check was respected: Storypot work ran against its own Redis container and prefix.

## Stage 3 decisions

1. **Sample mode is a setting, never a fallback.** `STORYPOT_AI_MODE=live` makes Storypot ask
   Claude; anything else is sample mode, where plain rules in code (`sample-planner.ts`) make
   the scenes and every screen says "Sample mode". In live mode a failed call is retried once,
   then the person gets a plain message and keeps their script. Nothing switches models.
2. **The agent runs in ally-ai** (`app/core/storypot/`), reached from ally-be through
   `AiService.storypotAgent` → `/api/v1/storypot/plan-scenes`. It calls the shared dispatcher
   with `provider="anthropic"`, `never_fallback=True` and the model name ally-be sends from
   Storypot's settings ("Writing and checking"). A model name that is not `claude-…` is refused.
3. **An organisation's own script is kept word for word by code, not by trust.** Code cuts the
   script into sentences; the agent only says which sentences each scene speaks and how the
   scene looks; code rebuilds the storyboard and refuses the whole answer unless every sentence
   is used once, in order. After that it compares the scenes' words with the script again.
4. **Words on screen come from the script.** For an own-script video, a caption, number, list
   item, quote or headline the agent proposes is dropped unless every word is in the script
   (digits for a spelled-out number are fine). Code then picks the first words of the sentence.
5. **The agent returns a plan, never a storyboard.** `buildStoryboard` decides every field from
   a closed set, then `validateStoryboard` checks the result. Unknown fields are refused.
6. **One save path.** `StorypotVideosService.addVersion` is the only way a storyboard is saved:
   the form, an accepted suggestion, undo and roll-back all use it, and the chat will too.
   It checks the base version (409 if someone else saved first), validates, checks that every
   picture is one of the organisation's own ready images, and writes a new numbered version.
7. **Versions are never updated.** Undo and roll-back add a version. `same_as_version` records
   the earliest version with the same content, which is how undo knows where to go next.
8. **A draft may be any length; a final video may not.** `validateStoryboard(…, {draft: true})`
   skips only the 15 to 40 second check, and the page shows the length as a problem.
9. **Scene length is set by code**: the time the words take to say (an estimate until the voice
   exists in stage 4) or the time the caption takes to read, whichever is longer.
10. **Pictures in a storyboard are named by ingredient id** (`ingredient:<uuid>`) and swapped
    for the picture itself just before drawing. The API accepts no other picture address.
11. **The storyboard rules have one home**, `ally-web/libs/storypot-player/src` (`types.ts`,
    `validate.ts`). ally-be is built on its own, so it keeps a copy in
    `src/storypot/storyboard/`, written by `ally-storypot-worker/scripts/sync-storyboard-rules.mjs`
    (`--check` fails when the copy is out of date). Never edit the copy by hand.
12. **AI cost on credits is an estimate.** ally-ai's dispatcher reports real tokens to Ally's
    usage log on its own but does not return them, so Storypot charges credits from the size
    of the prompt and the answer at placeholder prices (`STORYPOT_AI_CENTS_PER_1000_CHARS`).
    Sample mode charges nothing. To confirm with Ally: charge from the real usage rows instead?
13. **A script with private details is refused** before anything is made (videos are public).
14. **The player pins its own fonts in `style`**, because a page's stylesheet outranks SVG
    attributes; without it the app drew text in its own font and the words ran together.

## Stage 4 decisions

1. **The voice sits behind one interface** (`src/storypot/voice/storypot-voice.ts`): Sarvam for
   real speech, silence for sample mode. Storypot has its own small Sarvam class and does not
   use the platform's voice-preview provider, because that one returns MP3 and a scene's
   length has to follow the voice exactly (a WAV's length is read from its header). It imports
   only the `sarvamai` package. `STORYPOT_VOICE_MODE=live` turns it on; it needs
   `SARVAM_API_KEY`. A failed voice is retried once, then the person is told. Never a silent
   stand-in in live mode.
2. **Stock voices only.** `STORYPOT_VOICES` lists catalogue voices. There is no upload or
   cloning path (rule 15).
3. **A clip is stored per organisation by a hash** of mode, voice, language and words. The
   same words are never spoken twice; changing one scene's words speaks only that scene.
4. **Scene length follows the voice**: 0.3 s lead, the clip, 0.5 s tail, or the caption's
   reading time if that is longer. Adding the voice writes a new version (`source: voice`)
   that undo steps over, because the words and pictures did not change.
5. **The worker has no database or storage credentials.** It talks to ally-be only, on
   `/v1/storypot-worker/*`, with a shared secret (`STORYPOT_WORKER_KEY`, compared in constant
   time, never logged, no default: unset means the routes refuse everyone). ally-be does the
   `FOR UPDATE SKIP LOCKED` claim. The worker can fetch only the pictures and voice clips its
   own job names. Reason: the worker runs a browser over an organisation's content; it should
   hold as little as possible.
6. **Queue rules**: heartbeat every 10 s; silent for 90 s means the worker died and the job is
   handed out again; two attempts; then failed, with the technical reason kept for staff and
   plain words for the team. One active job per video (a partial unique index), so credits are
   never held twice.
7. **Credits**: held when the video is asked for, used when it is made, returned when it
   fails. Shown on the page before anyone asks.
8. **Who can ask for the final video**: Owner and Approver (the `approve` ability), since the
   design's button is "Approve and make video". Stage 5 joins it to approval.
9. **Pictures reach the worker as bytes inside the job's own fetch**, are swapped into the
   storyboard in memory after it has been validated, and are never written to disk there.
10. **A bug found by looking**: asking the browser to decode a picture, or to wait for a
    frame, never returns on a page that is not in front, and the worker draws on several
    pages at once. The player now loads pictures once, up front, and holds them.
11. **Storypot's own colours** (your instruction during stage 4): the organisation area uses
    warm paper and clay as in the designs; the staff page keeps Ally's admin look. The colours
    live in the design system (`storypotTheme` in `libs/design-system/src/palettes.ts`) and
    the Storypot shell re-points the design system's colour tokens while a `/storypot` screen
    is open. Screens are still built only from design-system components, so the style guard
    passes. Text on the clay button is dark ink, because white on clay is too faint.

## Stage 5 decisions

1. **Code decides what blocks approval; the AI only reports.** Five checks: script unchanged,
   facts, easy to read (caption time and 15 to 40 s), no private details, safe to share. The
   plain ones (timing, private details, Ally's blocked phrases, an organisation's quoted
   "never say" phrases) run on every read. Claims and the strict safety check come from Claude
   in live mode and from cautious rules in sample mode, once per version
   (`storypot_check_runs`).
2. **Reading the checks never calls Claude.** In live mode a person presses "Check this
   video", or approves (which runs it). So looking at a page costs nothing.
3. **A claim Claude reports must be words that are in the video**, or it is dropped: the model
   cannot add a claim. A fact number it cites that names no ingredient supports nothing.
4. **A claim is confirmed for its exact words.** Reword it and it must be confirmed again.
   Only an Owner or Approver confirms. Who and when is kept in two places: on the claim, and
   in `storypot_video_events`.
5. **A video about health, mental health or children is strict**: whatever the safety check
   notices blocks, even where the check itself was unsure. In live mode, if the check cannot
   run, the safety check counts as not passed.
6. **Approve does four things in order**: checks on what the person saw; makes the voice if it
   is missing; checks again on the version that will be made; marks that exact version
   approved and asks for the final video. If the video cannot be started (not enough credits,
   making paused) the approval stands and the person is told; "Make the video" starts it
   later.
7. **Only an approved current version is ever made.** Any edit, undo or roll-back sets the
   video back to draft, and the queue refuses a version that is not approved.
8. **"Script unchanged"** passes with "Every word is yours" when the spoken words equal the
   script given. When the team has edited them it still passes, and says so: those changes
   were made or accepted by people, each one a version.
9. **Layout (a caption fitting, not covering a face) is checked by the worker**, which has a
   real browser to measure with; a failure there fails the job and returns the credits.
   ally-be checks timing and length only. To consider: run the layout check in the browser
   before approval as well, so a person sees it sooner.
10. **Ask for changes** is a note on the video for the team, kept in the events record. No
    email is sent (idea for later).

## Stage 6 decisions

1. **One interface, four adapters** (`ally-be/src/storypot/social/`): `instagram`,
   `facebook`, `linkedin`, and the test adapter that talks to no platform. A post goes
   through a real adapter only when all three hold: the account is real, Ally's app details
   and the token key are set, and staff turned on that platform's "real posting" switch.
   Otherwise the test adapter handles it and the post is marked "test". **Test mode is the
   default; nothing here can reach a real account without those three.**
2. **Connecting is the platform's own OAuth, nothing else.** ally-be makes a random one-time
   state, stores only its hash with the person, organisation, platform and a ten-minute
   expiry, and sends the browser to the platform. The platform returns to a Storypot page
   (`/storypot/accounts/return/<platform>`), which takes the code and state out of the
   address bar and sends them to ally-be signed in as that person. The state is used up in
   one SQL statement before the code is exchanged. Storypot has no field for a social
   password anywhere.
3. **Fewest permissions.** Instagram: `instagram_business_basic`,
   `instagram_business_content_publish`. Facebook: `pages_show_list`,
   `pages_read_engagement`, `pages_manage_posts`. LinkedIn: `rw_organization_admin`,
   `w_organization_social`, and `r_organization_social` (only so a post whose outcome is
   unknown can be looked for before any retry). Dropping the last one would mean a person
   must always check by hand.
4. **Tokens** are encrypted with the platform's AES-256-GCM helper under `STORYPOT_TOKEN_KEY`
   (64 hex characters, no default; without it no real account can be connected). The
   columns are never selected by default, never returned by any route, never logged (errors
   carry the platform's status and code only, with token-shaped text removed) and never
   sent to ally-ai. Disconnecting deletes them. An hourly task renews tokens a week before
   they expire; an account that cannot be renewed shows "connect again soon", and one that
   has expired or been refused shows "needs connecting again" and cannot be shared to. For
   Facebook only each Page's own token is kept; the person's own token is dropped after
   listing their Pages.
5. **A share is what was confirmed**: one row with the version and the exact made video
   (render job), plus one post row per account with the caption as confirmed. There is no
   way to edit a confirmed caption or time: to change one, cancel and confirm again. Saving
   any new version of the video cancels every post that has not gone out, in the same
   transaction as the save.
6. **Never twice.** A unique index allows one waiting, posting or unknown post per video and
   account. Posts are claimed with `FOR UPDATE SKIP LOCKED` by a one-minute task (and at
   once after "Share now"). Each adapter saves a handle the moment the platform gives one,
   and marks it when the publish call is about to be sent. A refusal from the platform is
   "failed" (nothing went out; Retry is safe). No answer at the publish call, or a server
   that stopped mid-post, is "unknown": it is never retried by itself. The platform is
   asked (`check`), again each minute for a day; "it is not there" is believed only two
   minutes or more after the call. If the platform cannot say, the person is asked: check
   again, "it was posted" or "it was not posted".
7. **Daily limits**: Facebook 30 reels per Page (Meta's figure), Instagram 50 (Meta's pages
   say both 50 and 100; the lower is used and the live figure is read before each post),
   LinkedIn 10 (LinkedIn publishes none; Storypot's own cap).
8. **AI label**: Instagram and Facebook posts are sent with `is_ai_generated=true`, always:
   the voice is synthetic and the script may be AI-written. LinkedIn's API has no such field.
9. **Video rules** already met by every Storypot video: MP4, H.264, AAC, 1080x1920, 30 fps,
   15 to 40 s (Instagram reels 3 s to 15 min; Facebook reels 3 to 90 s; LinkedIn 3 s to 30 min).
10. **Instagram fetches the video itself** from a public address, so ally-be has one route
    with no sign-in: `/v1/storypot-public/videos/<job>` with an HMAC signature and a one-hour
    expiry, made only while a real post is going out. It needs `STORYPOT_PUBLIC_API_URL`;
    without it Instagram counts as not set up. Facebook and LinkedIn are sent the bytes.
11. **Caption suggestions** come from the helper model in live mode (not seen answering); in
    sample mode they are the video's own first and last sentences. The AI is given what the
    video says, the tone and the rules: never an account, a token or a name of a person.
    A caption that seems to hold an ID number or a list of people's details is refused.
12. **Sharing ignores Good Bots entirely**; the shared encryption helper is provided inside
    the Storypot module so it does not rely on the module that also carries other products.
13. Not built, noted for later: Meta's deauthorise and data-deletion callbacks (needed for
    app review); revoking at the platform on disconnect (Meta's call needs the person's own
    token, which is not kept; LinkedIn and Instagram Login document none).

## Stage 7 and 8 decisions

1. **One writer, three starts.** `POST /v1/storypot/videos/write` takes `kind` (idea or a
   template id), a brief and answers. It returns either questions or a new draft video. The
   questions are fixed per template in code; one is dropped when the brief or an ingredient
   already answers it, so the agent asks only what is missing.
2. **Facts come only from ingredients.** The writer is handed numbered facts (typed data with
   its source first, then typed knowledge, then website text). Each fact it uses is stored
   as a `supported` claim with the ingredient's id. In live mode Claude must return the fact
   numbers it used; a number that is not in the list is dropped, so that sentence has no
   fact behind it and is checked like anything else unsupported.
3. **What the person typed is theirs, not a fact.** A time, place or number from the brief or
   an answer that no ingredient backs is flagged for an Owner or Approver to confirm (rule 3).
4. **A written script is then treated like an own script.** The words go through the same
   `buildStoryboard` and are kept word for word from then on.
5. **Chat returns changes, not a storyboard.** The agent answers with a short list of changes
   (update a scene's words or look, add, remove, move; ten at most). Code applies them to a copy,
   validates the result with the storyboard rules and describes each as before and after.
   The agent's own description of what it did is never shown as fact.
6. **Chat saves nothing.** `POST /videos/:id/chat` needs the Editor ability and returns a
   proposal. Accepting it is the form's `PUT /videos/:id/storyboard` with `via: "chat"`, so
   the same checks, version rule, approval reset and scheduled-post cancelling apply.
7. **Chat can do only what the form can.** It cannot approve, spend credits or share: none
   of those are in its list of changes. Sample mode's chat is narrower still (expression,
   a book, a caption, move, remove).
8. **The chat is not kept.** It lives in the page for one visit. What it changed is kept, as
   versions with the request in the note.
9. **Design difference, on purpose.** Journey picture 08 shows the chat saying "Done. You can
   undo it any time." straight after the request. Rule 6 says the person approves first, so
   the chat shows the change, waits for "Yes, change it", then says that line with Undo.
10. **Layout.** From 1280 px: storyboard, chat, preview in three equal columns. From 1024 px:
    storyboard and chat stacked on the left, preview on the right. Below: one column.

### Official API pages read (2026-12-30)

Versions: Graph API v27.0; LinkedIn-Version 202611.

Instagram
- https://developers.facebook.com/docs/instagram-platform/overview
- https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login
- https://developers.facebook.com/docs/instagram-platform/content-publishing
- https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/media
- https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/media_publish
- https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-container
- https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/content_publishing_limit
- https://developers.facebook.com/docs/instagram-platform/app-review

Facebook Pages
- https://developers.facebook.com/docs/facebook-login/guides/advanced/manual-flow
- https://developers.facebook.com/docs/facebook-login/guides/access-tokens/get-long-lived
- https://developers.facebook.com/docs/video-api/guides/reels-publishing
- https://developers.facebook.com/docs/graph-api/reference/page/video_reels
- https://developers.facebook.com/docs/graph-api/guides/error-handling
- https://developers.facebook.com/docs/graph-api/overview/rate-limiting
- https://developers.facebook.com/docs/permissions
- https://developers.facebook.com/docs/development/create-an-app/app-dashboard/data-deletion-callback

LinkedIn
- https://learn.microsoft.com/en-us/linkedin/shared/authentication/authorization-code-flow
- https://learn.microsoft.com/en-us/linkedin/shared/authentication/programmatic-refresh-tokens
- https://learn.microsoft.com/en-us/linkedin/marketing/community-management/organizations/organization-access-control-by-role
- https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/videos-api
- https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/posts-api
- https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/little-text-format
- https://learn.microsoft.com/en-us/linkedin/marketing/community-management-app-review

Where the pages were unclear or disagreed (check each when the app is approved): Instagram's
daily limit (50 or 100); whether Instagram Login tokens may upload bytes instead of a public
address; whether a Facebook reel's finish call returns `post_id` (used for the link when it
does; otherwise "Posted" shows no link); Page token expiry; LinkedIn's caption limit (none
stated; 3000 used) and its organisation-name lookup (`/rest/organizations/<id>`, not on a
page that was read; the id is shown if it fails).

### For a clinical lead to review before release (rule 10)

Nothing here has been reviewed by a clinician. Before any organisation working in health,
mental health or with children uses Storypot, a clinical lead should review:

- The strict word rules in `ally-be/src/storypot/storyboard/checks.ts` (`STRICT_PROBLEMS`):
  promises of a cure or sure result, advice to stop or avoid treatment, diagnosis wording,
  suicide and self-harm mentions, shaming words, descriptions of children. Are they the right
  rules, what is missing, and which should block versus warn.
- The topic word lists (`TOPIC_WORDS`) that decide when a video counts as about health,
  mental health or children. A video that misses these lists gets the ordinary check only.
- The safety part of the prompt `ally-ai/app/prompts/storypot/check.txt`: what Claude is told
  to block.
- How suicide and self-harm should be handled at all: today any mention blocks. Should some
  wording be allowed with a helpline, and which helpline per country and language?
- Safe-messaging rules for mental health content (no method detail, no "committed", hope and
  help-seeking) and whether templates should carry them.
- Rules for showing children: no names with ages, no identifying details, consent for
  pictures. Storypot draws its own characters, but organisations can add their own pictures.
- Whether health claims need a named source shown on screen, not only confirmed by a person.
- Whether "an Owner or Approver said it is true" is enough for health facts, or a named
  qualified reviewer is needed for those organisations.
- The Hindi side of every rule above: the word lists are English only today, so in sample
  mode a Hindi video gets no strict check. Live mode's check reads Hindi; that needs testing
  with real examples.
- A set of real example scripts (safe and unsafe) to test the checks against before release.

## Hosting the worker (2026-12-31)

What exists, and what has been seen running.

- **Image**: `ally-storypot-worker/Dockerfile`, built from the repository root (the worker
  imports the player from `ally-web`). Debian's Chromium and ffmpeg, Noto fonts as the fallback
  for scripts the player does not embed, the worker run with `node --import tsx`. It runs as a
  non-root user and needs two settings only: `STORYPOT_API_URL` and `STORYPOT_WORKER_KEY`.
- **Chromium's own sandbox is off inside the image** (`STORYPOT_CHROME_NO_SANDBOX=1`), because
  it cannot start in an unprivileged container. The container is the boundary instead:
  read-only files, no capabilities, no privilege gain, `/tmp` in memory, CPU, memory and
  process caps, and no secret inside but the worker key. The page still refuses every network
  request. A reviewer should agree to this trade before the first release.
- **Stopping**: told to stop, the worker finishes the video in hand, takes no more and leaves.
  This needed a fix: puppeteer closed Chrome on the stop signal, the drawing hung, and the
  container was killed three minutes later with the video unmade.
- **Release**: `.github/workflows/production-release-storypot-worker.yaml`, run by hand with a
  tag such as `storypot-worker-v0.1.0`. It type-checks, builds the image, makes the sample
  video inside it under production's limits and checks it is a 1080x1920 H.264 file, pushes,
  deploys with the infra repo's `ally_storypot_worker.yml`, and tags only after the deploy
  succeeds. The deploy passes when the container is still running, never restarted, 20 seconds
  after it starts.
- **Where it runs**: beside ally-ai on its production host, in a compose project of its own
  with a low CPU share, so ally-ai wins when both are busy. One video at a time. A container
  of its own is a one-line inventory change when volume asks for it.
- **Seen running locally** (the image, started from the production compose template, against
  a local ally-be): three queued videos with real Sarvam voice, English and Hindi, claimed,
  made and handed back; Devanagari drawn correctly in the frames; a 29-second video made in 41
  seconds at 1.5 CPUs, about 800 MB of memory at the peak; a stop in the middle of a video
  waits for it (28 s) and exits cleanly; with no key the container restarts in a loop and the
  deploy's check fails with the worker's own message.
- **Not seen**: the release workflow itself and the playbook against the real host. Neither
  can run until the image repository and the worker's env file exist in production.
- **Before the first release** (someone with production access): the image repository, the
  worker's env file holding the worker key, the same key in ally-be's env, and ally-be's other
  Storypot settings. The playbook's header lists the exact names.

## Assumptions to confirm

- Scene 2 of the sample uses the laughing child, as in the last journey picture.
- Only the child holds a book in scene 3 in both styles (the school picture shows two books).
- The clock in "2 hours" shows a true two hours (60 degrees), a little less than the picture.

## Shared files edited

Each is a small addition beside what was there; nothing about Good Bots changes.

ally-be
- `src/common/constants/user.constants.ts`: role `STORYPOT_MEMBER`, in `PLATFORM_MANAGED_ROLES`.
- `src/authorization/constants/admin-feature-toggle.constants.ts`: `FeatureToggleKey.STORYPOT`
  and its row (platform only, off by default).
- `src/app.module.ts`: `StorypotModule`.
- `DATA_SCHEMA.md`: §3.36 and one index row.
- `src/ai/constants/endpoints.constants.ts`: the two ally-ai Storypot paths.
- `src/ai/service/ai.service.ts`: one public method, `storypotAgent` (the request method there
  is private).
- `src/learn/enum/llm-task.enum.ts`: `STORYPOT_PLAN_SCENES`.
- `src/llm/constants/ai-task-registry.constants.ts`: the `storypot-plan-scenes` row.
- `src/app.module.ts`: `StorypotModule` now loads last, because it imports `AiModule`.
- `src/learn/enum/llm-task.enum.ts`: also `STORYPOT_VOICE`.
- `src/llm/constants/ai-task-registry.constants.ts`: also the `storypot-voice` row, and
  `storypot-check`, `storypot-share-captions`, `storypot-write-script`, `storypot-chat-change`.
- `src/learn/enum/llm-task.enum.ts` and `src/ai/constants/endpoints.constants.ts`: the same
  four jobs.

ally-ai
- `app/api/v1/api.py`: the `/storypot` router.
- `app/core/dependencies.py`: `get_storypot_agent_service`.
- `app/core/llm_usage/tasks.py`: `STORYPOT_PLAN_SCENES`.
- `app/prompts/contracts.py`: `StorypotPlanScenesInputs`.

ally-web (admin app, `apps/ally-admin-dashboard/src/`)
- `constants/user.ts`: role, `PLATFORM_MANAGED_ROLES`, `ADMIN_PORTAL_LOGIN_ROLES`.
- `constants/featureToggles.ts`, `constants/permissions.ts`, `constants/common.ts`,
  `constants/en.ts`: toggle key, sidebar item, routes, tag types, API addresses, one label.
- `utils/navigation.ts`, `components/sidebar/Sidebar.tsx`: the staff sidebar item and its icon.
- `api/baseApi.ts`, `api/index.ts`: two tag types, the Storypot API slice, and staying on
  Storypot's own sign-in screen when a signed-out request is refused.
- `utils/loginRedirect.ts`: `hasOwnSignIn()`.
- `routes/RouteLayout.tsx`, `routes/AdminShell.tsx`, `routes/DefaultRedirect.tsx`,
  `routes/routeMeta.ts`: the routes, the Storypot-only redirects, page titles.
- `ally-web/libs/design-system/src/palettes.ts` and `src/index.ts`: the `storypotTheme`
  palette (added, nothing existing changed).
- `ally-web/tsconfig.base.json`: the `@ally-ui-mono/storypot-player` path.
- `ally-web/package-lock.json`: the `libs/storypot-player` workspace entry. `npm install` also
  added one unrelated line (`"dompurify": "*"` under a workspace's peer dependencies); drop it
  before a PR if the team prefers.

Later stages added only lines to files already listed: API addresses and one route name in
`constants/common.ts`, two routes in `routes/RouteLayout.tsx`, task names in the two ally-be
enums and the registry, and the matching task names and contracts in the two ally-ai files.

Wiki (`helloallytech.github.io/wiki/`)
- `platform/concepts.md`: the Ally Storypot card. `repos/ally-be.md` and `repos/ally-ai.md`:
  the module notes.

## Ideas for later (not in version 1)

- More icons for the big number scene than the clock.
- More than two characters, and more things to hold than a book.
- Per-word captions timed to the voice.
- Keeping the chat between visits, and chat that asks a follow-up question.
- Sorting ingredients with Haiku (today a person picks the kind when adding one).
- Reading text out of pictures and scanned PDFs.
- More templates than the three, and organisation-made templates (staff manage the three).
- An organisation picker for a person who belongs to more than one.
- Email to the Editor when an Approver asks for changes; email when a post fails.
- A layout check before approval that looks at drawn frames (today a person looks).
- Meta's deauthorise and data-deletion callbacks, and removing Storypot's access on the
  platform's side at disconnect (needed for the Meta application; see the checklist).
- Post figures (views, likes) read back from the platforms.
- Other platforms (YouTube Shorts, WhatsApp status, X).

## Tests needed before a PR

Stage 7 and 8
- Sample writer: each template's questions in English and Hindi; a question dropped when
  answered; non-sentences and private-looking lines never used; the title; 15 to 40 seconds.
- `startFromBrief`: facts ranked data, notes, website; a used fact becomes a `supported`
  claim with its ingredient; a typed number waits; an ID number, a short idea and a missing
  template are refused; a released or held ingredient is never used; another organisation's
  ingredients are never read; Viewer and Approver refused.
- Live writer with recorded Claude answers: a fact number outside the list is dropped; one
  retry then a plain error and nothing saved; hostile text in an ingredient stays inside its
  markers.
- `applyChanges`: every change kind; an unknown kind, a missing scene, a picture from another
  organisation and a result that breaks the storyboard rules are refused whole;
  `describeChanges` lines for each kind.
- Chat: saves nothing; stale version 409; Viewer and Approver 403; another organisation 404;
  accepting twice 409; a chat save is marked `chat`, resets approval and cancels scheduled
  posts; undo after a chat change.
- Web: start page (idea, each template, questions round, errors keep what was typed); chat
  panel (empty, asking, failed keeps the message, proposal, applied with Undo, declined,
  outdated, unsaved edits, read-only role); the three layouts.

Stage 6
- Accounts: only an Owner starts, completes, adds a pretend account or removes; a state is
  refused for another person, another organisation, another platform, after ten minutes and
  on second use; tokens are stored encrypted, never returned by `list`, deleted on disconnect;
  disconnect cancels waiting posts and is refused while one is posting; the 20-account cap.
- Each adapter against recorded platform answers: authorise address and scopes; exchange;
  refresh; publish happy path; a refusal before publish is `failed`; a refusal at publish is
  `failed`; no answer at publish is `unknown`; an expired token marks reconnect; `check` for
  each handle stage; LinkedIn caption escaping and 4 MB parts. Nothing token-shaped in errors.
- Sharing: confirm needs the approved, made, current version; Editor and Viewer refused;
  another organisation gets "not found"; duplicate account, empty list, over-long caption,
  past time and a caption with an ID number refused; two confirms at once to the same account
  leave one; the tick claims with SKIP LOCKED and one post failing leaves the rest; scheduled
  posts wait for their time; saving a new version cancels waiting posts in the same
  transaction; retry only from failed; unknown is asked about first and never re-sent
  unasked; resolve; daily limit; stop-all blocks confirm and the tick; a stuck `posting` post
  becomes unknown; the public video address refuses a wrong or expired signature.
- Web: Accounts page states (loading, error, empty, Owner and non-Owner), return page (denied,
  bad state, done; code and state leave the address bar), share card states (not approved,
  no accounts, ticked, confirm dialog, each post status, unknown choices, cancel).

Stage 5
- Check rules (`checks.ts`): `videoLines` for every scene type; `sampleClaims` (numbers,
  spelled numbers, strong words, quotes, a number shown but not spoken); `numbersBackedBy`;
  `topicsOf`; each `STRICT_PROBLEMS` rule fires and does not over-fire; `blockedPhraseHits`
  matches whole words in English and Hindi; `phraseOfRule`.
- Report: reading never calls the AI; a run is stored once per version and mode; a claim not
  in the video is dropped; a strict topic turns every finding into a block; a failed live
  check leaves safety not passed.
- Claims: confirmed only by Owner or Approver; who and when kept; rewording needs a new
  confirmation; another organisation is 404.
- Approval: locked on a waiting claim and on each failing check; stale version 409; Editor and
  Viewer 403; the voice is made first and the checks run again; the approved version is the
  one made; credits short leaves it approved with a plain message; an edit, undo or roll-back
  resets approval; the queue refuses an unapproved version.
- Ask for changes: empty note refused; shown while draft, gone once approved.
- Web: checks card in each state (loading, error, not checked, locked, approved), per role;
  ask dialog; approve success, locked and "approved but not started".
- ally-ai: the four new prompts' contract tests; hostile content stays inside its markers.

Stage 4
- Voice: the hash covers mode, voice, language and words; unchanged words make no call; one
  retry then a plain error and no charge for the failed scene; sample mode calls nothing and
  charges nothing; `wavDurationMs` on good, short and non-PCM files; a clip of another
  organisation is 404.
- Scene length: follows the clip (lead + clip + tail), never shorter than the caption needs.
- Queue: two workers claiming at once never get the same job (SKIP LOCKED); heartbeat keeps a
  job; 90 s of silence hands it out again; second failure marks it failed; a late `done` from
  a worker that lost the job is refused; stop-all and the rendering switch stop claims.
- Credits: held once per video, used on done, returned on failed and on a lost race; not
  enough credits is 402 with nothing held.
- Asking: stale version 409; already being made 409; too long or too short 400; Editor and
  Viewer 403; the final check is the non-draft `validateStoryboard`.
- Worker routes: no secret, wrong secret, unset secret; a file not named by the job is 404;
  an upload that is not an MP4 is refused.
- Worker: ffmpeg dying mid-video is reported, not a crash; picture scenes draw on every lane;
  voice clips land at their start times (check the audio track); `music: none`.
- Web: preview play, pause, scrub and end; voice button states; final video card in every
  state (none, waiting, making, ready, failed, older version); polling stops for unsaved edits;
  Storypot colours go on at `/storypot` and come off on leaving, in light and dark.

Stage 3
- Script: `splitSentences` keeps every character but spacing (English, Hindi, quotes,
  abbreviations, no final full stop, a very long sentence); `sameWords`; `groupSentences`
  never makes more than 12 scenes.
- `buildStoryboard`: refuses plans that skip, repeat or reorder a sentence; drops on-screen
  words that are not in the script; every scene type falls back safely; an unknown picture id
  is refused; the result always passes `validateStoryboard`.
- Start from a script: the stored narration equals the script word for word; a script with
  private details, an empty one and an over-long one are refused; the script file reader
  accepts Word, PDF and text and refuses SVG.
- Versions: save makes a new version; a stale base version is 409; an unknown field, another
  organisation's picture and an outside picture address are refused; undo walks back one step
  at a time and stops at version 1; roll-back; a version row is never updated; an edit after
  approval sets the video back to draft.
- Suggestions: accept changes only the named words; decline changes nothing; answering twice
  is 409; a suggestion whose words have gone becomes outdated.
- Roles: Viewer and Approver can read but not save, undo, roll back or answer suggestions.
- Agent (ally-ai): the prompt keeps hostile script text inside the markers on one line; a
  non-Claude model and a missing key are refused; one retry then `model_failed`; the prompt
  contract tests (`test_prompt_contracts.py`, `test_sync_prompts_contract.py`,
  `test_prompts_render_from_store.py`); ally-be's `ai-task.service.spec.ts`.
- Writer (ally-be): sample mode never calls ally-ai; live mode never falls back to sample;
  credits are charged once per answered call and not for a failed one.
- `sync-storyboard-rules.mjs --check` in CI.
- Web: start page (empty script, file upload, error keeps the script), storyboard page
  (loading, not found, error, read-only role, unsaved changes, stale save), scene form for each
  scene type, design guard.

Stage 2
- Access: signed out is 401; not on a team, organisation switched off, removed member are 403;
  each role against each route (Owner, Editor, Approver, Viewer); the organisation comes from
  the token and a second organisation gets 404 for the first one's item, file and member.
- Staff routes: not staff is 403; staff without the toggle is 403; a short reason is refused;
  opening content writes the access record.
- Team: invite creates an account with only `STORYPOT_MEMBER`; a duplicate is 409; the last
  Owner can't be removed or demoted; a removed member loses the role when on no other team.
- Sign-in: a Storypot-only account is refused by admin routes and sent to `/storypot` by the web
  shell from any admin address; a wrong code stays on Storypot's sign-in screen.
- Credits: grant, reserve, release, spend; never below zero; two reserves at once.
- Uploads: each allowed type; SVG, SVG renamed `.png`, HTML refused; size limits; picture
  metadata removed; private details held and released by an Owner only.
- Website reading: private, local, link-local and metadata addresses, odd IP spellings, other
  ports, sign-in details in the address all refused; **a redirect to a private address is
  refused** (not proven live: public redirect services refuse to do it); robots.txt respected;
  page and size limits; one reading at a time.
- Settings: each key validates its shape; stop-all blocks website reading (and later rendering
  and sharing).
- Web: shell states (signed out, loading, error, not on a team, switched off), each page's
  empty, loading and error state, role-hidden controls, design guard.

Stage 1

- Player: `validateStoryboard` accepts the sample and refuses each kind of bad input (unknown
  field, SVG or `javascript:` image address, too long, too short, duplicate scene id).
- Player: `renderFrame` is deterministic; text with `<`, `&` and quotes is escaped; every scene
  type draws in both styles at start, middle, end and during a scene change.
- Player: `checkLayout` flags an overlong caption, a caption that is too brief, and one over a face.
- Player: Hindi captions wrap and balance.
- Worker: a short storyboard renders to an MP4 with the right size, frame rate, length and a
  sound track; a bad storyboard is refused; a missing Chrome or ffmpeg gives a clear error.
- Worker: the page refuses network requests.

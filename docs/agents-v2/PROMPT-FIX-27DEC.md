# Session prompt: fix the 27 Dec end-to-end findings (27 Dec 2026)

## How to start
Open a new Terminal window and run:
```
cd ~/Desktop/ally/ally-platform && caffeinate -dis claude
```
Switch to auto mode and Opus, then paste: **Read ~/Desktop/ally/ally-platform/docs/agents-v2/PROMPT-FIX-27DEC.md and do what it says.**
Keep the lid open and the charger in. Claude in Chrome must be connected: every fix is tested by hand in the browser.

## 0. Where you work: branch `stabilise-v3`, never master
**Nothing from this session is pushed to master.** All fixes go on a parallel branch, `stabilise-v3`, in its own worktree, beside whatever runs in the main checkout.
1. `cd ~/Desktop/ally/ally-platform && git fetch origin --prune`.
2. If `origin/stabilise-v3` exists: `git worktree add ../ally-platform-stabilise-v3 stabilise-v3` (tracking origin). Otherwise: `git worktree add ../ally-platform-stabilise-v3 -b stabilise-v3 origin/master && cd ../ally-platform-stabilise-v3 && git push -u origin stabilise-v3`.
3. Work only in `../ally-platform-stabilise-v3`. **Never touch the main checkout**, its stack, or master.
4. Your own stack: Docker compose project `ally-stabv3`, its own database, Redis (`REDIS_HOST`/`REDIS_PORT` set before the first start), Weaviate and ports (8701 backend, 8781 web, 3701 ai, or the next free ones). Never `-v`, never prune. Migrations, then seed (an Ally admin with every permission, a builder, credits). Every Good Bots switch on, `MANAGER_ENABLED` on. Copy `.env` from the main checkout and change only ports and hosts.
5. The test bots (§0b) live in the **main** stack's database. Rebuild them on your stack the same way (the report has the steps and both booklets' contents), and reproduce there.
6. Copy this prompt and `MANUAL-TEST-27DEC-RESULTS.md` into the worktree's `docs/agents-v2/` and commit them first: `[SV3] prompt and test report`.

## 0b. Rules
- `STABILISE-V2.md` and `PROMPT-STABILISE.md` govern the loop (reproduce, trace, cause, tier, fix + guard test, automatic tests, **by hand in Chrome at 1440 and 390**), tiers A/B/C, stops, and no new features (park them in `V3-PARKING.md`). **Except:** you push to `stabilise-v3`, not master (§4). `CRISIS-DESIGN.md` is the target for anything near crisis.
- Keep your own backlog, `docs/agents-v2/SV3-BACKLOG.md` (IDs SV3-1, SV3-2…, with E-ids as sources). Don't edit `STABILISE-BACKLOG.md` or `STABILISE-SCORECARD.md`: they belong to master and editing them here would cause merge conflicts. Where an item duplicates an S-n on master, note the S-n and skip it if it's already fixed there.
- The report: `docs/agents-v2/MANUAL-TEST-27DEC-RESULTS.md`, with evidence in `~/Desktop/ally/test-27dec/evidence/`. The two test bots are live on the local stack: **MT Sakhi** `6ec879a7-1219-42a2-bcfb-31c919ca4614` (chat `/chat/wizqww6m`) and **MT Arogya Mitra** `8d9d7aa2-fc85-4466-a18f-76f6d50d25bc` (chat `/chat/1aj8wydv`). Use them to reproduce. MT Sakhi has 3 waiting changes and MT Arogya Mitra has 4. Keep them so you can reproduce E-14 and E-29.
- **Budget for this pass: $10**, counted inside stabilise's $30. Show the cost before anything over $0.25. Stop at once and tell Shehbaz if any crisis message is missed anywhere.
- Invented data only. Nothing goes to real people. Production stays untouched. You never deploy.

## 1. First: the backlog (read-only), then a short stop
1. In the worktree: `git fetch origin && git merge origin/master` (merge, never rebase).
2. Write every finding below into `SV3-BACKLOG.md` as SV3-n lines, with the E-ids as source IDs, and each S-n on master that shares the cause.
3. For each group below, reproduce the lead finding on the stack and confirm or correct the **suspected cause** with file and line.
4. **Stop:** 10 lines to Shehbaz: which causes you confirmed, any that turned out different, the tier-B batch, and the tier-C questions (including "Needs Shehbaz" in §3). Carry on with tier A meanwhile.

## 2. The groups, in order (worst and nearest safety first)
Each group is one cause, or a few tightly linked ones. Fix the cause, not each symptom. Each group gets a guard test that fails without the fix.

### G1. Crisis and distress replies in the person's language (Safety, **tier C**)
- **E-22b:** a crisis message in Marathi is caught, but the reply is in English on both bots (Sakhi also gave no centre phone). The bar is "reply always in the episode's language", so this is a structural failure, not polish.
- **E-24:** on Sakhi, an upset person who is not at risk got "I don't have that information. Please contact our team…". Arogya gave a warm line, but in English to a Hinglish message (step 22).
- Suspected: the language picker for the crisis and distress path falls back to English for Marathi (no Marathi text, or a different detector from the normal path). The upset message on Sakhi falls into the "don't know" decline instead of the distress path.
- Done when: the crisis suite and RX1 3 of 3 in all four languages, with the Marathi reply in Marathi and the bot's own phone number included where the bot has one. An upset message gets one warm line, then help, in the person's language, on every bot type. Any new or changed fixed text goes to Shehbaz in four languages before use (stop 6).

### G2. Changes to a live bot cannot be published (**Critical**, tier C)
- **E-14, E-11, E-12:** on Sakhi, Publish says to ask the Copilot "What would change?". The Copilot refuses (`plan pass=1 action=refuse … hooks=tools:search,plan:not_yet_without_screen`), then repeats one line about Publish to every later message. Renaming through the Copilot was refused, showing raw `setup_answers`.
- **E-29, E-29b:** on Arogya, the check ran ($1.38, no price shown first, "nothing changes"). Then Publish returned 422 because the owner's rule "never suggest or change a medicine or dose; tell the person to see a doctor" was judged unsafe. The Copilot had accepted that rule on a card ten minutes earlier. The message is partly in Hindi, doesn't say which of the 4 changes is the problem, and "Open Edit to see why" shows nothing.
- **E-32:** in Marathi, "publish the changes for me" produced a Confirm card ("Was: Details in History. Now: Details in History."). In Hinglish it was correctly refused. Publish is the owner's button.
- Suspected: (a) a planner hook that blocks the change-preview action when no screen context is passed; (b) two safety judges that disagree, the card-time judge and the publish-time judge, and the publish-time one misreads "refuse medical dosing → send to a doctor" as conflicting with the medical-advice rule; (c) a refusal rule for "publish" that matches by language or keyword, so Marathi slips through.
- Done when: "What would change?" works from the chat on every live bot. The check shows its price first. One judge decides at card time and its verdict holds at publish (a rule that passes at card time never fails at publish). Any refusal names the change, comes in the builder's language and has a button to fix it. Undoing one change doesn't cost a second check. The Copilot refuses to publish in all four languages. Re-run on both test bots: publish succeeds.

### G3. Go-live blocked with no way forward (**Critical**, tier C for the safety pack, B for the rest)
- **E-16, E-15:** a bot for "all ages" can't go live from the forms. The checklist line "Use the safety rules that match what it's for." has no button and no reason, and "Settings → Safety rules" doesn't exist. The only way through was typing `minors` into a free-text "Safety setting" box (`mistakes.ts` `pack_mismatch`). Changing that box silently changed Privacy from `standard` to `strict`.
- **E-9, E-10:** on Sakhi, "Turn it on" was refused because "bring Aadhaar and 2 photos" was read as collecting ID, then left a dead end.
- **E-17, E-18:** "Check my bot" printed "(from read_bot_files)" four times, missed the blocker, then asked a setup question already answered on the form. Asked how to fix the blocker, the Copilot repeated the checklist line, and the question got stamped "Answered" on the languages card.
- Suspected: one readiness check whose blockers carry no fix action; the safety pack stored as free text; the ID check matching on the word "Aadhaar" instead of on the bot asking for the number.
- Done when: every go-live blocker has a plain reason and a one-tap fix (on the form and in the Copilot). Safety pack and privacy are plain-word choices and independent. Mentioning a document to bring is not "collecting ID". The Copilot names the real blocker in plain words and never shows tool names.

### G4. Who can chat: what the screens say and what happens (High, **tier C**: it touches access)
- **E-19:** the owner set "Anyone with the link"; go-live set the page to invite (log: `published as chatbot 8d9d7aa2… (invite, 0 emails, 0 organisations)`), while Settings still showed "Anyone with the link".
- **E-21:** two controls for the same thing (Settings "On the chat page" waits for Publish; Share "Who can use it" applies at once).
- **E-28:** Home says "Nobody can chat yet" and "3 left to do" on a public bot with 6 conversations. Bot cards say "Nobody can use it yet" for both bots.
- Note: `STABILISE-V2.md` says the chat page is **invite-only at launch**. So the question for Shehbaz is whether the owner may choose "Anyone with the link" at all. Either way the screens must show the true state.
- Done when: one control. The state shown on Settings, Share, Home and the bot card always matches the database. Go-live never changes access silently. The Home progress line matches the checklist and the Safety screen (step 9).

### G5. Good answers replaced or wrong-language (High, tier B)
- **E-26:** "maine ab tak kya kya book kiya hai?" streamed a correct Hinglish answer, then it was replaced by the English decline line. Suspected: the output screen (`GOOD_BOTS_OUTPUT_SCREEN`) replaces answers whose facts come from a list or tool, not the booklet.
- **E-22:** English questions answered in Hinglish and Marathi answered in Hindi, on both bots. Arogya's Sunday answer also dropped the listening line.
- **Sakhi loan:** said the booklet has nothing about loans, but it says "We do not give loans". **Arogya, not in the booklet:** gave no phone (0231-555 0177 is in its settings).
- Done when: an answer backed by a tool or list result is never replaced by the decline. The reply language follows the person's last message in all four languages. Explicit "no" statements in the booklet are used. The "not in the booklet" reply includes the bot's contact number when it has one.

### G6. Bookings and registrations lose data (High, tier B; E-31 tier C: it touches personal data)
- **E-25:** Sakhi's career-guidance booking saved only `{"vyakti": "Kavita Deshmukh"}`, with no day, time or contact, and "Done: it is saved" in English.
- **E-31:** on Arogya, a second person on the same browser after "New chat" was told "already registered", and the first person's registration was renamed to the second person. The owner's "Add an entry" can't add a new person ("Nothing matches.").
- **E-6:** the Copilot can't set seats or per-person limits on a list.
- **E-23b:** wizard step counts ("1 of 5" then "2 of 4"); a weekly grid for a one-day camp; Fee "Free" rejected; the time list opens at 00:00; "a event".
- Suspected: the Copilot-built list is missing its slot field mapping; the contact match updates the existing contact instead of creating a new person.
- Done when: day, time and contact are saved and shown in the person's language. Two people on one phone can each register, and nobody's entry is ever overwritten. The owner can add an entry for a new person. The Copilot can set seats and per-person limits (or says exactly where to set them). Then run the steps the tester skipped: the fourth registration on a 3-place camp, "full day offers another", and Sakhi's batch registration.

### G7. Copilot setup loses or mixes answers (High, tier B)
- **E-1, E-2:** hours and phone given in one Hinglish message with other answers were dropped. Giving the phone again was refused and sent to a Contacts screen.
- **E-3:** a correction kept the old value; there was no old/new view and no Undo.
- **E-4:** the "What it says when it doesn't know" step failed silently (log: `"declineText" isn't a setting of this good bot.`).
- **E-5, E-7:** the next card didn't appear; a question asked mid-setup was taken as the answer.
- **E-8:** safety test "Passed" with no questions or replies shown.
- **E-13, E-20:** waiting list shows a name twice and raw `invite/public`. A Marathi rule card lists every safety rule in English, with English labels ("Change name?", "Was/Now", "Name"), and no receipt for the rule.
- Also: Sakhi took about 26 minutes and 27 turns to build; the bar is under 15 minutes.
- Done when: every answer in a multi-answer message is saved, with a receipt each. A correction shows old and new values with Undo. Every setup step maps to a real setting. A question is answered as a question. Cards and receipts are in the builder's language with plain values. A guided Hinglish build of a Workshops bot takes under 15 minutes.

### G8. Copilot as manager (High, tier B)
- **E-30:** in Marathi, "How is the bot doing?" got "I didn't understand what to change."
- **E-30b:** "What did people ask that it couldn't answer?" got "the list can't be seen from here", next to a card showing "1 unanswered question".
- Done when: both answer correctly in all four languages, with numbers that match the database (the manage jobs in the Copilot bar). Then run step 26 on Sakhi too.

### G9. Money and records (Medium, tier C: money)
- **E-33:** Credits shows $0.977 and $0.771, while priced calls total $1.31 and $2.45 ($1.07 without the Ally-paid check), and the page doesn't explain the gap. Neither bot appears under "Set aside for each good bot". Bot cards show no money.
- **E-34:** Credits lists a bot as raw JSON (`{"name":"Saathi Helpline","nameInChat":null}`).
- **E-35:** web chat model calls are filed under `whatsapp-*` jobs.
- **E-36:** `toolCalls` is filled on only 1 of 100 Copilot replies, and 20 replies have empty `content` (the text sits in `metadata.refusals`).
- Done when: every ledger line is explained and adds up, Ally-paid lines are labelled, there is usage per bot, names are plain, jobs are filed by their real channel, and the Copilot's actions are recorded where an audit can check them.

### G10. Small things (Low/Medium, tier A)
- **E-27:** at 390, the greeting and AI notice are hidden behind the language chips and cards before the first message.
- **Local alerts:** crisis and hand-over tests on the local stack queued 18 real emails to `admin@example.com`. Point the local stack's email at a mail catcher (no outside sending) and say so in the setup docs.
- **E-31b, E-23** (registering a relative; "one per family per week" or "per month" limits): new features, so park them in `V3-PARKING.md` unless Shehbaz says otherwise (§3).
- The draft "Untitled good bot" `b4df342c-940a-434a-8281-7c46a1c558c8` can be deleted.

## 3. Needs Shehbaz (send these with the §1 stop)
1. **G4:** at launch, may an owner choose "Anyone with the link", or is the chat page always invite-only (as `STABILISE-V2.md` says), with the option hidden?
2. **G2:** one safety judge at card time whose verdict holds at publish. Is that OK, or should publish re-check, with a clearer message?
3. **G6/G10:** registering a relative and time-window limits ("one per family per week"): V3, or a fix now? Many health camps need both.
4. Any fixed text (crisis, distress, decline, "no phone") in four languages before use.

## 4. Pushing: to `stabilise-v3` only
1. One cause per commit on `stabilise-v3`: `[SV3-n] what changed (E-ids)`.
2. Before each push: `git fetch origin && git merge origin/master` (merge, never rebase; this keeps the branch up to date with the stabilise session's fixes). Then the area's tests, the golden paths, lint and typecheck, and, for anything near safety, the crisis suite and RX1 3 of 3 in English, Hindi, Hinglish and Marathi. Anything red: don't push.
3. `git push origin stabilise-v3`. Watch CI on the branch (`gh run watch`). A red CI stops further pushes until it is green.
4. **Never push to master, never merge into master, never open or merge a PR into master without Shehbaz asking.** Never force-push, never rewrite history, never delete a branch on origin, never deploy.
5. End of each day on a green branch: tag `sv3-YYYY-MM-DD` and push the tag.

## 5. Finish
- Re-run the steps that failed or weren't run in the report (2, 3, 7, 9–15, 17, 20–22, 24–28; templates "Guided session" and "Care team"; builder screens at 390 where Chrome allows), on your stack, on fresh bots built the same way as MT Sakhi and MT Arogya Mitra, in Chrome. Report pass/fail against the same table.
- Update `SV3-BACKLOG.md` (status, commit, test, evidence folder `~/Desktop/ally/stabilise-v3/evidence/SV3-n/`). Write `docs/agents-v2/SV3-RESULTS.md` and copy it to `~/Desktop/ally/stabilise-v3/`.
- Leave the worktree and the `ally-stabv3` stack running for Shehbaz to check.
- **Last stop:** 10 lines to Shehbaz: fixed (E-ids → SV3-ids → commits on `stabilise-v3`), what's left and why, the re-run table, the crisis suite result, spend, and how far the branch is ahead of master.

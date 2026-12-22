# Good Bots: what goes live on the click, and what waits for Apply

On a good bot that is **not live yet**, every change is part of the working copy and goes live with
it at the first go-live. This page is about a **live** good bot.

The rule, decided for the Good Bots copilot-first builder (phase 2): **every change to a live bot
waits for Apply.** The only exceptions are changes that make a bot safer in an emergency: pausing
it, emergency Run mode and the Risk ladder (Good Bots phase 5), and a template's pushed safety fix; and the age check
(Good Bots phase 5), a safety check people get as soon as it is saved.

`ally-be/src/assistant-copilot/test/what-waits-for-apply.spec.ts` checks the settings table against
the code (`isStagedField`, `isOutsideStaged` and `needsConfirm` in
`ally-be/src/assistant-copilot/config/config-fields.ts`), so it fails when the two disagree.

## Classes

| Class | What happens on a live good bot |
|---|---|
| Waits for Apply | Saved to "Your version" (the test pane answers from it) and listed under Waiting to go live. People get it when someone presses Apply (Publish changes). |
| Confirm, then waits for Apply | Asks for a confirm first (safety, access, privacy), then waits for Apply like the rest. The owner rule for loosening safety runs on the confirm and again at Apply. |
| Read-only here | Not changed through the settings registry. It has its own screen (safety rules, the chat page's look), or only Ally changes it. |
| Live when saved | Written through to the live bot as it is saved (`writeThroughToLive` in the working copy). An exception to the rule, still to change. |
| Live when saved: reaches no one | Changes only what the bot's team sees (its Scorecard), never what people chatting get, so it applies at once (`reachesNoOne` on the field). Not a gap. |
| Live when saved: a safety check (less strict needs a confirm) | A check that protects people, so turning it on or making it stricter applies at once (`liveSafety` on the field). Turning it off or making it less strict asks for a confirm first, from an owner, then applies. Not a gap. |
| Saved; reaches people at the next go-live | Saved to the working copy. Apply does not carry it, so a live bot keeps the old value. A gap, still to fix. |

## Settings

| Setting | Label | Class |
|---|---|---|
| `name` | Name | Waits for Apply |
| `introduction` | Greeting | Waits for Apply |
| `tone` | How it sounds | Waits for Apply |
| `instructions` | Instructions | Waits for Apply |
| `languages` | Languages | Waits for Apply |
| `suggestedQuestions` | Suggested questions | Waits for Apply |
| `extraNever` | Your own rules | Waits for Apply |
| `packRules` | Safety rules | Read-only here |
| `ownerNotes` | Notes it knows | Waits for Apply |
| `exactAnswers` | Exact answers | Waits for Apply |
| `purpose` | What it is for | Live when saved |
| `purposeNote` | What it is for, in your words | Live when saved |
| `audience` | Who it serves | Live when saved |
| `prechat` | Questions before the chat | Saved; reaches people at the next go-live |
| `pageLook` | Chat page look | Read-only here |
| `disclaimer` | Start notice | Confirm, then waits for Apply |
| `crisisText` | Reply to someone who may be at risk | Confirm, then waits for Apply |
| `avoidTopics` | Topics to avoid | Waits for Apply |
| `archivedMessage` | Message after it is removed | Waits for Apply |
| `pageLimits` | Chat page limits | Waits for Apply |
| `pageStatus` | Chat page on or off | Read-only here |
| `handover` | Reaching a person | Waits for Apply |
| `timeZone` | Time zone | Waits for Apply |
| `memory` | What it keeps | Confirm, then waits for Apply |
| `widget` | Website chat bubble | Waits for Apply |
| `busyText` | Message when busy | Waits for Apply |
| `unknownNumberText` | Message to unknown numbers | Waits for Apply |
| `unsupportedMediaText` | Message for unsupported media | Waits for Apply |
| `model` | AI model | Waits for Apply |
| `answerMode` | How it answers | Waits for Apply |
| `accessMode` | Who can chat | Confirm, then waits for Apply |
| `privacyLevel` | Privacy | Confirm, then waits for Apply |
| `modelChoice` | Models | Confirm, then waits for Apply |
| `recipe` | AI and cost of each part | Waits for Apply |
| `botMonthlyCap` | Monthly limit for this bot | Confirm, then waits for Apply |
| `conversationCap` | Limit per conversation | Confirm, then waits for Apply |
| `knowledgeSource` | Where its knowledge comes from | Read-only here |
| `retrieval` | How much it reads | Waits for Apply |
| `noAnswerMode` | When it doesn’t know | Waits for Apply |
| `audienceAge` | Who it serves (age) | Confirm, then waits for Apply |
| `aboutChildren` | About children | Live when saved: a safety check (less strict needs a confirm) |
| `ageCheck` | Age check | Live when saved: a safety check (less strict needs a confirm) |
| `alertPolicy` | Who is alerted about risk | Confirm, then waits for Apply |
| `crisisResumeRule` | After a risk alert | Confirm, then waits for Apply |
| `waitBeforeNoOneAvailableMinutes` | Minutes before "no one is available" | Confirm, then waits for Apply |
| `abilities` | What it may do | Read-only here |
| `replyStyle` | Reply style | Waits for Apply |
| `runMode` | Run mode | Live when saved: an emergency switch (less safe needs a confirm) |
| `riskLadder` | Risk ladder | Live when saved: an emergency switch (less safe needs a confirm) |
| `successMeasure` | Success measure | Live when saved: reaches no one |
| `feedback` | Feedback from people | Waits for Apply |
| `followUps` | Follow-ups | Confirm, then waits for Apply |
| `alwaysRead` | Documents read on every answer | Waits for Apply |
| `session` | Guided session | Waits for Apply |
| `sessionLibrary` | Session library | Waits for Apply |
| `safetyPack` | Safety setting | Confirm, then waits for Apply |

## Other changes

| Change | On a live good bot |
|---|---|
| Pause or resume | Goes live on the click (the emergency stop). |
| A passage the copilot adds (after Approve) | Waits for Apply. |
| A passage typed in the knowledge book | Goes live as it is saved. |
| New documents and web addresses | Wait for Apply. |
| What it can send (media) | Waits for Apply. |
| The copilot's batch card (several settings on one card, approved together) | Each setting as the table above says. One refused setting refuses the whole card, so nothing goes live by halves. |
| When an item in What it can send goes out (the copilot's `set_media_when` card) | Waits for Apply, like the rest of What it can send. |
| Quick replies, a correction to what it learned, helpline numbers | Go live as they are saved, on their own screens (Settings, Quick replies; What it learned; Safety). An exception to the rule, still to change. The copilot proposes them only before go-live; on a live good bot it points to the screen. |
| Run mode | Goes live on the click: an emergency change. Back towards normal needs a confirm; a mode Ally forced only Ally can lift. |
| Risk ladder | Goes live on the click, so a stronger step (hand over) reaches people at once. Moving any level to a milder step needs a confirm and is the owner's. Asking first on a possible sign of risk is one: by default a possible risk is read as at risk (the crisis reply, the flag and the team's alert), and asking first alerts the team only after a Yes or Not sure. No safety pack sets a floor today. |
| Age check | Goes live on the click: turning it on or raising the minimum age protects people at once. Turning it off or lowering the age needs an owner's confirm. It must agree with Who it serves (age), checked against a waiting change to that too. |
| Follow-ups | Confirm, then wait for Apply. Check-ins already queued keep the words they were queued with; one whose check-in was removed, or whose bot turned follow-ups off, is dropped when it is due. |
| A template's safety fix (planned, phase 4) | Will reach the bot without Apply, and be written into its working copy too. |

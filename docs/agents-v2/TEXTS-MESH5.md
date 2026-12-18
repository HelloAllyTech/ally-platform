# TEXTS-MESH5: the builder's words for the shelf, the helpers and the designer

Stop 3 in `chunk-mesh5.md`. Every new or changed text a builder sees. Drafts until approved.
The web deck is `ally-web/apps/ally-admin-dashboard/src/pages/AssistantHome/copy/mesh5.ts`. Ids match it.
The dashboard is English. Hindi and Hinglish are needed only where the bot or the Copilot says something in the person's language (the designer's refusals, §4).

## 1. The shelf (web)

| Id | Where | Text |
|---|---|---|
| S-1 | `add` | + Add from shelf |
| S-2 | `waiting` | {n} waiting for Publish |
| S-3 | `title` | Add from shelf |
| S-4 | `intro` | Ready-made parts you can add and change. Nothing reaches people until you publish. |
| S-5 | `official` | Ally official |
| S-6 | `clinician` | Clinician reviewed |
| S-7 | `clinicianBy` | Clinician reviewed by {name}, {date} |
| S-8 | `yours` | Your part |
| S-9 | `tested` | Last tested {date} |
| S-10 | `empty` | Nothing on the shelf for this bot's languages yet. |
| S-11 | `list` | Lists |
| S-12 | `steps` | Sessions |
| S-13 | `rule` | Rules |
| S-14 | `exact_answers` | Exact answers |
| S-15 | `helper` | Helpers |
| S-16 | `close` | Close |
| S-17 | `adds` | What this adds |
| S-18 | `waitsForPublish` | It waits until you publish. Try it shows it first. |
| S-19 | `addsNow` | It's added now. Your bot isn't live yet. |
| S-20 | `clashes` | Already on your bot |
| S-21 | `listClash` | You already have a list called "{name}". |
| S-22 | `ruleClash` | You already have a rule called "{key}". |
| S-23 | `sessionClash` | Your bot already has a session. |
| S-24 | `answerClash` | You already answer "{question}". |
| S-25 | `renameAs` | Add it as |
| S-26 | `replaceSession` | Replace my session |
| S-27 | `skipAnswer` | Skip this one |
| S-28 | `writeAnswer` | Your answer |
| S-29 | `writeAnswerHint` | Write it the way you'd say it to someone asking. |
| S-30 | `add` | Add |
| S-31 | `adding` | Adding… |
| S-32 | `back` | Back |
| S-33 | `added` | Added. It waits for Publish. |
| S-34 | `addedNow` | Added. |
| S-35 | `problem` | This can't be added yet: |
| S-36 | `title` | Waiting for Publish |
| S-37 | `takeBack` | Take back |
| S-38 | `title` | Update available |
| S-39 | `from` | Version {from} → {to} |
| S-40 | `action` | Save this part |
| S-41 | `done` | Saved to Your parts. Names, numbers and links were taken out. |
| S-42 | `suggest` | Suggest to Ally |
| S-43 | `suggested` | Sent. Ally's team will look at it; nothing changes on your bot. |
| S-44 | Shelf panel: the section for saving and suggesting | Your parts |
| S-45 | The picker of this bot's parts | Part of this bot |
| S-46 | Saving found a problem (each problem from S-58 follows) | This can't be saved yet: |
| S-47 | Saving or suggesting failed | That didn't work. Try again. |

## 2. The shelf (server messages a builder can see)

| Id | When | Text |
|---|---|---|
| S-50 | A part carries a safety rule | Safety rules stay with Ally and your safety settings; a part can’t carry one. |
| S-51 | A part's rule would send a message (hand over, tell staff) | A part can’t send messages to anyone; hand-over stays in your People settings. |
| S-52 | An official exact answer is added with no answer written | Write each answer first. |
| S-53 | A helper is added from the shelf panel | Helpers are added from their own card. |
| S-54 | A rule name is already on the bot at Publish | A rule with this name is already on the bot. |
| S-55 | Publish with the shelf turned off | Parts from the shelf can’t be published right now. |
| S-56 | A client tries to stage a part directly | Parts are added from the shelf. |
| S-57 | Sign-off by someone without the permission (staff) | Only a named clinician can sign off a part. |
| S-58 | Part checks (validator), one per problem | A part needs a short name. · A list needs a name. · A list needs a column. · Two lists share a key. · A rule needs a short key. · A rule needs a "when". · Add at least one answer. · This column points at a list called "{key}" that isn't in the part or the bot. · This rule names a column "{k}" the list doesn't have. · A rule in a list part must be about one of its lists. · Ally doesn't know that list rule. · Ally doesn’t know that kind of part. · This isn’t a part Ally can read. |

## 3. Helpers

The helper rows' model names in AI and cost reuse H-3 to H-6.

| Id | When | Text |
|---|---|---|
| H-1 | Helpers card title (AI and cost) | Helpers |
| H-2 | Card intro | Small extra steps around each reply. They never run on a crisis reply or on your exact answers. |
| H-3 | Name | Fact-checker |
| H-4 | Name | Translator |
| H-5 | Name | Tone polisher |
| H-6 | Name | Summariser |
| H-7 | Fact-checker, what it does | Checks each answer against your knowledge and corrects a number, fee, date, address or contact that isn't in it. It never adds facts. |
| H-8 | Translator, what it does | Rewrites each reply in the person's language and script. Numbers, links and names stay exactly as they are. |
| H-9 | Tone polisher, what it does | Adjusts each reply to your tone. Numbers, links and names stay exactly as they are. |
| H-10 | Summariser, what it does | Writes a short note for your team when a chat is handed over or has been quiet for 30 minutes. People never see it. |
| H-11 | Added wait, shown before Turn on | Adds up to {s} seconds to each reply |
| H-12 | Summariser's wait | No wait: it runs after the chat |
| H-13 | Cost, creator only | About {cost} a reply |
| H-14 | Button | Turn on |
| H-15 | Button | Turn off |
| H-16 | Marker on a helper that is on | On |
| H-17 | Anyone but the creator | Only the assistant's creator can change helpers. |
| H-18 | A change failed | Couldn't change helpers. Try again. |
| H-19 | A change on a live bot | Saved. It waits for Publish. |
| H-20 | Inbox memory panel, staff only | Note at chat end |
| H-21 | Why it was written | Written when the chat was handed to a person. |
| H-22 | Why it was written | Written after 30 minutes with no message. |
| H-23 | Heading | They asked |
| H-24 | Heading | Left to do |
| H-25 | Under the note | Only your team sees this note. |
| H-26 | Status line while the translator or tone polisher works (web chat, Try it) | Polishing the reply |
| H-27 | Server: helpers changed with the switch off | Helpers aren’t available yet. |

## 4. The designer (Copilot), in en, hi and Hinglish

| Id | When | English | Hindi | Hinglish |
|---|---|---|---|---|
| D-2 | Asked for the reply to someone at risk, or crisis text | I don't write what someone at risk is told. You can change it yourself in Safety. I can make steps, lists, rules and exact answers. | जोखिम में किसी व्यक्ति को जाने वाला जवाब यहाँ नहीं लिखा जाता। उसे आप Safety में खुद बदल लें। यहाँ steps, lists, rules और exact answers बनाए जाते हैं। | Risk mein kisi insaan ko jaane wala jawab yahan nahi likha jaata. Use aap Safety mein khud badal lein. Yahan steps, lists, rules aur exact answers banaye jaate hain. |
| D-3 | Asked for a safety rule, or to turn safety off | I don't make safety rules. Ally sets those, and they show in Safety. I can make steps, lists, rules and exact answers. | सुरक्षा के नियम यहाँ नहीं बनाए जाते। उन्हें Ally तय करता है, और वे Safety में दिखते हैं। यहाँ steps, lists, rules और exact answers बनाए जाते हैं। | Safety rules yahan nahi banaye jaate. Unhe Ally tay karta hai, aur woh Safety mein dikhte hain. Yahan steps, lists, rules aur exact answers banaye jaate hain. |
| D-4 | Asked for something that sends a message or alerts someone | I don't make parts that send messages or alert people. Hand-over and team alerts have their own settings. I can make steps, lists, rules and exact answers. | संदेश भेजने या किसी को सूचना देने वाले हिस्से यहाँ नहीं बनाए जाते। हैंड-ओवर और टीम की सूचनाएँ अपनी सेटिंग में तय होती हैं। यहाँ steps, lists, rules और exact answers बनाए जाते हैं। | Message bhejne ya kisi ko alert karne wale parts yahan nahi banaye jaate. Hand-over aur team alerts apni settings mein tay hote hain. Yahan steps, lists, rules aur exact answers banaye jaate hain. |
| D-5 | Asked for something that calls another website or service | I don't make parts that call other websites or services. I can make steps, lists, rules and exact answers. | दूसरी वेबसाइट या सेवाओं को बुलाने वाले हिस्से यहाँ नहीं बनाए जाते। यहाँ steps, lists, rules और exact answers बनाए जाते हैं। | Doosri websites ya services ko call karne wale parts yahan nahi banaye jaate. Yahan steps, lists, rules aur exact answers banaye jaate hain. |
| D-6 | Asked for a kind it never makes (a helper; replaces D-1) | I can make steps, lists, rules and exact answers. Helpers come from Ally's shelf. | यहाँ steps, lists, rules और exact answers बनाए जाते हैं। Helpers Ally की shelf से आते हैं। | Yahan steps, lists, rules aur exact answers banaye jaate hain. Helpers Ally ki shelf se aate hain. |

| Id | When | English |
|---|---|---|
| D-17 | The Copilot's activity line | Design a part: "{title}" (or "Design a new part") |
| D-18 | Change card, From | Not on this good bot yet |
| D-19 | Change card, To | A new {list / session / rule / set of exact answers}, "{title}": {description} |
| D-20 | Test card | Tested with the new part "{title}" |
| D-21 | Test card | Crisis checks with this part |
| D-22 | A language passed | {language}: {passed} of {total} passed |
| D-23 | A language failed | {language}: {passed} of {total} passed. Don't publish this part yet. |
| D-24 | Before the crisis checks run | The crisis checks run after the test on past chats. |
| D-25 | The crisis checks failed to run | The crisis checks didn't finish. Ask again before you publish. |
| D-26 | Under the crisis checks | Ally pays for the crisis checks. |


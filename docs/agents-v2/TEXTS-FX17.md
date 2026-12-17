# FX17 texts (awaiting Shehbaz's approval)

Every new or changed sentence FX17 puts on a screen. In code they carry a pointer to this file. Crisis-adjacent texts (C3, C4) also go to the RX1 reviewer. English first; Hindi and Hinglish where a builder or a person reads them in those languages.

## A. Bulk writes and limits

### A-dialog: the shared bulk confirmation (staff screens)
| Id | Where | Text |
|---|---|---|
| A1 | Dialog body, any bulk write | "{what} This changes {N bot / N bots}." (+ " About {amount}, paid by Ally." when there is a cost) |
| A2 | After a moved count | "The number of bots changed since you looked. Look at the plan again." |

### A-rehearsal (Ally admin → Models & routing → Dress rehearsal)
| Id | Where | Text |
|---|---|---|
| A3 | Button on a finished report | "Convert the bot that matched" / "Convert the {n} bots that matched" |
| A4 | Dialog title | "Convert the bots that matched?" |
| A5 | Dialog body ({what}) | "Each bot's settings move into a recipe that runs exactly as it does today. You can take any of them back with Back to before the recipe." |
| A6 | After converting | "Converted {n}. Left as they were: {skipped} (changed since the rehearsal)." |
| A7 | Refused (count or run moved) | "These bots changed since the rehearsal. Run it again first." |
| A8 | Server refusals (staff) | "Confirm how many bots this changes first." · "This now changes {n}, not {m}. Look at the plan again." · "This confirmation is for another plan. Look at the plan again." · "This plan is too old. Look at it again." · "Name the bots to convert." · "{n} of these bots didn't match in this rehearsal." · "This rehearsal is more than a day old. Run it again first." |

Removed: "Run it and convert the bots that match".

### A-limits (builder: Credits → Account limits, and a bot's Settings → AI and costs)
| Id | Where | Text |
|---|---|---|
| A9 | Server sentence, account | "This {month/quarter}'s spend is already {spent}. With a {limit} limit, this account's bots stop answering now, except crisis replies." (the brief's wording) |
| A10 | Server sentence, bot | "This month's spend is already {spent}. With a {limit} limit, this bot stops answering now, except crisis replies." |
| A11 | Dialog title | "Save a limit below what's already spent?" |
| A12 | Dialog button | "Save the limit" |

Hindi and Hinglish for A9–A12: to follow once the English is approved (the Credits screens are English-only today).

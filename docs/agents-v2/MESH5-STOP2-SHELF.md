# MESH5 Stop 2: the official shelf, made from the templates

What the first Seed puts on the shelf: 38 parts, taken from today's use-case templates and stripped. A part marked **Clinician** stays "Awaiting review", unseen by builders, until someone with the new "Clinical sign-off for shelf parts" permission signs it. Nobody holds that permission yet (decision 2).

How "needs a clinician" was decided: every part from the mental-health, medical, pharmacy or minors templates, every session (all of them are single-session interventions), and the two rules that shape how a hurting person is answered. Safety rules never go on the shelf; they stay with each bot's safety settings.

## Lists (17)

| Part | Clinician | Its own tests | Languages |
|---|---|---|---|
| Applications | – | 0 | en,hi,hi-latn |
| Appointment requests | Clinician | 0 | en,hi,hi-latn |
| Free times and Booked sessions | Clinician | 0 | en,hi,hi-latn |
| Callback requests | Clinician | 0 | en,hi,hi-latn |
| Donor enquiries | – | 0 | en,hi,hi-latn |
| Events and Registrations | – | 0 | en,hi,hi-latn |
| Support groups and Group sign-ups | Clinician | 0 | en,hi,hi-latn |
| Mental health resources | Clinician | 1 | en,hi,hi-latn |
| Partner enquiries | – | 0 | en,hi,hi-latn |
| Service locations | – | 0 | en,hi,hi-latn |
| Services | – | 0 | en,hi,hi-latn |
| Volunteer shifts and Shift bookings | – | 0 | en,hi,hi-latn |
| Support contacts | Clinician | 0 | en,hi,hi-latn |
| Questions for the team | – | 1 | en,hi,hi-latn |
| Updates | – | 0 | en,hi,hi-latn |
| Volunteer sign-ups | – | 0 | en,hi,hi-latn |
| Ways to give | – | 0 | en,hi,hi-latn |

## Sessions (9)

| Part | Clinician | Its own tests | Languages |
|---|---|---|---|
| Small steps for low mood | Clinician | 11 | en,hi,hi-latn |
| You can change | Clinician | 10 | en,hi,hi-latn |
| Be kind to yourself | Clinician | 11 | en,hi,hi-latn |
| Helping a worried child | Clinician | 11 | en,hi,hi-latn |
| Get ready for your session | Clinician | 7 | en,hi,hi-latn |
| Stress can help | Clinician | 12 | en,hi,hi-latn |
| What matters to you | Clinician | 10 | en,hi,hi-latn |
| Talking to someone | Clinician | 12 | en,hi,hi-latn |
| Feeling less lonely | Clinician | 10 | en,hi,hi-latn |

## Rules (5)

| Part | Clinician | Its own tests | Languages |
|---|---|---|---|
| One question at a time | Clinician | 0 | en,hi,hi-latn |
| Outside hours, offer a call back | Clinician | 0 | en,hi,hi-latn |
| No eligibility verdicts | – | 0 | en,hi,hi-latn |
| Only from the guides | – | 0 | en,hi,hi-latn |
| Figures only from sources | – | 0 | en,hi,hi-latn |

## Exact answers (2)

| Part | Clinician | Its own tests | Languages |
|---|---|---|---|
| Donors and volunteers: exact answers | – | 0 | en |
| Team wellbeing pulse: exact answers | Clinician | 0 | en |

## Helpers (4)

| Part | Clinician | Its own tests | Languages |
|---|---|---|---|
| Fact-checker | – | 0 | en,hi,hi-latn |
| Translator | – | 0 | en,hi,hi-latn |
| Tone polisher | – | 0 | en,hi,hi-latn |
| Summariser | – | 0 | en,hi,hi-latn |

## Left out

- `care_team` (the clinic's own staff list): it names real staff, so it can't be stripped into something another bot could use.
- Every safety rule in the templates (`readsUpset`, `never_diagnose`, hand-over and tell-staff rules). These stay per bot.

## Decided 18 Dec (recommended answers taken)

1. **Done:** most lists had no tests of their own (15 of 17). The brief wants each part to carry its before/after cases. Default: I write 3 short cases per list (asks about it, adds to it, asks for something it doesn't hold), in English, Hindi and Hinglish, before the shelf goes on. That's about 45 cases, written by hand with no model spend.
2. **Kept:** official exact answers have no answer text. The templates leave the answer to the owner. Default: the change card asks the builder to write each answer before Add (built that way now).
3. **Kept as listed:** the clinician list above. Is anything marked Clinician that shouldn't be, or the other way round? In particular, should "One question at a time" and "Outside hours, offer a call back" need a clinician? They come from the counselling template.
4. **Helpers' prompts with before/after results** come with phase 4, as the second half of this stop.

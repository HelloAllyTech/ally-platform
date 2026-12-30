# Accessibility spike: QuestionCard and SplitBuild

**Bottom line:**

- **SplitBuild:** the keyboard patterns are good (tabs, divider). There is one serious bug.
  Crossing the 1280px width remounts both panes, which loses typed text and focus. Browser zoom
  to 200% crosses that line on a normal laptop, so this hits exactly the people X6 is for.
- **QuestionCard:** it can be used from a keyboard, but a screen reader is not told what an
  option answers, focus is dropped after every answer, and nothing announces new questions or
  a failed send.

None of this is fixed here. No app code was changed.

**Components:**

- `ally-web/apps/ally-admin-dashboard/src/components/agent-chat/QuestionCard.tsx`, the shared card
  used by Builder, Course Copilot and the roleplay interview, which P4 and P5 reuse.
- `ally-web/apps/ally-admin-dashboard/src/components/good-bots/SplitBuild.tsx` with `split.css`, the
  two-pane layout used by `pages/Onboarding/create/BuildScreen.tsx`, which P6 generalises.

**Method:**

- A code read.
- A Vitest and jsdom probe that renders both components, drives them by keyboard and events, and
  runs axe-core: [`spikes/a11y/a11y-probe.test.tsx`](spikes/a11y/a11y-probe.test.tsx).
  [`run_probe.sh`](spikes/a11y/run_probe.sh) copies the probe into the app for one run and
  deletes it. Output: [`probe.out.txt`](spikes/a11y/probe.out.txt).
- axe found **0 violations** in all three renders (single-select card, wide split, narrow split).
  That is expected: every finding below is about behaviour (focus, announcements, state), which
  axe cannot see.

**Not done:** a real screen-reader pass (VoiceOver or NVDA), a pass in a real browser at 200%
zoom, and colour contrast (axe contrast is unreliable in jsdom and was turned off). These belong
in P5 and P6's done-when, per X6.

## SplitBuild

| # | Finding | Evidence | Fix needed | Severity |
|---|---|---|---|---|
| S1 | **Crossing 1280px remounts both panes.** The wide branch and the tab branch return different element trees, so React unmounts and remounts `build` and `test`. Unsaved typing, a streaming chat's local state, scroll position and focus are lost. The comment says "Both slots stay mounted either way", which holds within a mode but not across a switch. A 1440px laptop at 200% zoom is 720 CSS px, which is below 1280 | Probe: same node after switch `false`, value kept `false`, focus kept `false` | Keep one tree. Render both panes in the same parent in both modes, and switch with CSS and the `hidden` attribute (the tab list is just extra chrome). Or hoist state out of the panes. Add a regression test that types, crosses the width and checks the value and focus | **High** (blocks X6 "readable at 200% zoom" and C9 "your typing is never overwritten") |
| S2 | In wide mode the panes are anonymous `div`s with no `region` name and no heading, so a screen-reader user cannot jump between Build and Test | Probe: 0 regions | `role="region"` with `aria-label={labels.build}` and `{labels.test}`, or a visually hidden heading per pane. The labels already exist | Medium |
| S3 | The divider has the window-splitter role and works by keyboard (arrows ±2, Shift ±10, Home and End), but it has no `aria-controls` and no `aria-valuetext`. A screen reader hears a bare "52" | Probe: `aria-controls=null`, `aria-valuetext=null`, ArrowRight gives 52 | `aria-controls` pointing at the build pane's id, and `aria-valuetext` such as "Build area 52 percent" | Low |
| S4 | The divider is invisible until hover (transparent `::after`). Keyboard users get the focus outline, but nothing shows that the panes can be resized | `split.css` `.ally-split__divider::after { background: transparent }` | A visible 1px grip at rest, with a stronger one on hover and focus | Low |
| S5 | Tabs mode follows the tabs pattern correctly: roving `tabIndex`, arrows, Home and End, `aria-selected`, `aria-controls`, and panels kept mounted with `hidden` | Probe: arrow moves focus and selection | None. The tabpanel has no `tabIndex=0`, which APG suggests when a panel starts with non-focusable content. Optional | OK |
| S6 | The selected tab is shown by an inverted fill (ink background) as well as `aria-selected`. It is not colour alone, because the fill is a large contrast change, but check it in dark theme and Windows high-contrast mode | `split.css` | Check in P6 | Check |
| S7 | Reduced motion: the only transition is on the divider hover and is turned off under `prefers-reduced-motion`. Dragging moves no animated element | `split.css` media query | None | OK |
| S8 | A pointer drag has no touch alternative other than the keyboard. Below 1280 the drag disappears anyway (tabs) | Code | None for P6. A three-pane layout needs the same keyboard model on each divider | OK |

## QuestionCard

| # | Finding | Evidence | Fix needed | Severity |
|---|---|---|---|---|
| Q1 | **Options are not tied to the question.** The prompt is a plain `<p>` and the option buttons are loose `<button>`s. A screen-reader user tabbing into the options hears "Adults Recommended 18 and over, button" with no question | Probe: 0 groups named by the question. First option's name "AdultsRecommended18 and over" | Give the prompt an `id`. Wrap the options in `role="group"` (or `radiogroup` with radio semantics) with `aria-labelledby` set to the prompt. Move the description to `aria-describedby` so the name stays the label plus "Recommended" | **High** for B1 |
| Q2 | **Focus is dropped after answering.** The clicked button unmounts when the card locks, so focus falls to `<body>`. A keyboard user has to Tab from the top of the page | Probe: focus after answer `BODY` | After locking, move focus to the locked summary (`tabIndex=-1`), or to the next question when it arrives. In the full-screen interview, the next card's prompt takes focus | **High** for the keyboard-only interview |
| Q3 | **New questions and replies are not announced.** There is no `aria-live` in the card, and none in the agent-chat feed (Course Copilot and Builder sessions have no live region). Onboarding's `DraftTestPane` does have one, so the pattern exists in the codebase | Probe: 0 live regions. A code search finds `aria-live` only under `pages/Onboarding` | One polite live region per conversation that announces each finished agent reply and each new question **once** ("Question 3 of 5: …"), not each streamed token | **High** (X6 "announce new replies once") |
| Q4 | **Free text is named by its placeholder.** The `TextArea` uses `hideLabel` with `labelText` set to the placeholder, so its name is "Your answer…", not the question | Probe: label "Your answer…" | Name it from the prompt (`aria-labelledby` set to the prompt id), and keep the placeholder as a hint | Medium |
| Q5 | **Autofocus only lands when the first option is Recommended.** Otherwise focus stays where it was. In a copilot *pane* beside a form, the autofocus can pull focus away from a field the author is typing in | Code line 382. Probe: autofocus on recommended `true` | Make focus explicit with a prop: `focusOnMount` true only in the full-screen interview, and never in pane mode. Focus the prompt, not an option, so the question is read first | Medium (conflicts with C9 in pane mode) |
| Q6 | **A refused send re-opens the card with no message.** `submit` unlocks the card when `onAnswer` resolves `false`, but the card renders no error text and no role alert | Code lines 133–137. The probe saw one `role=alert` in the document after the refusal, which was not traced to the card. The card's code has no alert | An inline "Not sent. Try again." with `role="alert"`, and focus returned to the option that was chosen | Medium |
| Q7 | **Disabled options vanish from the tab order with no reason.** The native `disabled` attribute is used while a turn streams | Probe: `disabled=true`, no describedby | `aria-disabled="true"` plus a visually hidden "Waiting for the reply" hint, so a keyboard user still finds the options | Low |
| Q8 | **Compact mode hides the full description from sighted keyboard users.** It is clamped to one line with the full text only in `title` on hover. Screen readers still get it (the clamp is visual) | Code lines 402–408 | Show the full description on `:focus-visible` as well as on hover, or expand it under the focused option | Low |
| Q9 | **Multi-select count changes silently.** "2 selected" updates with no announcement | Code lines 268–273 | `aria-live="polite"` on the count | Low |
| Q10 | Enter submits and Shift+Enter adds a new line, with no hint | Code lines 312–316 | A visible hint under the box, also used as `aria-describedby` | Low |
| Q11 | Recommended is marked with text ("Recommended") as well as border colour, so it is not colour alone. Answered state uses the "Answered" tag text plus the summary | Code | None | OK |
| Q12 | Reduced motion: only `transition-colors` on hover. There is no motion to reduce | Code | None. P5's full-screen card transitions must check `prefers-reduced-motion` (the `motion/builderMotion.ts` helpers already do) | OK |

## Fixes list for "before the new screens use them" (P4, P5, P6)

Must fix before P5 (the interview) builds on the card: **Q1, Q2, Q3, Q4, Q5**.
Must fix before P6 generalises the split: **S1, S2**.
Fold into the same PRs: S3, S4, Q6, Q7, Q8, Q9, Q10.
Each fix needs a Vitest test, which the probe file can seed, plus the manual screen-reader and
200%-zoom pass that X6 puts in every screen phase's done-when.

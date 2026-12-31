# One Ally design system: decisions so far

Status: Phase 1 (design), in progress. Mobile is out of scope. Applies to every web surface:
admin, Good Bots, helpline, visitor and staff screens. Decided by the product owner, one question at a time.

| Area | Decision |
|---|---|
| Look | A new look from scratch, one language for all web surfaces |
| Personality | Warm editorial: calm, human, serif-led |
| Good Bots | A **look** of the one system, not a second system: `data-look="good-bots"` on a screen root re-points colour (ivory, slate ink, one clay accent), type (Newsreader) and a few shapes (square boxes, ink primary button, sunken segmented track). The old app-local set `components/v2` is deleted (V6). Values: `docs/good-bots-design/README.md`; rules: `docs/good-bots-design/design-system.md` |
| Typeface | One serif family everywhere: Source Serif 4 (optical sizes, tabular figures) |
| Mono | Source Code Pro, for IDs, code and token values only |
| Other scripts | Hindi (Devanagari) and other Indian languages: a matching Noto Serif fallback chosen once in the system, loaded only when needed |
| Page background | Warm off-white paper, with pure-white raised cards |
| Accent | One accent: Ally logo blue `#264D8E` (8.9:1 on white). Tint ramp for hover, selected and dark mode is derived from it |
| Corners | None: square corners everywhere, tags, dots and avatars included (owner change, 2026-12-20; all four radius tokens are 0px) |
| Depth | Hairline warm-grey borders; shadow only on floating layers (menus, popovers, dialogs) |
| Density | Two densities from one system: comfortable (40px controls, 16px body) and compact (32px, 14px) for data-heavy admin tables (owner decision: compact everywhere in admin, so every admin screen and the Design System tab open compact; learner, visitor and helpline screens stay comfortable); 44px touch targets on phones |
| Dark mode | Yes, light and dark, user-selectable; every token has a paired value |
| Icons | Lucide, one set only |
| Foundation | Radix primitives styled once from our tokens (replaces Carbon React and ui-shared styling) |
| Motion | Rich but subtle: liquid transitions, micro-interactions, feedback that makes the surface feel alive. Always disabled or reduced under the user's reduce-motion setting |

## Foundations (approved 2026-12-19 from the preview artifact)
Type scale (display 40, h1 32, h2 24, h3 20, h4 16, body 16/26 or 14/22 compact, label 14, caption 12),
4px spacing scale, warm neutral ramp, status colours, motion tokens (90-520ms, liquid and spring
easings). Contrast checked: text 4.5:1+, control borders 3:1+ in both themes.

## Components decided so far
| Component | Decision |
|---|---|
| Button | Primary, Secondary, Ghost, Danger and Link variants; three sizes (compact, comfortable, large) plus icon-only |
| Button loading | Progress fill inside the button (determinate when the duration is known, an indeterminate liquid sweep otherwise); ignores clicks while running; disabled buttons stay readable with a reason on hover |
| Fields | Label above, helper and error below; error has an icon and text, never colour alone; required marked in words |
| Validation | While typing (owner's choice). Rule to keep it kind: never on an untouched field, clear the moment the value is valid, and submit focuses the first error |
| Select | Select under 8 options, searchable Combobox at 8 or more; multi-select shows removable tags |
| Table | Hairline rows (no zebra), sticky sunken header, compact density by default, numbers right-aligned in tabular figures, accent hover and selected tints, pagination |
| Overlays | Centred dialog for confirmations; right-hand side panel for create and edit |
| Feedback | Toast for quick confirmations (about 5s, undo where possible), inline notice next to the thing, banner for system-wide issues; errors never auto-dismiss |
| Navigation | Left sidebar on desktop; top app bar with menu drawer on phone; tabs within a page, breadcrumbs for depth |
| Loading and empty | Liquid skeletons for page and list loads, spinners only inside buttons; empty states are a headline, one sentence and one primary action, no illustrations |

| Choice controls | Accent fill with a spring check (the tick draws itself); round radios with a growing dot; liquid-thumb toggles for settings that apply immediately. Plus a large selectable card style for important choices (role, plan) |
| Tabs | Underline tabs with an accent indicator that glides between tabs; a separate pill-style segmented control for 2-4 short options; overflow scrolls with fade edges, never wraps |
| Tooltip and help | Short dark tooltip on hover and keyboard focus; a "?" icon opens a popover for longer help (works by tap on phones); never essential information in a tooltip |
| Tags and avatars | Soft pill tags (tinted background, darker status text, always a text label); round count badges in the accent; round avatars with photo or initials fallback at 24, 32 and 40px |
| Charts | Quiet editorial: hairline gridlines, serif labels, direct labels, one accent main series plus a small colour-blind-safe set from the tokens; every chart has a text summary and a data-table toggle; one shared chart library |
| Cards | White surface, 1px hairline, square corners; clickable cards gain an accent border and a 2px lift on hover; static cards never move; padding 20px comfortable, 12px compact |
| Menus, pickers, upload | Radix menus with icons, dividers and a separated red Delete; a typeable date field with a calendar popover and a time field; a drag-and-drop upload zone with progress fill, retry and file limits in words |

| Chat | Editorial: the person's messages in a soft accent-tinted bubble on the right; assistant replies as plain serif text with numbered citations and source chips; streaming text fades in word by word; quiet three-dot thinking indicator; bordered composer with a primary Send |
| Rich text | Reading column about 68 characters in serif; type-scale headings; blockquote with a hairline rule; accent callouts (Note, Warning, Tip, always with a text label); code on a sunken surface in Source Code Pro with a Copy button; ghost-icon editor toolbar |
| Voice, audio, video | Dark immersive call room in both themes, built as a named `immersive` token set inside the system (not an exception); speaking shown by a pulsing ring and a text label; round icon controls with visible labels; End call as a separate danger button; audio player with a waveform that fills and a synced transcript |
| Dashboard | Page header (breadcrumb, serif title, one-line description, primary action right), sticky filter bar, tile grid with one hero number in tabular figures, a trend and a sparkline; numbers count up on load |

## Still to settle (I propose defaults in the previews)
Accordion, pagination and breadcrumbs are proposed defaults, not yet reviewed. Screen templates (list, detail, form, sign-in) after the components are signed off.

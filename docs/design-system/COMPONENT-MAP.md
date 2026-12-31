# Component map: today's components to the one design system

Every existing component folder in `ally-admin-dashboard`, `ally-helpline-dashboard` and
`libs/ui-shared` maps to one system component below. A component with no row here has no future:
it is deleted when its screens migrate. "Preview" names the card in the design system page.

| System component (preview) | Replaces (admin, helpline, ui-shared) |
|---|---|
| Button | button, add-item-button, enhance-button, autofill-button, tab-button, toggle-button-group, button-group, google-sign-in-button |
| Field (text, textarea, slider, time) | input, input-field, text-field, textarea-with-dropdown, credit-field, slider-field, time-input, form-label, custom-field-group, character-count, auto-expandable-textarea |
| Select and Combobox | dropdown, dropdown-field, custom-dropdown, custom-dropdown-field, dropdownwithtag, voice-dropdown, user-option-dropdown, org-picker, language-selector, evaluator/prompt pickers, tag-selector, filler-tag-picker |
| Choice controls | toggle-switch, toggle, radio-button-group, entity-toggle-card, toggle-section |
| Tabs and segmented control | tabs, tab-button |
| Tooltip and help popover | app-tooltip, tooltip, helper-tag, option-selection-popover |
| Tags and avatars | badge, chip, chip-group, tag-group, tag-list, status-badge, badges-tab, avatar, agent-avatar |
| Card | resource-card, profile-card, feed-card, thread-card, scenario-details-card, continue-learning-card, next-challenge-card |
| Table (hairline rows) | generic-table, entity-table, editable-table, data-list, notion-table, event-map-table, Simulation-event-map-table |
| Overlays (dialog, side panel) | confirm-dialog, confirmation-dialog, confirmation-popover, action-dialog, action-confirmation-popup, delete-popup, popup-wrapper, options-popup, drawer, every *-side-panel, simulation-selection-modal, login-dialog, credit-info-dialog |
| Feedback (toast, notice, banner) | info-banner, translation-progress-toast, report-upload-progress-dialog, publish-blockers, access-denied |
| Navigation (sidebar, breadcrumbs, tabs) | sidebar, nav-sidebar, header, toolbar, list-pagination, pagination, vertical-stepper |
| App header (top bar, profile menu, theme switch) | header, color-mode-toggle, notification-bell, user-info, profile-settings |
| Command palette | command-palette, search-header, search-resources, resource-search, resource-search-bar |
| Loading and empty | skeleton-loader, simulation-skeleton, empty-state, fallback-ui, error-boundary, infinite-scroll |
| Progress (stepper, linear, circular, meter, autosave) | circular-progress, custom-circular-progress, overall-score-meter, vertical-stepper, autosave-indicator, save-status, progress-video |
| Date, time and one-time code | date-time-pickers, time-input, otp |
| Filtering and bulk actions | filter-list, filters, bulk-action-bar |
| Gamification | streak-pill, practice-streak-heatmap, level-indicator, xp-level-card, achievements-card, achievement-item, achievement-badge-modal, leaderboard-list |
| Community (comments, reactions, rating, notifications) | comment-card, comment-thread, comment-addition-dialog, review-comments-sidepanel, reaction-modal, reaction-selector, star-rating, session-rating-trigger, notification-badge, notification-feed, emoji-picker, native-emoji |
| Media cards, carousel, reorder list, checklist | carousel, scenario-card, pathway-scenario-card, pathway-list, track-visuals, image-library, image-studio, icon-uploader, image-upload, draggable-area, checklist |
| Records (key-value, timeline, log viewer, board) | log-viewer, reminders, memories, roadmap board, ActivityLog |
| Chat | agent-chat, assistant-copilot, agent-builder-copilot, course-copilot, ally-guide, context-citation, transcript-listing, transcription, selectable-text |
| Rich text and code | rich-text-editor, rich-text-renderer, markdown, custom-markdown, blog-post-preview, prdExport |
| Call room and audio | audio-transcript-player, roleplay-lab-call, comfort-audio-settings, comfort-audio-dropdown, description-narration, character-interview, roleplay-interview |
| Dashboard (header, filter bar, stat tiles) | analytics, charts, overall-score-meter, credits-display, page headers on every screen |
| Chart (bar, line, area, column, combo, scatter, donut) | charts (Carbon Charts and any other chart code) |
| Templates (list, detail, form, sign-in) | every page layout; LandingPages and Login screens |
| Upload | file-upload, report-upload, icon-uploader |

## Added to the library while screens moved
These exist because real screens needed them; each has an example in the admin Design System tab.
- **MultiCombobox**: pick several options from a long list (tags, languages).
- **Table parts** (`TableParts`): header, row, cell and sort pieces for custom tables; **Spinner** with an optional visible label.
- **Dialog and SidePanel sizes** `sm`, `md`, `lg`; SidePanel opens on the right (or the left, see `side`).
- **Button `fullWidth`**, and **Tooltip** whose label can be rich content (a list, a link, a short paragraph).
- **TabStrip**: a tab row without panels, for screens that switch content themselves.
- **Charts**: line, area, column (simple, grouped, stacked, horizontal), combo (bars, lines and areas, with an optional second value axis), scatter and donut, drawn with Recharts on their own import path, `@ally-ui-mono/design-system/charts`, so only screens with a chart load the charting library. Colours are the eight `--ds-chart-*` tokens (light and dark) or a meaning (accent, success, warning, danger, muted). Each chart is a named image with a hidden table of its numbers, respects reduced motion, leaves a gap where a value is missing, and starts the value axis at zero unless given `yDomain`. Also `yTicks`, `thresholds`, `yRightTitle`/`yRightTicks`, and `hideTitle` for a chart whose card already shows the title.
- **Dialog and SidePanel `closeLabel`**: the accessible name of the close button, for screens not in English.
- **Popover**: a small panel that opens from a control and holds interactive content (the Tooltip is for text only); **HelpPopover** is the "?" version.
- **Link**: a real anchor for running text (accent, underlined, focus ring); `target="_blank"` always gets `rel="noopener noreferrer"`, and `newTabLabel` tells a screen reader.
- **FullScreenOverlay**: fills the screen with only its content (no title bar, padding or close button) for content that draws its own controls; Escape closes it and a hidden `title` names it.
- **Table pinned columns**: `pin="first"|"second"` on TableHeader/TableCell keeps the first columns in view while a `wide` TableFrame scrolls sideways (the second pins from `md` up only); `changed` on a TableCell marks an unsaved edit.
- **Table for long, page-scrolled lists**: `pageScroll` on the frame lets the page scroll the rows so the sticky header sticks to the page; `width="fill"` gives a column the leftover width (cells truncate); a row can be `current` (keyboard cursor) and `mouseOnly` (click shortcut with no focus stop, for rows whose own button does the same for the keyboard).
- **SidePanel `side`**: opens on the right by default; `side="left"` is for navigation (a tree or menu on a narrow screen).
- **ColorModeToggle and `useColorMode`**: the one light/dark switch for every app (moon in light, sun in dark). `initColorMode()` runs before first render; first-time visitors get light, the choice is remembered per browser under `ally-color-mode` (the admin's older key is still read). Dark values live in the library tokens (`html.dark` / `[data-theme="dark"]`).
- **Switch `hideLabel`**: keeps the label for screen readers only, for a switch whose meaning is clear from the row it sits in.
- **Combobox `onQueryChange`**: for lists too long to load whole; it reports what is typed and shows the options as the server returned them (keep the chosen option in `options`).
- **TableRow `dimmed`**: shows an inactive or archived record at reduced emphasis.
- **Icons**: `lucide-react` everywhere; the admin's `src/components/icons` module wraps it with the old size/width/height props.

## Carbon-shaped chart adapter
The ~260 existing chart call sites keep their Carbon-shaped `data` and `options`; the adapter (`libs/ui-shared/src/lib/carbon-chart-adapter`, imported by path, never through the ui-shared barrel) turns them into the library charts above. It holds no colours: each app registers its own named palette once (`registerChartColours`). Known losses: custom tooltip HTML on three charts (learner skill slices, perception calibration, foundational-skills competence), the Carbon toolbar and zoom, and value formatters.

## Not in the system on purpose
- `box-breathing`, `timer`, `shiny-text`, `phone preview`: product-specific illustrations or exercises built from system tokens and motion, not new components.
- Good Bots wordmark and brand marks: brand assets, not components.
- `v2/*` (the old app-local Good Bots set), `components/button`, `components/input`: removed. Good Bots is now a look of the library (`data-look="good-bots"`); each old v2 control maps to a library component (table in `libs/design-system/README.md`), and the few screen-specific pieces (setup steps, split build, cards) are feature components built from library parts next to their screen.

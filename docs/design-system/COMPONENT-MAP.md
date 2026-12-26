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
| Chart | charts (Carbon Charts and any other chart code) |
| Templates (list, detail, form, sign-in) | every page layout; LandingPages and Login screens |
| Upload | file-upload, report-upload, icon-uploader |

## Added to the library while screens moved
These exist because real screens needed them; each has an example in the admin Design System tab.
- **MultiCombobox**: pick several options from a long list (tags, languages).
- **Table parts** (`TableParts`): header, row, cell and sort pieces for custom tables; **Spinner** with an optional visible label.
- **Dialog and SidePanel sizes** `sm`, `md`, `lg`; SidePanel opens on the right only.
- **Button `fullWidth`**, and **Tooltip** whose label can be rich content (a list, a link, a short paragraph).
- **TabStrip**: a tab row without panels, for screens that switch content themselves.
- **Icons**: `lucide-react` everywhere; the admin's `src/components/icons` module wraps it with the old size/width/height props.

## Not in the system on purpose
- `box-breathing`, `timer`, `shiny-text`, `phone preview`: product-specific illustrations or exercises built from system tokens and motion, not new components.
- Good Bots wordmark and brand marks: brand assets, not components.
- `v2/*` (Good Bots set), `components/button`, `components/input`: removed once their screens migrate.

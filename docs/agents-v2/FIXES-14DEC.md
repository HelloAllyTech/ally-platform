# Fixes from the 14 Dec end-to-end test

One row per fix, each its own commit on master (`[FIX-14DEC] …`). Issue codes (P = problem,
UI = UI audit) are from the 14 Dec test report. Screenshots are kept outside the repo, because
they show test accounts; the file names below are in `fixes-14dec-shots/` on the tester's machine,
at 1440 px and 390 px wide.

| # | Issue | Cause | Fix | Files | Commit | How tested | Before / after |
|---|-------|-------|-----|-------|--------|------------|----------------|
| 1 | P5, UI1: the Inbox was unreadable. On a wide screen it was squeezed between the Copilot and the preview, one word per line, and with the form hidden it didn't show at all. On a phone the "What your good bot remembers" link fell off the right edge. | The bot page's split layout put every section except Edit into the form's slot of the Copilot workspace, a third of the width. The Inbox has three columns of its own. In the chat's header (a flex column that wrapped), the memory link's `flex-basis: 100%` pushed it into a second column off-screen. Its sticky header stuck 16 px below the top, so messages showed above it. | The Inbox leaves the split and gets the page beside the menu. The chat header no longer wraps into columns, and it sticks to the very top of the pane. | `AssistantHome.tsx`, `Inbox/inbox.css`, `__tests__/shell.test.tsx` | see `git log --grep "FIX-14DEC] Inbox"` | New shell test (fails without the fix). Admin AssistantHome, Inbox, workspace and ratchet suites: 1836 pass. tsc, eslint and prettier are clean. Browser: Brahmaputra bot, chat with a risk visitor, at 1440 and 390. | `before-01-inbox-{1440,390}.png` / `after-01-inbox-{1440,390}.png` |

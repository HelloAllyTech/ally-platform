# Chunk PL1 — The parts layout: "a bot is a set of parts" (17 Dec 2026)

> Brief for Claude Code. This finishes FX15's F8 item 6, which shipped as two columns (Preview beside the Copilot, "Show settings" swapping the right column). Read `chunk-fx15.md` §F8 (the picture and the rules), `CHUNK-FX15-NOTES.md` (what shipped, and why), `chunk-mesh3.md` ("On screen"), `chunk-mesh4.md` and your MESH4 section → part map, then this file.
> Tag commits `[PL1]`. Keep everything FX15 F8 got right: one input box, newest at the bottom, what a turn saved before its next question, the type scale, the sticky template actions, the checklist's "Next: …".

## 1. The outcome

```
┌ Bot name ─────────────────────────────── 12 left to do ┐
│ Parts                │  <the open part>                  │
│ ● Knowledge    ✓     │  its content and its controls     │
│ ● Instructions ✓     │  AI and cost for this part        │
│ ● Lists (3)    !     │                                   │
│ ● Sessions (2)       │  Copilot, docked to the part:     │
│ ● Safety      🔒     │  "Next: add your volunteer        │
│ ● Languages          │   shifts. Want me to start?" [Yes]│
│ ● Channels           │                                   │
│ ● People             │                                   │
│ Preview ▸ Try it     │                                   │
└──────────────────────┴───────────────────────────────────┘
```

- **Left: the part list.** Today's sections grouped as the bot document's parts: knowledge, instructions, lists, sessions/flows, safety, languages, channels, people. Each shows ✓ done, ! needs something, or nothing. **This list is "N left to do"**: merge the checklist rail into it rather than keeping both; the header count opens it on a phone.
- **Right: the open part**, wide, built as **one component with named slots**: `content` (today's section screen), `ai-and-cost` (MESH3's block, with MESH4's "Undo to last published" in its header), `copilot` (the Copilot, docked).
- **The Copilot knows the open part.** Use the same section → part map as MESH4, from one place, so the Copilot's scope and the layout can't disagree.
- **Preview / Try it** opens as a panel or tab, never a squeezed column.
- **Settings** keeps only what is bot-wide: privacy level, default model, limits and budgets, channels admin. A part's own AI and cost moves into that part. "Show settings" goes away as a swap of the Copilot column.
- Two columns at most. No column under 420 px; below that, stack (phone: part list → open part → Copilot). Check at 1440, 1024 and 390.
- Every saved card in the Copilot links to the part where it lives and opens it.
- Leave room in the part list for MESH5's "+ Add from shelf" (a slot, hidden until then).

## 2. Stops

1. **Mockups first:** 1440 and 390 for Knowledge open, a list open, the Copilot asking a question, and Safety open, beside today's screenshots. Post them, then carry on building while Shehbaz answers.
2. Any new or changed builder text, in `TEXTS-PL1.md` first.

## 3. Tests

- The slot contract written in `CHUNK-PL1-NOTES.md`, with a component test per slot.
- The Playwright donors run from template to "All done" at 1440, 1024 and 390, no worse than FX15's last runs (no stall, no repeated question, no re-paste, no raw error), screenshots before and after.
- Every part opens from the list, from a saved card's link and from the Copilot; the ✓ / ! marks match the "left to do" count.
- The vitest suites for the builder, lint, typecheck, colour-literal check on changed files.

## 4. Done when

- [ ] Mockups and texts approved
- [ ] The layout built, Settings slimmed to bot-wide items, the checklist merged into the part list
- [ ] `CHUNK-PL1-NOTES.md` (slot contract, section → part map, before/after screenshots paths); its own PR opened with `gh`, CI green. **Never merge.**

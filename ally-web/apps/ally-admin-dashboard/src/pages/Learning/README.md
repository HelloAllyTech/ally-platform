# Learning

One home for building and running courses and roleplays (`/learning/<section>?view=<view>`), behind the
`learning_hub` switch while it is trialled. It is built on the shared admin hub
(`src/components/admin-hub/AdminHub.tsx`), the same shell as Assistants admin.

| Section   | Views (existing screens, embedded)            |
| --------- | --------------------------------------------- |
| Overview  | Live Course Copilot cards, a shortcut per job |
| Courses   | Courses, Course Copilot, Tracks (old)         |
| Roleplays | Roleplays, Cases, Events                      |
| Library   | Characters, Competencies, Component Library   |
| Learners  | Roleplay logs, Debriefs, Badges               |

## Access

Learning never grants or removes access. Each view names its screen's sidebar item (`screen` in
`sections.tsx`) and opens only when `deriveNavigationItems` would show that item; a section with no
view left is hidden, and a direct link to it goes to Overview. The Learning item itself needs the
switch and at least one of those screens (`getLearningScreenIds` in `utils/navigation.ts`).

## Adding to it

A new screen: give it an `embedded` prop that drops its page title, add a panel to
`panels/embedded.tsx`, a view (with its `screen`) to `sections.tsx`, its wording to `copy.ts`, and
its sidebar id to `getLearningScreenIds`.

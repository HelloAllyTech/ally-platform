import type { LibraryTemplate } from './library-templates';
import {
  servedLibraryTemplateById,
  servedLibraryTemplates,
} from './library-session-templates';

/**
 * FX17 B4 (T16-3, T17-9): the one answer to "which template does this pick start from". Every
 * gallery card, the "What you get" sheet and "Use this template" name a use-case (base) id; the
 * library template built on it carries what a new bot needs on top (its greeting, rules,
 * documents and `aboutChildren`). A library id is itself; a base id is the library template built on
 * it. Null for the bases with no library version (supporters, training, updates, mh_directory,
 * care_team): those install as themselves, which is all there is.
 */
export function libraryVersionOf(id: string): LibraryTemplate | null {
  return (
    servedLibraryTemplateById(id) ??
    servedLibraryTemplates().find((t) => t.base === id) ??
    null
  );
}

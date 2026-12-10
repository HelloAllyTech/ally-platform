/**
 * Product updates in the Hub (chunk 10k, board HubUpdates). The edit form, the status strip, the
 * merges and the automation's facts reuse the old page's words (`en.productUpdates`); these are the
 * words only the Hub's list and pages have.
 */
export const updatesCopy = {
  heading: "Product updates",
  field: "Which updates",
  placeholder: "Type to search titles and notes",
  hint: "Pick a list, or type to search it.",
  noViewMatch: "No list by that name. Press Enter to search for it.",
  views: {
    all: "All updates",
    live: "Live",
    waiting: "Waiting on release",
  } as Record<"all" | "live" | "waiting", string>,
  searchingIn: (view: string) => `in ${view}`,
  filters: {
    button: "Filters",
    on: (n: number) => (n === 1 ? "Filters, 1 on" : `Filters, ${n} on`),
    title: "Filter updates",
    clear: "Clear",
    audience: "Audience",
    surface: "Surface",
    kind: "Kind",
    any: "Any",
    showHidden: "Show hidden",
    showHiddenHint: "Updates hidden from the public changelog",
  },
  chips: {
    live: "Live",
    waiting: "Waiting",
    edited: "Edited",
    hidden: "Hidden",
  },
  editedTitle: "Edited by a person: the automation won't rewrite those fields",
  loadMore: "Load more",
  failed: "Couldn't load the updates.",
  retry: "Retry",
  empty: "No product updates yet. They appear after the automation's next run.",
  emptyFiltered: "No updates match.",
  clearFilters: "Clear filters",
  noMatch: (q: string) => `No updates match “${q}”.`,
  pick: "Pick an update on the left to read or correct it.",
  notOpen:
    "Product updates aren't open to you. They need the Product updates toggle and blog editing.",
  notFound: "That update isn't here. It may have been merged into another one.",
  loadFailed: "Couldn't load this update.",
  back: "‹ Updates",
  dailyEmail: "Daily email",
  dailyEmailClose: "Close",
  sections: {
    update: "Product update",
    merges: "Merges",
    automation: "From the automation",
    linked: "Linked",
  },
  lockNote: "A field you edit is never rewritten by the automation.",
  save: "Save",
  saving: "Saving…",
  cancel: "Cancel",
};

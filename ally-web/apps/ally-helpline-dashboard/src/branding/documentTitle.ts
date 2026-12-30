/**
 * The browser tab title, "<Page> · <Brand>". The page part comes from the route (RouteTitle) and
 * the brand from the organization's branding (applyBranding); either may change first, so both
 * write through here and neither wipes the other.
 */
export const DEFAULT_DOCUMENT_TITLE = "Ally";

let pageName = "";
let brandName = DEFAULT_DOCUMENT_TITLE;

const write = () => {
  document.title = pageName ? `${pageName} · ${brandName}` : brandName;
};

export const setTitleBrand = (name: string) => {
  brandName = name || DEFAULT_DOCUMENT_TITLE;
  write();
};

/** An empty name leaves just the brand. */
export const setTitlePage = (name: string) => {
  // Nothing to take back: don't overwrite a title a public page has set for itself.
  if (!name && !pageName) return;
  pageName = name;
  write();
};

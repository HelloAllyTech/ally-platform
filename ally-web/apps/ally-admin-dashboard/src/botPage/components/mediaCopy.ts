/**
 * MM1: the words around a file under a reply (TEXTS-MM1 §4, approved; Hindi is the draft). They
 * live with the viewer, in its own chunk, so the page's first download stays within budget.
 * `{size}` comes worded from ally-be.
 */
export const MEDIA_COPY = {
  en: {
    enlarge: "Open the photo larger",
    close: "Close",
    pdf: "PDF",
    open: "Open",
    pdfLabel: "{title}, PDF, {size}. Open",
    gone: "This file is no longer available here.",
    failed: "Couldn't load this file. Try again",
  },
  hi: {
    enlarge: "फ़ोटो बड़ा करके देखें",
    close: "बंद करें",
    pdf: "PDF",
    open: "खोलें",
    pdfLabel: "{title}, PDF, {size}. खोलें",
    gone: "यह फ़ाइल अब यहाँ उपलब्ध नहीं है।",
    failed: "यह फ़ाइल लोड नहीं हो सकी। फिर से कोशिश करें",
  },
};

export type MediaCopy = (typeof MEDIA_COPY)["en"];

import { Bookmark } from "lucide-react";

import { useBookUi } from "../BookContext";
import { COPY } from "../copy";
import { bookmarksOf, MAX_BOOKMARKS } from "../state/bookLocalState";
import { useBookState } from "../state/BookStateContext";

const S = COPY.save;

/** Save / Saved for a chapter: a toggle button (aria-pressed) with the word beside the icon. */
export const SaveButton = ({
  chapterId,
  className = "book-topbtn",
}: {
  chapterId: string;
  className?: string;
}) => {
  const ui = useBookUi();
  const { state, dispatch } = useBookState();
  const saved = bookmarksOf(state).includes(chapterId);
  return (
    <button
      type="button"
      className={className}
      aria-pressed={saved}
      aria-label={saved ? S.unsaveLabel : S.saveLabel}
      title={saved ? S.unsaveLabel : S.saveLabel}
      onClick={() => {
        if (!saved && bookmarksOf(state).length >= MAX_BOOKMARKS) {
          ui.announce(S.limit);
          return;
        }
        dispatch({ type: "toggleBookmark", chapterId, on: !saved });
        ui.announce(saved ? S.removedAnnounce : S.addedAnnounce);
      }}
    >
      <Bookmark aria-hidden="true" size={18} fill={saved ? "currentColor" : "none"} />
      <span className="book-topbtn__label">{saved ? S.saved : S.save}</span>
    </button>
  );
};

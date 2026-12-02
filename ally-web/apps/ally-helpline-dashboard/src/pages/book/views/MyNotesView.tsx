import { useState } from "react";

import { Link } from "react-router-dom";

import { PersonalPage } from "./PersonalPage";
import { useBookData, useBookUi } from "../BookContext";
import { NoteCard } from "../components/annotations/NoteCard";
import { NoteEditor } from "../components/annotations/NoteEditor";
import { COPY } from "../copy";
import { bookHref } from "../model/format";
import { sectionOf } from "../model/tree";
import { type LocalNote, notesOf } from "../state/bookLocalState";
import { useBookState } from "../state/BookStateContext";

const N = COPY.notes;

/**
 * My notes (PLAN §9.11): every highlight and note across the handbook, grouped by
 * chapter in reading order. Each links to its place in the chapter. Notes whose
 * chapter is no longer available are never dropped — they are listed last.
 */
export const MyNotesView = () => {
  const { slug, nav } = useBookData();
  const ui = useBookUi();
  const { state, dispatch } = useBookState();
  const [editing, setEditing] = useState<LocalNote | null>(null);
  const notes = notesOf(state);

  const order = new Map((nav?.chapters ?? []).map((c, i) => [c.id, i]));
  const byChapter = new Map<string, LocalNote[]>();
  for (const n of notes) byChapter.set(n.chapterId, [...(byChapter.get(n.chapterId) ?? []), n]);
  const known = [...byChapter.keys()]
    .filter(id => order.has(id))
    .sort((a, b) => order.get(a)! - order.get(b)!);
  const gone = [...byChapter.keys()].filter(id => nav && !order.has(id));

  const renderList = (list: LocalNote[], chapterPath?: string) => (
    <ul className="book-notelist ph-no-capture">
      {list
        .slice()
        .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))
        .map(n => (
          <NoteCard
            key={n.id}
            note={n}
            onEdit={() => setEditing(n)}
            onDelete={() => {
              dispatch({ type: "deleteNote", id: n.id });
              ui.announce(N.noteDeleted);
            }}
            {...(chapterPath ? { openTo: bookHref(slug, chapterPath) } : {})}
          />
        ))}
    </ul>
  );

  return (
    <PersonalPage title={N.pageTitle} intro={N.pageIntro} path="notes">
      {nav && notes.length === 0 ? (
        <div className="book-notes-empty">
          <p>{N.pageEmpty}</p>
          <p className="book-notes-empty__hint">{N.pageEmptyHint}</p>
        </div>
      ) : (
        <>
          {known.map(id => {
            const chapter = nav!.byId.get(id)!;
            const section = sectionOf(nav!, id);
            return (
              <section key={id} className="book-personal__group" aria-labelledby={`book-nc-${id}`}>
                <h2 className="book-personal__group-title" id={`book-nc-${id}`}>
                  <Link to={bookHref(slug, chapter.path)}>{chapter.title}</Link>
                  {section && section.id !== id && (
                    <span className="book-personal__crumb">{section.title}</span>
                  )}
                </h2>
                {renderList(byChapter.get(id)!, chapter.path)}
              </section>
            );
          })}
          {gone.length > 0 && (
            <section className="book-personal__group" aria-labelledby="book-nc-gone">
              <h2 className="book-personal__group-title" id="book-nc-gone">
                {N.chapterGone}
              </h2>
              {renderList(gone.flatMap(id => byChapter.get(id)!))}
            </section>
          )}
        </>
      )}
      {editing && (
        <NoteEditor
          quote={editing.anchor.exact}
          initial={editing.body}
          onSave={body => {
            dispatch({ type: "editNote", id: editing.id, body, at: new Date().toISOString() });
            ui.announce(N.noteSaved);
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </PersonalPage>
  );
};

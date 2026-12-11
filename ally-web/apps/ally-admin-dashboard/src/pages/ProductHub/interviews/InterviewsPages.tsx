import React, { useEffect, useRef, useState } from "react";

import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";

import { InlineLoading } from "@ally-ui-mono/ui-shared";
import {
  useCreateRoadmapInterviewNoteMutation,
  useDeleteRoadmapInterviewNoteMutation,
  useUpdateRoadmapInterviewNoteMutation,
} from "@api";
import { ActionConfirmationPopup } from "@components";
import { ButtonVariant } from "@components/types";
import type { RoadmapInterviewNote } from "@types";

import { shortDate } from "../copy";
import { hubPath } from "../hubRoutes";
import { interviewsCopy as c } from "./copy";
import { InterviewsList } from "./InterviewsList";
import { useInterviewNotes } from "./useInterviewNotes";

/** The old Roadmap's limits (ally-be ROADMAP_LIMITS), so the form refuses what the API would. */
const WHO_MAX = 200;
const NOTES_MAX = 5000;

const errorText = (error: unknown, fallback: string) =>
  (error as { data?: { message?: string } })?.data?.message ?? fallback;

const longDate = (iso: string | Date) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

const btn = {
  primary:
    "cursor-pointer whitespace-nowrap border border-solid border-primary-500 bg-primary-500 px-3 py-1.5 text-sm text-white disabled:cursor-not-allowed disabled:opacity-50",
  ghost:
    "cursor-pointer whitespace-nowrap border border-solid border-primary-500 bg-transparent px-3 py-1.5 text-sm text-primary-500 no-underline",
};

/**
 * Someone who can't read interview notes: wait while their permissions load on a cold page load,
 * then say so (the panel never links here for them).
 */
const NotOpen: React.FC<{ accessKnown: boolean }> = ({ accessKnown }) =>
  accessKnown ? (
    <p className="m-0 p-6 text-sm text-typography-700">{c.notOpen}</p>
  ) : (
    <div className="p-6">
      <InlineLoading />
    </div>
  );

/** Loading, failed and not-there states shared by the note and edit pages. */
const useNote = () => {
  const { id = "" } = useParams<{ id: string }>();
  const data = useInterviewNotes();
  const note = data.notes.find(n => n.id === id) ?? null;
  return { ...data, id, note };
};

const Waiting: React.FC<{
  isError: boolean;
  loaded: boolean;
  /** A refetch is under way: a note saved a moment ago is about to appear. */
  fetching?: boolean;
  refetch: () => void;
}> = ({ isError, loaded, fetching = false, refetch }) => {
  if (isError && !loaded)
    return (
      <p className="m-0 p-6 text-sm text-typography-700">
        {c.failed}{" "}
        <button
          type="button"
          onClick={refetch}
          className="border-0 bg-transparent p-0 text-sm text-primary-500 underline"
        >
          {c.retry}
        </button>
      </p>
    );
  if (!loaded || fetching)
    return (
      <div className="p-6">
        <InlineLoading />
      </div>
    );
  return (
    <div className="flex flex-col gap-3 p-6 text-sm text-typography-700">
      <p className="m-0">{c.notFound}</p>
      <Link to={hubPath.interviews()} className="text-primary-500">
        {c.back}
      </Link>
    </div>
  );
};

/**
 * /product-hub/interviews. On a phone the page is the list (board HubInterviewPhone); beside the
 * desktop panel, which already lists the notes, it only says what to do.
 */
export const InterviewsHome: React.FC = () => {
  const { allowed, accessKnown, loaded, notes } = useInterviewNotes();
  if (!allowed) return <NotOpen accessKnown={accessKnown} />;
  return (
    <div className="flex h-full flex-col" data-testid="hub-interviews-home">
      <div className="flex min-h-0 flex-1 md:hidden">
        <InterviewsList phone />
      </div>
      <p className="m-0 hidden p-6 text-sm text-typography-700 md:block">
        {loaded && !notes.length ? c.pickWhenNone : c.pick}
      </p>
    </div>
  );
};

/**
 * A plain-text note shown as the board draws it: paragraphs split on blank lines, and a paragraph
 * that is wholly a quote (“…” or "…") set as a quote. The text itself is never changed.
 */
const NoteBody: React.FC<{ text: string }> = ({ text }) => {
  const parts = text
    .split(/\n\s*\n/)
    .map(t => t.trim())
    .filter(Boolean);
  return (
    <div className="flex flex-col gap-2.5 px-[18px] pb-4 text-md leading-relaxed">
      {parts.map((p, i) =>
        /^[“"][\s\S]*[”"]$/.test(p) ? (
          <blockquote
            key={i}
            className="m-0 whitespace-pre-wrap break-words border-0 border-l-[3px] border-solid border-primary-200 bg-primary-50 px-3 py-1.5 font-serif"
          >
            {p}
          </blockquote>
        ) : (
          <p key={i} className="m-0 whitespace-pre-wrap break-words">
            {p}
          </p>
        ),
      )}
    </div>
  );
};

/** The ⋯ menu: Delete only. Escape and a click outside close it. */
const MoreMenu: React.FC<{ onDelete: () => void }> = ({ onDelete }) => {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return undefined;
    const down = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div ref={wrap} className="relative">
      <button
        type="button"
        aria-label={c.more}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(v => !v)}
        className="flex size-8 cursor-pointer items-center justify-center border border-solid border-border-medium bg-transparent text-base"
      >
        ⋯
      </button>
      {open && (
        <ul
          role="menu"
          aria-label={c.more}
          className="absolute right-0 z-20 m-0 mt-1 min-w-[160px] list-none border border-solid border-border-light bg-white p-0 py-1 shadow-lg"
        >
          <li role="none">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onDelete();
              }}
              className="block w-full cursor-pointer border-0 bg-transparent px-4 py-2.5 text-left text-sm text-destructive-500 hover:bg-gray-100"
            >
              {c.delete}
            </button>
          </li>
        </ul>
      )}
    </div>
  );
};

/** One note (board HubInterviewNote, Part 1: the note itself; what the Hub reads from it is Part 2). */
export const InterviewNotePage: React.FC = () => {
  const { allowed, accessKnown, note, loaded, fetching, isError, refetch, mayChange, authorOf } =
    useNote();
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState(false);
  const [remove, { isLoading: deleting }] = useDeleteRoadmapInterviewNoteMutation();

  if (!allowed) return <NotOpen accessKnown={accessKnown} />;
  if (!note)
    return (
      <Waiting
        isError={isError}
        loaded={loaded}
        fetching={fetching}
        refetch={() => void refetch()}
      />
    );

  const change = mayChange(note);
  const doDelete = async () => {
    try {
      await remove(note.id).unwrap();
      toast.success(c.deleted);
      setConfirm(false);
      navigate(hubPath.interviews(), { replace: true });
    } catch (error) {
      toast.error(errorText(error, c.deleteFailed));
    }
  };

  return (
    <div className="px-4 py-5 md:px-6" data-testid="hub-interview-note">
      <div className="flex items-center gap-2.5">
        <Link to={hubPath.interviews()} className="text-sm text-primary-500 md:hidden">
          {c.back}
        </Link>
        <span className="hidden text-sm text-typography-700 md:inline">
          {c.noteMeta(shortDate(note.createdAt) ?? "", authorOf(note))}
        </span>
        <span className="flex-1" />
        {change && (
          <>
            <Link to={hubPath.editInterviewNote(note.id)} className={btn.ghost}>
              {c.edit}
            </Link>
            <MoreMenu onDelete={() => setConfirm(true)} />
          </>
        )}
      </div>
      <div className="mt-2 text-sm text-typography-700 md:hidden">
        {c.noteMeta(shortDate(note.createdAt) ?? "", authorOf(note))}
      </div>
      <h1 className="mb-1 mt-1.5 break-words text-2xl font-normal text-typography-900">
        {note.title}
      </h1>
      <div className="mb-[18px] text-sm text-typography-700">{c.whoHint}</div>
      <div className="flex max-w-[860px] flex-col gap-4">
        {note.interviewee && (
          // Older notes from the old Roadmap may name who was interviewed; shown as they are.
          <div className="text-sm text-typography-700">
            {c.interviewee}: <span className="text-typography-900">{note.interviewee}</span>
          </div>
        )}
        <section className="border border-solid border-border-light bg-white">
          <h2 className="m-0 px-[18px] pb-2.5 pt-3.5 text-xs font-semibold uppercase tracking-[.3px] text-typography-700">
            {c.notes}
          </h2>
          <NoteBody text={note.summary} />
        </section>
        {note.transcript && (
          <details className="border border-solid border-border-light bg-white">
            <summary className="cursor-pointer px-[18px] py-3.5 text-xs font-semibold uppercase tracking-[.3px] text-typography-700">
              {c.transcript}
            </summary>
            <p className="m-0 whitespace-pre-wrap break-words px-[18px] pb-4 font-mono text-sm">
              {note.transcript}
            </p>
          </details>
        )}
      </div>
      <ActionConfirmationPopup
        isOpen={confirm}
        onClose={() => setConfirm(false)}
        title={c.deleteTitle}
        titleItalic={note.title}
        description={c.deleteBody}
        primaryButton={{
          label: deleting ? c.deleting : c.deleteConfirm,
          onClick: doDelete,
          variant: ButtonVariant.DESTRUCTIVE,
        }}
        secondaryButton={{
          label: c.cancel,
          onClick: () => setConfirm(false),
          variant: ButtonVariant.SECONDARY,
        }}
      />
    </div>
  );
};

const fieldClass =
  "w-full border-0 border-b border-solid border-border-dark bg-background-secondary px-3 py-[9px] text-sm text-typography-900 outline-none focus:shadow-[inset_0_0_0_2px_theme(colors.primary.500)]";

/**
 * A new note, or editing one (board HubInterviewNew): Who (a role and organisation, never a name),
 * When, Notes. When is the day the note is saved: the old Roadmap's notes keep no other date, and
 * chunk 10e adds no column. An older note's interviewee and transcript are left as they are.
 */
const NoteForm: React.FC<{ note: RoadmapInterviewNote | null }> = ({ note }) => {
  const navigate = useNavigate();
  const [who, setWho] = useState(note?.title ?? "");
  const [text, setText] = useState(note?.summary ?? "");
  const [create, { isLoading: creating }] = useCreateRoadmapInterviewNoteMutation();
  const [update, { isLoading: updating }] = useUpdateRoadmapInterviewNoteMutation();
  const saving = creating || updating;
  const f = c.form;

  const whoOk = who.trim().length > 0 && who.trim().length <= WHO_MAX;
  const textOk = text.trim().length > 0 && text.trim().length <= NOTES_MAX;
  const back = note ? hubPath.interviewNote(note.id) : hubPath.interviews();

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!whoOk || !textOk || saving) return;
    try {
      if (note) {
        await update({ id: note.id, body: { title: who.trim(), summary: text.trim() } }).unwrap();
        toast.success(f.saved);
        navigate(hubPath.interviewNote(note.id));
      } else {
        const made = await create({ title: who.trim(), summary: text.trim() }).unwrap();
        toast.success(f.added);
        navigate(hubPath.interviewNote(made.id));
      }
    } catch (error) {
      toast.error(errorText(error, f.failed));
    }
  };

  return (
    <form
      onSubmit={save}
      className="flex flex-col gap-6 px-4 py-5 md:flex-row md:px-6"
      data-testid="hub-interview-form"
    >
      <div className="flex max-w-[760px] flex-1 flex-col gap-4">
        <h1 className="m-0 text-2xl font-normal text-typography-900">
          {note ? f.editTitle : f.newTitle}
        </h1>
        <label className="flex flex-col gap-1.5 text-sm text-typography-700">
          <span>
            {f.who} <span className="text-typography-500">{f.required}</span>
          </span>
          <input
            value={who}
            onChange={e => setWho(e.target.value)}
            placeholder={f.whoPlaceholder}
            maxLength={WHO_MAX}
            required
            className={fieldClass}
          />
        </label>
        <div className="flex flex-col gap-1.5 text-sm text-typography-700">
          <span id="hub-interview-when">{f.when}</span>
          <div
            aria-labelledby="hub-interview-when"
            className="min-h-9 border-0 border-b border-solid border-border-medium bg-background-secondary px-3 py-[9px] text-sm text-typography-900"
          >
            {longDate(note?.createdAt ?? new Date())}
          </div>
          <span className="text-xs text-typography-500">{note ? f.whenEdit : f.whenNew}</span>
        </div>
        <label className="flex flex-col gap-1.5 text-sm text-typography-700">
          <span>
            {f.notes} <span className="text-typography-500">{f.required}</span>
          </span>
          <textarea
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder={f.notesPlaceholder}
            rows={16}
            required
            className={`${fieldClass} min-h-[240px] resize-y md:min-h-[360px]`}
          />
          {text.trim().length > NOTES_MAX && (
            <span className="text-xs text-destructive-500">{f.tooLong(NOTES_MAX)}</span>
          )}
        </label>
        <div className="flex items-center gap-2.5">
          <button type="submit" disabled={!whoOk || !textOk || saving} className={btn.primary}>
            {saving ? f.saving : f.save}
          </button>
          <Link to={back} className={btn.ghost}>
            {f.cancel}
          </Link>
        </div>
      </div>
      <aside className="order-first border border-solid border-border-light bg-white px-4 py-3.5 text-sm leading-relaxed text-gray-700 md:order-none md:w-[300px] md:self-start md:shrink-0">
        <div className="mb-1.5 font-semibold text-typography-900">{f.safeTitle}</div>
        {f.safeBody}
      </aside>
    </form>
  );
};

export const NewInterviewNotePage: React.FC = () => {
  const { allowed, accessKnown, canWrite } = useInterviewNotes();
  if (!allowed) return <NotOpen accessKnown={accessKnown} />;
  if (!canWrite) return <Navigate to={hubPath.interviews()} replace />;
  return <NoteForm note={null} />;
};

export const EditInterviewNotePage: React.FC = () => {
  const { allowed, accessKnown, note, loaded, fetching, isError, refetch, mayChange } = useNote();
  if (!allowed) return <NotOpen accessKnown={accessKnown} />;
  if (!note)
    return (
      <Waiting
        isError={isError}
        loaded={loaded}
        fetching={fetching}
        refetch={() => void refetch()}
      />
    );
  if (!mayChange(note)) return <Navigate to={hubPath.interviewNote(note.id)} replace />;
  return <NoteForm key={note.id} note={note} />;
};

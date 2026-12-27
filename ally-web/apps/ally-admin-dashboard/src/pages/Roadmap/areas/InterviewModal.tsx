import React, { useState } from "react";

import { toast } from "sonner";

import { Button as DsButton, Dialog, Field, Input, Textarea } from "@ally-ui-mono/design-system";
import {
  useCreateRoadmapInterviewNoteMutation,
  useRoadmapAiSummariseMutation,
  useUpdateRoadmapInterviewNoteMutation,
} from "@api";
import { RoadmapInterviewNote } from "@types";

const TITLE_MAX = 200;
const SUMMARY_MAX = 5000;
/** Matches ROADMAP_LIMITS.INTERVIEW_TRANSCRIPT_MAX on the backend. */
const TRANSCRIPT_MAX = 50000;

interface InterviewModalProps {
  /** null = creating a new note. */
  note: RoadmapInterviewNote | null;
  readOnly?: boolean;
  onClose: () => void;
}

/**
 * Create or edit an interview note.
 *
 * The transcript is optional and exists mainly to feed the summariser: paste the raw call
 * transcript, press Summarise, and the LLM produces the skimmable summary a PM actually reads.
 * The result lands in an editable field rather than being saved directly — the model is a first
 * draft, not an authority.
 *
 * Summary is PLAIN TEXT, not rich text. The backend generates it as prose with plain-text
 * headings and "- " bullets, so putting a TipTap HTML editor here would force either fragile
 * HTML emission from the model or a lossy markdown/HTML round trip on the most-used path.
 */
export const InterviewModal: React.FC<InterviewModalProps> = ({
  note,
  readOnly = false,
  onClose,
}) => {
  const [title, setTitle] = useState(note?.title ?? "");
  const [interviewee, setInterviewee] = useState(note?.interviewee ?? "");
  const [transcript, setTranscript] = useState(note?.transcript ?? "");
  const [summary, setSummary] = useState(note?.summary ?? "");

  const [createNote, { isLoading: isCreating }] = useCreateRoadmapInterviewNoteMutation();
  const [updateNote, { isLoading: isUpdating }] = useUpdateRoadmapInterviewNoteMutation();
  const [summarise, { isLoading: isSummarising }] = useRoadmapAiSummariseMutation();

  const isSaving = isCreating || isUpdating;

  const runSummarise = async () => {
    const text = transcript.trim();
    if (!text) return;
    try {
      const result = await summarise({ transcript: text }).unwrap();
      if (result.text?.trim()) {
        setSummary(result.text.trim());
        toast.success("Summarised — edit freely before saving.");
      } else {
        toast.error("The summariser returned nothing usable.");
      }
    } catch {
      toast.error("Could not summarise that transcript right now.");
    }
  };

  const save = async () => {
    const payload = {
      title: title.trim(),
      interviewee: interviewee.trim() || null,
      transcript: transcript.trim() || null,
      summary: summary.trim(),
    };
    try {
      if (note) {
        await updateNote({ id: note.id, body: payload }).unwrap();
        toast.success("Interview note saved.");
      } else {
        await createNote(payload).unwrap();
        toast.success("Interview note added.");
      }
      onClose();
    } catch (error) {
      const message =
        (error as { data?: { message?: string } })?.data?.message ?? "Could not save that note.";
      toast.error(message);
    }
  };

  const canSave =
    !readOnly &&
    title.trim().length > 0 &&
    title.length <= TITLE_MAX &&
    summary.trim().length > 0 &&
    summary.length <= SUMMARY_MAX &&
    !isSaving;

  return (
    <Dialog
      open
      onOpenChange={open => {
        if (!open) onClose();
      }}
      title={note ? (readOnly ? "Interview note" : "Edit interview note") : "New interview note"}
      size="lg"
      footer={
        <>
          <DsButton variant="secondary" onClick={onClose}>
            {readOnly ? "Close" : "Cancel"}
          </DsButton>
          {!readOnly && (
            <DsButton variant="primary" onClick={save} disabled={!canSave}>
              {isSaving ? "Saving…" : note ? "Save changes" : "Add interview"}
            </DsButton>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-ds-4">
        <div className="flex flex-col gap-ds-3 sm:flex-row">
          <div className="flex-1">
            <Field id="interview-title" label="Title">
              <Input
                value={title}
                readOnly={readOnly}
                maxLength={TITLE_MAX}
                placeholder="Counsellor onboarding call"
                onChange={event => setTitle(event.target.value)}
              />
            </Field>
          </div>
          <div className="flex-1">
            <Field id="interview-interviewee" label="Interviewee (optional)">
              <Input
                value={interviewee}
                readOnly={readOnly}
                placeholder="Name, role, or leave blank to anonymise"
                onChange={event => setInterviewee(event.target.value)}
              />
            </Field>
          </div>
        </div>

        <Field
          id="interview-transcript"
          label="Transcript (optional)"
          hint="Paste the raw call transcript to generate a summary from it."
        >
          <Textarea
            rows={6}
            value={transcript}
            readOnly={readOnly}
            maxLength={TRANSCRIPT_MAX}
            onChange={event => setTranscript(event.target.value)}
          />
        </Field>

        {!readOnly && (
          <div className="flex flex-col items-start gap-ds-2 sm:flex-row sm:items-center">
            <DsButton
              variant="secondary"
              onClick={runSummarise}
              disabled={!transcript.trim() || isSummarising}
            >
              {isSummarising ? "Summarising…" : "Summarise transcript"}
            </DsButton>
            <span className="text-ds-muted ds-type-caption">
              Produces a first draft you can edit — it is never saved without your review.
            </span>
          </div>
        )}

        <Field id="interview-summary" label="Summary">
          <Textarea
            rows={10}
            value={summary}
            readOnly={readOnly}
            maxLength={SUMMARY_MAX}
            placeholder="Themes, pain points, feature requests, notable quotes."
            onChange={event => setSummary(event.target.value)}
          />
        </Field>
        <p className="ds-type-caption text-right text-ds-muted">
          {summary.length}/{SUMMARY_MAX}
        </p>
      </div>
    </Dialog>
  );
};

import React, { useState } from "react";

import { useNavigate } from "react-router-dom";

import {
  Button,
  Card,
  EmptyState,
  Field,
  FilePicker,
  InlineMessage,
  Input,
  RadioGroup,
  Select,
  Textarea,
} from "@ally-ui-mono/design-system";
import {
  useGetStorypotMeQuery,
  useGetStorypotStartOptionsQuery,
  useReadStorypotScriptFileMutation,
  useStartStorypotVideoMutation,
  useWriteStorypotVideoMutation,
  type StorypotTemplateId,
} from "@api";
import { ROUTES } from "@constants";

import { PAGES_COPY } from "./copy";
import { apiMessage } from "./video/scenes";

const COPY = PAGES_COPY.start;
type Way = "script" | "idea" | "template";

const wordsIn = (text: string): number => text.trim().split(/\s+/).filter(Boolean).length;

/**
 * Start a video, three ways: the organisation's own script (kept word for word), one sentence
 * of an idea, or a template. For the last two Storypot writes the script from the ingredients
 * and first asks only for what is missing.
 */
export const StorypotNew: React.FC = () => {
  const navigate = useNavigate();
  const { data: me } = useGetStorypotMeQuery();
  const [way, setWay] = useState<Way>("script");
  const [script, setScript] = useState("");
  const [title, setTitle] = useState("");
  const [language, setLanguage] = useState<"en" | "hi">("en");
  const [error, setError] = useState<string | null>(null);
  const [readFile, reading] = useReadStorypotScriptFileMutation();
  const [start, starting] = useStartStorypotVideoMutation();
  const [write, writing] = useWriteStorypotVideoMutation();
  const { data: options } = useGetStorypotStartOptionsQuery();
  const [brief, setBrief] = useState("");
  const [template, setTemplate] = useState<StorypotTemplateId | "">("");
  const [questions, setQuestions] = useState<string[]>([]);
  const [answered, setAnswered] = useState<{ question: string; answer: string }[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  if (!me) return null;
  if (!me.can.editVideos) {
    return (
      <EmptyState
        title={COPY.cannot}
        description={COPY.cannotBody}
        action={
          <Button variant="secondary" onClick={() => navigate(ROUTES.STORYPOT)}>
            {COPY.back}
          </Button>
        }
      />
    );
  }

  const words = wordsIn(script);
  const seconds = Math.round(words / (language === "hi" ? 2.3 : 2.6));

  const onFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setError(null);
    try {
      const { text } = await readFile(file).unwrap();
      setScript(text);
    } catch (e) {
      setError(apiMessage(e, COPY.failed));
    }
  };

  const submit = async () => {
    if (!script.trim()) {
      setError(COPY.scriptNeeded);
      return;
    }
    setError(null);
    try {
      const video = await start({
        startKind: "script",
        script,
        language,
        title: title.trim() || undefined,
      }).unwrap();
      navigate(`${ROUTES.STORYPOT_VIDEOS}/${video.id}`);
    } catch (e) {
      // The script stays in the box whatever went wrong.
      setError(apiMessage(e, COPY.failed));
    }
  };

  const templates = options?.templates ?? [];

  const submitBrief = async () => {
    setError(null);
    if (way === "idea" && brief.trim().split(/\s+/).length < 3) {
      setError(COPY.ideaNeeded);
      return;
    }
    if (way === "template" && !template) {
      setError(COPY.templateNeeded);
      return;
    }
    if (questions.some(question => !drafts[question]?.trim())) {
      setError(COPY.answerNeeded);
      return;
    }
    const answers = [
      ...answered,
      ...questions.map(question => ({ question, answer: drafts[question].trim() })),
    ];
    try {
      const result = await write({
        startKind: way === "idea" ? "idea" : "template",
        template: way === "template" && template ? template : undefined,
        brief: brief.trim() || undefined,
        answers: answers.length ? answers : undefined,
        language,
      }).unwrap();
      if (result.video) {
        navigate(`${ROUTES.STORYPOT_VIDEOS}/${result.video.id}`);
        return;
      }
      // Something is missing. What was typed and answered so far is kept.
      setAnswered(answers);
      setQuestions(result.questions ?? []);
      setDrafts({});
    } catch (e) {
      setError(apiMessage(e, COPY.writeFailed));
    }
  };

  const restart = (next: Way) => {
    setWay(next);
    setError(null);
    setQuestions([]);
    setAnswered([]);
    setDrafts({});
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-ds-5" data-testid="storypot-new">
      <div>
        <Button variant="link" size="sm" onClick={() => navigate(ROUTES.STORYPOT)}>
          {COPY.back}
        </Button>
      </div>
      <div className="flex flex-col gap-ds-1">
        <h1 className="ds-type-h1 text-ds-ink">{COPY.title}</h1>
        <p className="ds-type-body text-ds-muted">{COPY.subtitle}</p>
      </div>

      <RadioGroup
        label={COPY.waysLabel}
        display="cards"
        value={way}
        onValueChange={value => restart(value as Way)}
        options={(["script", "idea", "template"] as const).map(id => ({
          value: id,
          label: COPY.ways[id].label,
          description: COPY.ways[id].description,
        }))}
      />

      {way !== "script" ? (
        <Card>
          <form
            className="flex flex-col gap-ds-4"
            noValidate
            onSubmit={event => {
              event.preventDefault();
              void submitBrief();
            }}
          >
            {way === "template" &&
              (templates.length === 0 && options ? (
                <InlineMessage tone="info">{COPY.noTemplates}</InlineMessage>
              ) : (
                <RadioGroup
                  label={COPY.template}
                  value={template}
                  onValueChange={value => {
                    setTemplate(value as StorypotTemplateId);
                    setQuestions([]);
                    setAnswered([]);
                    setDrafts({});
                  }}
                  options={templates.map(t => ({
                    value: t.id,
                    label: COPY.templates[t.id]?.label ?? t.name,
                    description: COPY.templates[t.id]?.description,
                  }))}
                />
              ))}
            <Field
              label={way === "idea" ? COPY.idea : COPY.about}
              hint={way === "idea" ? COPY.ideaHint : COPY.aboutHint}
            >
              <Textarea
                rows={2}
                maxLength={300}
                value={brief}
                onChange={event => setBrief(event.target.value)}
              />
            </Field>
            <Field label={COPY.language}>
              <Select
                value={language}
                onValueChange={value => setLanguage(value as "en" | "hi")}
                options={(["en", "hi"] as const).map(l => ({
                  value: l,
                  label: COPY.languages[l],
                }))}
              />
            </Field>

            {answered.length > 0 && (
              <ul className="flex flex-col gap-ds-1">
                {answered.map(item => (
                  <li key={item.question} className="ds-type-caption text-ds-muted">
                    {item.question} <span className="text-ds-ink">{item.answer}</span>
                  </li>
                ))}
              </ul>
            )}
            {questions.length > 0 && (
              <div
                className="flex flex-col gap-ds-3 rounded-ds-control bg-ds-sunken p-ds-3"
                data-testid="storypot-questions"
              >
                <div className="flex flex-col gap-ds-1">
                  <h2 className="ds-type-label text-ds-ink">{COPY.questionsTitle}</h2>
                  <p className="ds-type-caption text-ds-muted">{COPY.questionsNote}</p>
                </div>
                {questions.map(question => (
                  <Field key={question} label={question}>
                    <Input
                      maxLength={400}
                      value={drafts[question] ?? ""}
                      onChange={event =>
                        setDrafts(previous => ({ ...previous, [question]: event.target.value }))
                      }
                    />
                  </Field>
                ))}
              </div>
            )}

            <p className="ds-type-caption text-ds-muted">
              {me.sample.ai ? COPY.fromIngredientsSample : COPY.fromIngredients}
            </p>
            {error && <InlineMessage tone="danger">{error}</InlineMessage>}
            <div>
              <Button type="submit" variant="primary" loading={writing.isLoading}>
                {writing.isLoading ? COPY.writing : questions.length ? COPY.answer : COPY.write}
              </Button>
            </div>
          </form>
        </Card>
      ) : (
        <Card>
          <form
            className="flex flex-col gap-ds-4"
            noValidate
            onSubmit={event => {
              event.preventDefault();
              void submit();
            }}
          >
            <Field label={COPY.script} hint={COPY.scriptHint}>
              <Textarea
                rows={8}
                maxLength={3000}
                value={script}
                onChange={event => setScript(event.target.value)}
              />
            </Field>
            <div className="flex flex-wrap items-center gap-ds-3">
              <FilePicker
                label={reading.isLoading ? COPY.reading : COPY.upload}
                accept=".docx,.pdf,.txt,text/plain"
                disabled={reading.isLoading || starting.isLoading}
                onFiles={files => void onFile(files)}
              />
              {words > 0 && (
                <span className="ds-type-caption text-ds-muted" aria-live="polite">
                  {COPY.words(words, seconds)}
                </span>
              )}
            </div>
            {seconds > 40 && <InlineMessage tone="warning">{COPY.tooLong}</InlineMessage>}

            <div className="grid gap-ds-3 sm:grid-cols-2">
              <Field label={COPY.language}>
                <Select
                  value={language}
                  onValueChange={value => setLanguage(value as "en" | "hi")}
                  options={(["en", "hi"] as const).map(l => ({
                    value: l,
                    label: COPY.languages[l],
                  }))}
                />
              </Field>
              <Field label={COPY.videoTitle} hint={COPY.videoTitleHint}>
                <Input
                  maxLength={120}
                  value={title}
                  onChange={event => setTitle(event.target.value)}
                />
              </Field>
            </div>

            {error && <InlineMessage tone="danger">{error}</InlineMessage>}
            <div>
              <Button type="submit" variant="primary" loading={starting.isLoading}>
                {starting.isLoading ? COPY.making : COPY.make}
              </Button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
};

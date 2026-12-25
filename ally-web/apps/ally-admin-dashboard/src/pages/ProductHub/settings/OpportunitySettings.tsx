import React, { useMemo, useRef, useState } from "react";

import { Link } from "react-router-dom";

import { Checkbox as DsCheckbox, RowButton } from "@ally-ui-mono/design-system";
import { SelectItem } from "@ally-ui-mono/ui-shared";
import { hubErrorMessage, isHubConflict, useGetHubPeopleOptionsQuery } from "@api/productHub";
import {
  type DecisionRules,
  HUB_WORDS,
  type HubDefinitions,
  type HubWord,
  useGetDecisionRulesQuery,
  useSaveDecisionRulesMutation,
} from "@api/productHubDecisionRules";

import { decisionRulesCopy as c } from "../copy";
import { Button } from "../HubButton";
import { InlineLoading, Select } from "../HubControls";
import { hubPath } from "../hubRoutes";
import { pickerLabeller } from "../pickerLabels";
import { usePhone } from "../usePhone";
import { CheckPanel } from "./CheckPanel";
import { ExamplePanel, GoodPanel, WordPanel } from "./DefinitionPanels";
import {
  bodyOf,
  type CheckRow,
  countIn,
  DEFINITION_LIMITS,
  type Draft,
  draftOf,
  pointsOf,
  QUESTION_BOUNDS,
  reviewDraft,
  whereOf,
  withRow,
} from "./opportunity.rules";
import { SaveNotice, type SaveNoticeState } from "./SaveNotice";
import { VersionsPanel } from "./SettingsHistory";
import {
  Hint,
  LeastAndMost,
  NumberInput,
  SettingsBlock,
  SettingsHead,
  SettingsPage,
  SettingsSaveBar,
  SubHead,
} from "./SettingsParts";

type Panel =
  | { kind: "history" }
  | { kind: "good" }
  | { kind: "word"; word: HubWord }
  | { kind: "example"; at: number | null }
  | { kind: "check"; id: string | null };

/**
 * Settings › Opportunities (12-25; "How things get decided" until then): what a good one looks
 * like, the checks and how many questions each may ask, whoever writes it. Edits stay on the page
 * until one save; an idea already being interviewed keeps the checks it started with.
 */
export const OpportunitySettings: React.FC = () => {
  const { data, isError, refetch } = useGetDecisionRulesQuery();
  if (data) return <Page rules={data} reload={() => void refetch()} />;
  if (!isError) return <InlineLoading description={c.loading} />;
  return (
    <div role="alert" className="flex flex-col items-start gap-3">
      <p className="m-0 text-base">{c.loadFailed}</p>
      <Button kind="tertiary" size="sm" onClick={() => void refetch()}>
        {c.retry}
      </Button>
    </div>
  );
};

/** The names a check's row and panel use: roles, people and what each topic falls back on. */
const useAskNames = (rules: DecisionRules) => {
  const { data } = useGetHubPeopleOptionsQuery();
  return useMemo(() => {
    const people = data ?? [];
    const label = pickerLabeller(people);
    const person = (id: number) =>
      label(people.find(p => p.userId === id) ?? { userId: id, name: null });
    const roles = rules.roles ?? [];
    const whoName = (x: CheckRow): string =>
      x.who === "owner"
        ? c.checks.owner
        : x.who === "agent"
          ? c.checks.worksItOut
          : x.askRoleId
            ? (roles.find(r => r.id === x.askRoleId)?.name ?? c.checks.someone)
            : x.askUserId != null
              ? person(x.askUserId)
              : c.checks.someone;
    return { people, person, roles, whoName };
  }, [data, rules.roles]);
};
export type AskNames = ReturnType<typeof useAskNames>;

const Page: React.FC<{ rules: DecisionRules; reload: () => void }> = ({ rules, reload }) => {
  const saved = useMemo(() => draftOf(rules), [rules]);
  // What is on the page, with the version it was started from: a newer one starts it afresh.
  const [edit, setEdit] = useState<{ from: Draft; now: Draft } | null>(null);
  const now = edit?.from === saved ? edit.now : saved;
  const [notice, setNotice] = useState<SaveNoticeState | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [save, saving] = useSaveDecisionRulesMutation();
  const newId = useRef(0);
  const names = useAskNames(rules);

  const setNow = (next: Draft) => {
    setNotice(null);
    setEdit({ from: saved, now: next });
  };
  const setRow = (row: CheckRow) => setNow({ ...now, rows: withRow(now.rows, row) });
  const setDefinitions = (d: Partial<HubDefinitions>) => {
    if (now.definitions) setNow({ ...now, definitions: { ...now.definitions, ...d } });
    setPanel(null);
  };
  const review = useMemo(() => reviewDraft(saved, now, names.whoName), [saved, now, names.whoName]);

  const onSave = async () => {
    try {
      await save(bodyOf(now, rules)).unwrap();
      setNotice({ kind: "success", text: c.saved });
    } catch (e) {
      setNotice({
        kind: "error",
        text: hubErrorMessage(e, c.saveFailed),
        conflict: isHubConflict(e),
      });
    }
  };
  const close = () => setPanel(null);
  const d = now.definitions;
  const count = countIn(now.rows);

  return (
    <SettingsPage testId="hub-opportunity-settings">
      <SettingsHead
        title={c.title}
        intro={c.intro}
        onHistory={() => setPanel({ kind: "history" })}
      />
      <SettingsSaveBar
        {...review}
        saving={saving.isLoading}
        onSave={() => void onSave()}
        onDiscard={() => setNow(saved)}
      />
      {notice && (
        <SaveNotice
          notice={notice}
          testId="hub-opportunity-notice"
          onClose={() => setNotice(null)}
          onReloadLatest={() => {
            setNotice(null);
            reload();
          }}
        />
      )}

      {d && (
        <SettingsBlock
          title={c.definitions.title}
          summary={c.definitions.summary(
            pointsOf(d.good).length,
            HUB_WORDS.length,
            d.examples.length,
          )}
          testId="hub-block-good"
        >
          <GoodOne value={d} open={setPanel} />
        </SettingsBlock>
      )}

      <SettingsBlock
        title={c.checks.title}
        summary={c.checks.summary(count.manual, count.agent)}
        testId="hub-block-checks"
      >
        <Checks
          rows={now.rows}
          names={names}
          onChange={setRow}
          onOpen={id => setPanel({ kind: "check", id })}
        />
      </SettingsBlock>

      {now.questions && (
        <SettingsBlock
          title={c.questions.title}
          summary={c.questions.summary(now.questions.max || 0)}
          testId="hub-block-questions"
        >
          <LeastAndMost legend={c.questions.legend} note={c.questions.note}>
            {(["min", "max"] as const).map(k => (
              <NumberInput
                key={k}
                id={`hub-questions-${k}`}
                label={k === "min" ? c.questions.least : c.questions.most}
                min={QUESTION_BOUNDS[k][0]}
                max={QUESTION_BOUNDS[k][1]}
                value={now.questions![k]}
                onChange={v => setNow({ ...now, questions: { ...now.questions!, [k]: v } })}
              />
            ))}
          </LeastAndMost>
        </SettingsBlock>
      )}

      {panel?.kind === "history" && (
        <VersionsPanel
          current={rules.version}
          onClose={close}
          onRestore={v => {
            const next = draftOf(v);
            // Questions aren't part of a version; one from before definitions has none to bring back.
            setNow({
              ...next,
              questions: now.questions,
              definitions: next.definitions ?? now.definitions,
            });
            setPanel(null);
            if (now.definitions && !next.definitions)
              setNotice({ kind: "info", text: c.history.keptDefinitions });
          }}
        />
      )}
      {panel?.kind === "good" && d && (
        <GoodPanel value={d} onClose={close} onDone={setDefinitions} />
      )}
      {panel?.kind === "word" && d && (
        <WordPanel
          word={panel.word}
          value={d.words[panel.word]}
          onClose={close}
          onDone={value => setDefinitions({ words: { ...d.words, [panel.word]: value } })}
        />
      )}
      {panel?.kind === "example" && d && (
        <ExamplePanel
          example={panel.at === null ? undefined : d.examples[panel.at]}
          onClose={close}
          onDone={example =>
            setDefinitions({
              examples:
                panel.at === null
                  ? [...d.examples, example]
                  : d.examples.map((x, i) => (i === panel.at ? example : x)),
            })
          }
          onRemove={() =>
            setDefinitions({ examples: d.examples.filter((_x, i) => i !== panel.at) })
          }
        />
      )}
      {panel?.kind === "check" && (
        <CheckPanel
          key={panel.id ?? "new"}
          row={now.rows.find(x => x.id === panel.id)}
          names={names}
          topics={rules.topics ?? []}
          newTopic={rules.newTopic ?? null}
          onClose={close}
          onDone={row => {
            newId.current += 1;
            setRow({ ...row, id: panel.id ?? `new-${newId.current}` });
            close();
          }}
          onRemove={() => {
            setNow({ ...now, rows: now.rows.filter(x => x.id !== panel.id) });
            close();
          }}
        />
      )}
    </SettingsPage>
  );
};

const EditButton: React.FC<{ label: string; onClick: () => void }> = ({ label, onClick }) => (
  <Button kind="ghost" size="sm" aria-label={label} onClick={onClick}>
    {c.edit}
  </Button>
);

const LINE =
  "flex min-h-12 items-center gap-4 border-0 border-t border-solid border-border-light text-base";

/** What a good one looks like: read here, changed in a side panel. */
const GoodOne: React.FC<{ value: HubDefinitions; open: (panel: Panel) => void }> = ({
  value,
  open,
}) => {
  const w = c.definitions;
  return (
    <>
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-4">
          <SubHead>{w.good}</SubHead>
          <EditButton label={w.editGood} onClick={() => open({ kind: "good" })} />
        </div>
        <ol className="m-0 flex list-none flex-col gap-2 p-0 text-base">
          {pointsOf(value.good).map((point, i) => (
            <li key={point} className="flex gap-3">
              <span className="w-5 shrink-0 text-typography-700">{i + 1}</span>
              <span className="min-w-0">{point}</span>
            </li>
          ))}
        </ol>
      </div>
      <div className="flex flex-col gap-1">
        <SubHead>{w.wordsTitle}</SubHead>
        <ul className="m-0 flex list-none flex-col p-0">
          {HUB_WORDS.map(word => (
            <li key={word} className={LINE}>
              <span className="w-28 shrink-0">{w.words[word]}</span>
              <span
                className="min-w-0 flex-1 truncate text-sm text-typography-700"
                title={value.words[word].is}
              >
                {value.words[word].is}
              </span>
              <EditButton
                label={c.editNamed(w.words[word])}
                onClick={() => open({ kind: "word", word })}
              />
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-4">
          <SubHead>{w.examples}</SubHead>
          {value.examples.length < DEFINITION_LIMITS.examples && (
            <Button kind="ghost" size="sm" onClick={() => open({ kind: "example", at: null })}>
              {w.addExample}
            </Button>
          )}
        </div>
        {value.examples.length === 0 && <Hint>{w.noExamples}</Hint>}
        <ul className="m-0 flex list-none flex-col p-0">
          {value.examples.map((x, i) => (
            <li key={`${i}-${x.text}`} className={LINE}>
              <span
                className={`w-28 shrink-0 text-sm font-semibold ${x.good ? "text-success-600" : "text-warning-600"}`}
              >
                {x.good ? w.isGood : w.isNotGood}
              </span>
              <span className="min-w-0 flex-1 truncate" title={x.text}>
                {x.text}
              </span>
              <EditButton
                label={`${w.editExample}: ${x.text}`}
                onClick={() => open({ kind: "example", at: i })}
              />
            </li>
          ))}
        </ul>
      </div>
    </>
  );
};

const GRID =
  "grid grid-cols-[minmax(0,1fr)_minmax(0,176px)_148px_140px_128px_56px] items-center gap-x-4";

/** One list of checks, with a tick for each kind of opportunity it applies to. */
const Checks: React.FC<{
  rows: CheckRow[];
  names: AskNames;
  onChange: (row: CheckRow) => void;
  onOpen: (id: string | null) => void;
}> = ({ rows, names, onChange, onOpen }) => {
  const phone = usePhone();
  const k = c.checks;
  const add = (
    <Button kind="tertiary" size="md" onClick={() => onOpen(null)}>
      {k.add}
    </Button>
  );
  const note = (
    <p className="m-0 min-w-0 flex-1 text-sm text-typography-700">
      {k.note}{" "}
      <Link to={hubPath.settings("people")} className="text-primary-600 underline">
        {k.people}
      </Link>
      .
    </p>
  );
  if (phone)
    return (
      <div className="flex flex-col gap-3">
        {note}
        <Hint>{k.requiredUnless}</Hint>
        <ul className="m-0 flex list-none flex-col p-0">
          {rows.map(x => (
            <li
              key={x.id}
              data-testid="hub-check-row"
              className="-mx-3 border-0 border-t border-solid border-border-light py-1"
            >
              <RowButton onClick={() => onOpen(x.id)}>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-base">{x.label}</span>
                  <span className="text-sm text-typography-700">
                    {k.line(
                      x.who === "agent" ? k.agentShort : names.whoName(x),
                      whereOf(x),
                      x.required,
                    )}
                  </span>
                </span>
              </RowButton>
            </li>
          ))}
        </ul>
        <div>{add}</div>
      </div>
    );
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-6">
        {note}
        <span className="shrink-0">{add}</span>
      </div>
      <div className="overflow-x-auto">
        <div className="min-w-[860px]">
          <div
            aria-hidden="true"
            className={`${GRID} border-0 border-b border-solid border-border-medium pb-2 text-sm text-typography-700`}
          >
            <span>{k.check}</span>
            <span>{k.who}</span>
            <span>{k.manual}</span>
            <span>{k.agent}</span>
            <span>{k.needed}</span>
            <span />
          </div>
          <ul className="m-0 list-none p-0">
            {rows.map(x => (
              <li
                key={x.id}
                data-testid="hub-check-row"
                className={`${GRID} min-h-[52px] border-0 border-b border-solid border-border-light text-base`}
              >
                <span className="truncate" title={x.label}>
                  {x.label}
                </span>
                <span
                  className={`max-w-full truncate justify-self-start px-2.5 py-1 text-sm ${
                    x.who === "agent"
                      ? "bg-gray-100 text-typography-900"
                      : "bg-primary-50 text-primary-700"
                  }`}
                  title={names.whoName(x)}
                >
                  {names.whoName(x)}
                </span>
                <DsCheckbox
                  aria-label={k.tick(k.manual, x.label)}
                  checked={x.manual}
                  onCheckedChange={manual => onChange({ ...x, manual })}
                />
                <DsCheckbox
                  aria-label={k.tick(k.agent, x.label)}
                  checked={x.agent}
                  onCheckedChange={agent => onChange({ ...x, agent })}
                />
                <Select
                  id={`hub-check-needed-${x.id}`}
                  labelText={k.tick(k.needed, x.label)}
                  hideLabel
                  size="sm"
                  value={x.required ? "required" : "optional"}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                    onChange({ ...x, required: e.target.value === "required" })
                  }
                >
                  <SelectItem value="required" text={k.required} />
                  <SelectItem value="optional" text={k.optional} />
                </Select>
                <EditButton label={c.editNamed(x.label)} onClick={() => onOpen(x.id)} />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};

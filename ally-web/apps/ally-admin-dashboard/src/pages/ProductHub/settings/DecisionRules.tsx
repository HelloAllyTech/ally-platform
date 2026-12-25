import React, { useEffect, useMemo, useRef, useState } from "react";

import { SelectItem } from "@ally-ui-mono/ui-shared";
import {
  hubErrorMessage,
  isHubConflict,
  useGetHubRolesQuery,
  useUpdateHubGeneralMutation,
} from "@api/productHub";
import {
  type DecisionRules as Rules,
  type HubWord,
  useGetDecisionRulesQuery,
  useGetDecisionRulesVersionsQuery,
  useLazyGetDecisionRulesVersionQuery,
  useSaveDecisionRulesMutation,
} from "@api/productHubDecisionRules";

import { decisionRulesCopy as c, shortDate } from "../copy";
import { Button } from "../HubButton";
import { Checkbox, InlineLoading, Select, TextArea, TextInput } from "../HubControls";
import { useHeldValue } from "../hubLive";
import {
  bodyOf,
  type Draft,
  type DraftCheck,
  draftOf,
  LIMIT_BOUNDS,
  LIMIT_NAMES,
  type ListName,
  requiredIn,
  reviewDraft,
} from "./decisionRules.rules";
import { ExamplePanel, WordPanel } from "./DefinitionPanels";
import { Definitions } from "./Definitions";
import { runHubSaveOk } from "./feedback";
import { whoDecides } from "./people.rules";
import { SaveNotice, type SaveNoticeState } from "./SaveNotice";
import { SettingsCard } from "./SettingsParts";
import { SidePanel } from "./SidePanel";

type Panel =
  | { kind: "history" }
  | { kind: "word"; word: HubWord }
  | { kind: "example"; at: number | null }
  | { kind: "check"; list: ListName; id: string | null };

/**
 * Settings › How things get decided (12-23, owner; replaces "Pieces & criteria" and "Types"): what
 * has to be true before something reaches the product owner, by where the work came from. Edits
 * stay on the page until one save makes them a new version.
 */
export const DecisionRules: React.FC<{
  readOnly: boolean;
  /** Whether Home may file a bug by itself (a Hub setting, not part of the versions here). */
  homeReportsBugs: boolean;
}> = ({ readOnly, homeReportsBugs }) => {
  const { data, isError, refetch } = useGetDecisionRulesQuery();
  if (isError && !data)
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p className="m-0 text-base">{c.loadFailed}</p>
        <Button kind="tertiary" size="sm" onClick={() => void refetch()}>
          {c.retry}
        </Button>
      </div>
    );
  if (!data) return <InlineLoading description={c.loading} />;
  return (
    <div className="flex flex-col gap-6">
      <Page rules={data} readOnly={readOnly} reload={() => void refetch()} />
      <Bugs on={homeReportsBugs} readOnly={readOnly} />
    </div>
  );
};

const Page: React.FC<{ rules: Rules; readOnly: boolean; reload: () => void }> = ({
  rules,
  readOnly,
  reload,
}) => {
  const saved = useMemo(() => draftOf(rules), [rules]);
  // What is on the page, with the version it was started from: a newer one starts it afresh.
  const [edit, setEdit] = useState<{ from: Draft; now: Draft } | null>(null);
  const now = edit?.from === saved ? edit.now : saved;
  const setNow = (next: Draft) => {
    setNotice(null);
    setEdit({ from: saved, now: next });
  };
  const [notice, setNotice] = useState<SaveNoticeState | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [save, saving] = useSaveDecisionRulesMutation();
  const newId = useRef(0);

  const { changes, warnings, blocked } = useMemo(() => reviewDraft(saved, now), [saved, now]);
  const dirty = changes.length > 0 || blocked;
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const setList = (k: ListName, fn: (list: DraftCheck[]) => DraftCheck[]) =>
    setNow({ ...now, [k]: fn(now[k]) });
  const patch = (k: ListName, id: string, p: Partial<DraftCheck>) =>
    setList(k, list => list.map(x => (x.id === id ? { ...x, ...p } : x)));
  const onSave = async () => {
    try {
      const out = await save(bodyOf(now, rules.version)).unwrap();
      setNotice({ kind: "success", text: c.saved(out.version) });
    } catch (e) {
      setNotice({
        kind: "error",
        text: hubErrorMessage(e, c.saveFailed),
        conflict: isHubConflict(e),
      });
    }
  };
  const editing =
    panel?.kind === "check" ? now[panel.list].find(x => x.id === panel.id) : undefined;

  const table = (k: ListName) => (
    <CheckTable
      list={k}
      checks={now[k]}
      readOnly={readOnly}
      onOpen={id => setPanel({ kind: "check", list: k, id })}
      onPatch={(id, p) => patch(k, id, p)}
    />
  );

  return (
    <div className="relative flex flex-col gap-6" data-testid="hub-decision-rules">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-1">
          <h2 className="m-0 font-serif text-xl font-normal">{c.title}</h2>
          <p className="m-0 max-w-[720px] text-sm text-typography-700">{c.intro}</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm text-typography-700">{c.version(rules.version)}</span>
          <Button kind="tertiary" size="sm" onClick={() => setPanel({ kind: "history" })}>
            {c.history}
          </Button>
        </div>
      </div>

      {dirty && !readOnly && (
        <section
          aria-label={c.changes.title}
          data-testid="hub-decision-changes"
          className="sticky top-0 z-10 flex flex-col gap-3 border border-solid border-primary-500 bg-primary-50 p-4"
        >
          <strong className="text-md font-semibold">{c.changes.title}</strong>
          {changes.length > 0 && (
            <ul className="m-0 flex max-h-40 list-disc flex-col gap-1 overflow-y-auto pl-5 text-sm">
              {changes.map(text => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          )}
          {warnings.map(text => (
            <p key={text} className="m-0 text-sm font-semibold text-destructive-600">
              {text}
            </p>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button
              kind="primary"
              size="md"
              disabled={blocked || saving.isLoading}
              onClick={() => void onSave()}
            >
              {saving.isLoading ? c.saving : c.save(rules.version + 1)}
            </Button>
            <Button kind="tertiary" size="md" onClick={() => setNow(saved)}>
              {c.discard}
            </Button>
          </div>
        </section>
      )}
      {notice && (
        <SaveNotice
          notice={notice}
          testId="hub-decision-notice"
          onClose={() => setNotice(null)}
          onReloadLatest={() => {
            setNotice(null);
            reload();
          }}
        />
      )}

      {now.definitions && (
        <Definitions
          value={now.definitions}
          readOnly={readOnly}
          onChange={definitions => setNow({ ...now, definitions })}
          onWord={word => setPanel({ kind: "word", word })}
          onExample={at => setPanel({ kind: "example", at })}
        />
      )}

      <Card
        list="manual"
        checks={now.manual}
        actions={
          !readOnly && (
            <>
              <Button
                kind="tertiary"
                size="sm"
                onClick={() => setList("manual", l => l.map(x => ({ ...x, required: true })))}
              >
                {c.allRequired}
              </Button>
              <Button
                kind="tertiary"
                size="sm"
                onClick={() => setList("manual", l => l.map(x => ({ ...x, required: false })))}
              >
                {c.allOptional}
              </Button>
              <Button
                kind="tertiary"
                size="sm"
                onClick={() => setPanel({ kind: "check", list: "manual", id: null })}
              >
                {c.add}
              </Button>
            </>
          )
        }
        table={table("manual")}
      />

      <Card
        list="notes"
        checks={now.notes}
        before={
          <>
            <h4 className="m-0 text-base font-semibold">{c.whenTitle}</h4>
            <div className="flex flex-wrap gap-x-8 gap-y-4">
              {LIMIT_NAMES.map(k => (
                <TextInput
                  key={k}
                  id={`hub-decision-${k}`}
                  className="w-52 flex-none"
                  labelText={c.limits[k]}
                  type="number"
                  min={LIMIT_BOUNDS[k][0]}
                  max={LIMIT_BOUNDS[k][1]}
                  disabled={readOnly}
                  value={Number.isNaN(now.limits[k]) ? "" : String(now.limits[k])}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    setNow({
                      ...now,
                      limits: {
                        ...now.limits,
                        [k]: e.target.value === "" ? NaN : Number(e.target.value),
                      },
                    })
                  }
                />
              ))}
            </div>
            <p data-testid="hub-decision-plans" className="m-0 text-sm text-typography-700">
              {c.whenPlans}
            </p>
            <Checkbox
              id="hub-decision-candidateCards"
              labelText={c.cards}
              checked={now.limits.candidateCards}
              disabled={readOnly}
              onChange={(_e: unknown, { checked }: { checked: boolean }) =>
                setNow({ ...now, limits: { ...now.limits, candidateCards: checked } })
              }
            />
            <h4 className="m-0 text-base font-semibold">{c.containTitle}</h4>
          </>
        }
        actions={
          !readOnly && (
            <>
              <Button
                kind="tertiary"
                size="sm"
                onClick={() =>
                  setNow({ ...now, notes: now.manual.map(x => ({ ...x, who: undefined })) })
                }
              >
                {c.copyManual}
              </Button>
              <Button
                kind="tertiary"
                size="sm"
                onClick={() => setPanel({ kind: "check", list: "notes", id: null })}
              >
                {c.add}
              </Button>
            </>
          )
        }
        table={table("notes")}
      />

      {panel?.kind === "history" && (
        <HistoryPanel
          current={rules.version}
          readOnly={readOnly}
          onClose={() => setPanel(null)}
          onRestore={v => {
            const next = draftOf(v);
            // A version from before definitions has none to bring back: the page keeps its own.
            setNow({ ...next, definitions: next.definitions ?? now.definitions });
            setPanel(null);
            if (now.definitions && !next.definitions)
              setNotice({ kind: "info", text: c.panel.keptDefinitions });
          }}
        />
      )}
      {panel?.kind === "word" && now.definitions && (
        <WordPanel
          word={panel.word}
          value={now.definitions.words[panel.word]}
          readOnly={readOnly}
          onClose={() => setPanel(null)}
          onDone={value => {
            const d = now.definitions!;
            setNow({ ...now, definitions: { ...d, words: { ...d.words, [panel.word]: value } } });
            setPanel(null);
          }}
        />
      )}
      {panel?.kind === "example" && now.definitions && (
        <ExamplePanel
          example={panel.at === null ? undefined : now.definitions.examples[panel.at]}
          readOnly={readOnly}
          onClose={() => setPanel(null)}
          onDone={example => {
            const d = now.definitions!;
            const examples =
              panel.at === null
                ? [...d.examples, example]
                : d.examples.map((x, i) => (i === panel.at ? example : x));
            setNow({ ...now, definitions: { ...d, examples } });
            setPanel(null);
          }}
          onRemove={() => {
            const d = now.definitions!;
            const examples = d.examples.filter((_x, i) => i !== panel.at);
            setNow({ ...now, definitions: { ...d, examples } });
            setPanel(null);
          }}
        />
      )}
      {panel?.kind === "check" && (
        <CheckPanel
          key={`${panel.list}-${panel.id}`}
          list={panel.list}
          check={editing}
          readOnly={readOnly}
          onClose={() => setPanel(null)}
          onDone={words => {
            if (editing) patch(panel.list, editing.id, words);
            else {
              newId.current += 1;
              const id = `new-${newId.current}`;
              setList(panel.list, l => [
                ...l,
                {
                  id,
                  ...words,
                  required: false,
                  ...(panel.list === "manual" ? { who: "agent" as const } : {}),
                },
              ]);
            }
            setPanel(null);
          }}
          onRemove={() => {
            setList(panel.list, l => l.filter(x => x.id !== panel.id));
            setPanel(null);
          }}
        />
      )}
    </div>
  );
};

/**
 * Bugs: only the switch for now (moved from People & decisions). It saves at once and has no
 * version, because it isn't a check. The rules for where a bug goes wait for the owner.
 */
const Bugs: React.FC<{ on: boolean; readOnly: boolean }> = ({ on, readOnly }) => {
  const [update, saving] = useUpdateHubGeneralMutation();
  const held = useHeldValue(on);
  return (
    <SettingsCard title={c.bugs.title} about={c.bugs.about} testId="hub-decision-bugs">
      <div className="flex flex-col gap-1">
        <Checkbox
          id="hub-composer-reports-bugs"
          labelText={c.bugs.fromHome}
          checked={held.value}
          disabled={readOnly || saving.isLoading}
          onChange={(_e: unknown, { checked }: { checked: boolean }) =>
            void held.hold(checked, () =>
              runHubSaveOk(() => update({ composerReportsBugs: checked })),
            )
          }
        />
        <p className="m-0 max-w-[720px] text-sm text-typography-700">
          {held.value ? c.bugs.fromHomeOn : c.bugs.fromHomeOff}
        </p>
        {!readOnly && <p className="m-0 text-xs text-typography-700">{c.bugs.savesAtOnce}</p>}
      </div>
    </SettingsCard>
  );
};

/** One way work comes in: what it is, its checks, and what happens next. */
const Card: React.FC<{
  list: ListName;
  checks: DraftCheck[];
  before?: React.ReactNode;
  actions: React.ReactNode;
  table: React.ReactNode;
}> = ({ list, checks, before, actions, table }) => {
  const { data: roles } = useGetHubRolesQuery();
  return (
    <section
      aria-label={c[list].title}
      data-testid={`hub-decision-${list}`}
      className="flex flex-col border border-solid border-border-medium bg-white"
    >
      <div className="flex flex-col gap-3 px-4 pb-4 pt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h3 className="m-0 text-lg font-semibold">{c[list].title}</h3>
          <span className="text-sm text-typography-700">
            {c.count(requiredIn(checks), checks.length)}
          </span>
        </div>
        <p className="m-0 text-sm text-typography-700">{c[list].about}</p>
        {before}
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {table}
      <p className="m-0 bg-primary-50 px-4 py-3.5 text-sm">
        <strong className="font-semibold">{c.then}</strong> {c[list].then(whoDecides(roles))}
      </p>
    </section>
  );
};

const cell =
  "px-3 py-1.5 max-md:flex max-md:flex-col max-md:gap-1 max-md:p-0 max-md:before:text-xs max-md:before:text-typography-700 max-md:before:content-[attr(data-label)]";

const CheckTable: React.FC<{
  list: ListName;
  checks: DraftCheck[];
  readOnly: boolean;
  onOpen: (id: string) => void;
  onPatch: (id: string, p: Partial<DraftCheck>) => void;
}> = ({ list, checks, readOnly, onOpen, onPatch }) => (
  <table className="w-full table-fixed border-collapse text-sm max-md:block">
    <thead className="max-md:hidden">
      <tr className="bg-gray-200 text-left">
        <th className="w-[44%] px-4 py-2.5 font-semibold">{c.check}</th>
        <th className="w-[34%] px-3 py-2.5 font-semibold">{c.who}</th>
        <th className="w-[22%] px-3 py-2.5 font-semibold">{c.needed}</th>
      </tr>
    </thead>
    <tbody className="max-md:block">
      {checks.map(x => (
        <tr
          key={x.id}
          className="border-0 border-b border-solid border-border-light max-md:flex max-md:flex-col max-md:gap-2 max-md:p-4"
        >
          <th scope="row" className="py-1.5 pr-4 text-left font-normal max-md:-ml-4 max-md:p-0">
            <Button kind="ghost" size="sm" title={x.check} onClick={() => onOpen(x.id)}>
              {x.label}
            </Button>
          </th>
          <td data-label={c.who} className={cell}>
            {list === "notes" ? (
              <span className="text-typography-700">{c.notesWho}</span>
            ) : (
              <Select
                id={`hub-decision-who-${x.id}`}
                labelText={c.whoFor(x.label)}
                hideLabel
                size="sm"
                disabled={readOnly}
                value={x.who ?? "agent"}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                  onPatch(x.id, { who: e.target.value === "person" ? "person" : "agent" })
                }
              >
                <SelectItem value="person" text={c.person} />
                <SelectItem value="agent" text={c.agent} />
              </Select>
            )}
          </td>
          <td data-label={c.needed} className={cell}>
            <Select
              id={`hub-decision-needed-${list}-${x.id}`}
              labelText={c.neededFor(x.label)}
              hideLabel
              size="sm"
              disabled={readOnly}
              value={x.required ? "required" : "optional"}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                onPatch(x.id, { required: e.target.value === "required" })
              }
            >
              <SelectItem value="required" text={c.required} />
              <SelectItem value="optional" text={c.optional} />
            </Select>
          </td>
        </tr>
      ))}
    </tbody>
  </table>
);

const CheckPanel: React.FC<{
  list: ListName;
  check?: DraftCheck;
  readOnly: boolean;
  onClose: () => void;
  onDone: (words: { label: string; check: string }) => void;
  onRemove: () => void;
}> = ({ list, check, readOnly, onClose, onDone, onRemove }) => {
  const [label, setLabel] = useState(check?.label ?? "");
  const [what, setWhat] = useState(check?.check ?? "");
  const p = c.panel;
  return (
    <SidePanel title={(check ? p.edit : p.add)(c[list].title)} onClose={onClose}>
      <TextInput
        id="hub-decision-label"
        labelText={p.label}
        value={label}
        maxLength={200}
        disabled={readOnly}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => setLabel(e.target.value)}
      />
      <TextArea
        id="hub-decision-what"
        labelText={p.what}
        value={what}
        rows={6}
        maxLength={2000}
        disabled={readOnly}
        onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setWhat(e.target.value)}
      />
      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          <Button
            kind="primary"
            size="md"
            disabled={!label.trim() || !what.trim()}
            onClick={() => onDone({ label: label.trim(), check: what.trim() })}
          >
            {p.done}
          </Button>
          {check && (
            <Button kind="danger--tertiary" size="md" onClick={onRemove}>
              {p.remove}
            </Button>
          )}
        </div>
      )}
    </SidePanel>
  );
};

const HistoryPanel: React.FC<{
  current: number;
  readOnly: boolean;
  onClose: () => void;
  onRestore: (v: Rules) => void;
}> = ({ current, readOnly, onClose, onRestore }) => {
  const { data } = useGetDecisionRulesVersionsQuery();
  const [load, loading] = useLazyGetDecisionRulesVersionQuery();
  const [failed, setFailed] = useState(false);
  const p = c.panel;
  const restore = async (version: number) => {
    setFailed(false);
    const out = await load(version);
    if (out.data) onRestore(out.data);
    else setFailed(true);
  };
  return (
    <SidePanel title={c.history} onClose={onClose}>
      {!data && <InlineLoading description={c.loading} />}
      <ul className="m-0 flex list-none flex-col p-0">
        {(data ?? []).map(v => (
          <li
            key={v.version}
            className="flex items-center justify-between gap-3 border-0 border-b border-solid border-border-light py-3"
          >
            <div className="flex min-w-0 flex-col">
              <strong className="font-semibold">{c.version(v.version)}</strong>
              <span className="text-sm text-typography-700">
                {v.savedBy
                  ? p.savedBy(v.savedBy.name ?? p.someone, shortDate(v.savedAt))
                  : v.version === 1
                    ? p.firstVersion
                    : p.setUp}
              </span>
            </div>
            {v.version === current ? (
              <span className="text-sm font-semibold text-success-600">{p.inUse}</span>
            ) : (
              !readOnly && (
                <Button
                  kind="tertiary"
                  size="sm"
                  disabled={loading.isFetching}
                  onClick={() => void restore(v.version)}
                >
                  {p.restore}
                </Button>
              )
            )}
          </li>
        ))}
      </ul>
      {failed && (
        <p role="alert" className="m-0 text-sm text-destructive-600">
          {p.failed}
        </p>
      )}
      {!readOnly && <p className="m-0 text-sm text-typography-700">{p.restoreNote}</p>}
    </SidePanel>
  );
};

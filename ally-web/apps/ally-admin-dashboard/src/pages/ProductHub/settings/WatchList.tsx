import React, { useState } from "react";

import {
  Button,
  Field,
  InlineMessage,
  Input,
  Spinner,
  Tag,
  Textarea,
} from "@ally-ui-mono/design-system";
import {
  type HubWatchChange,
  type HubWatchDive,
  type HubWatchItem,
  type HubWatchKind,
  type HubWatchSource,
  useAddHubWatchMutation,
  useGetHubWatchListQuery,
  useLookHubWatchMutation,
  useRemoveHubWatchMutation,
} from "@api/productHubWatchList";

import { HubQueryState, hubWatch } from "../hubLive";
import { SaveDialog } from "./Metrics";
import { Hint, SettingsBlock, SettingsHead, SettingsPage, SubHead } from "./SettingsParts";
import { watchCopy as c } from "./watchCopy";
import { PickOne } from "../shelf/PickOne";
import { dayLabel } from "../shelf/prdWords";

const LATELY = 8;
/** A closer look takes under a minute: its page reads often while one runs. */
const LOOKING_MS = 5_000;

const running = (d: HubWatchDive) => d.status === "waiting" || d.status === "working";
const day = (at: string) => dayLabel(at.slice(0, 10));

type Open = { what: "add" } | { what: "look" | "remove"; item: HubWatchItem } | null;

const Away: React.FC<{ url: string; children: React.ReactNode }> = ({ url, children }) => (
  <a href={url} target="_blank" rel="noreferrer noopener" className="text-primary-500">
    {children}
  </a>
);

const Pages: React.FC<{ sources: HubWatchSource[] }> = ({ sources }) =>
  sources.length ? (
    <span className="text-sm text-typography-700">
      {c.sources}{" "}
      {sources.map((s, i) => (
        <React.Fragment key={s.url}>
          {i > 0 && ", "}
          <Away url={s.url}>{s.title || s.url}</Away>
        </React.Fragment>
      ))}
    </span>
  ) : null;

const Changes: React.FC<{ rows: (HubWatchChange & { name?: string })[] }> = ({ rows }) => (
  <ul className="m-0 flex list-none flex-col gap-3 p-0">
    {rows.map(r => (
      <li key={r.id} className="flex max-w-[720px] flex-col gap-0.5">
        <span className="flex items-center gap-2 text-sm text-typography-700">
          {r.name && <strong className="font-semibold text-typography-900">{r.name}</strong>}
          {dayLabel(r.day)}
          {r.big && <Tag tone="neutral">{c.big}</Tag>}
        </span>
        <span className="text-base text-typography-900">{r.text}</span>
        <Pages sources={r.sources} />
      </li>
    ))}
  </ul>
);

const Dive: React.FC<{ dive: HubWatchDive }> = ({ dive }) => (
  <div data-testid="hub-watch-dive" className="flex max-w-[720px] flex-col gap-1">
    <strong className="text-base font-semibold">{dive.question}</strong>
    <span className="text-sm text-typography-700">
      {c.asked(dive.askedByName, day(dive.createdAt))}
    </span>
    {running(dive) ? (
      <Spinner label={c.working} />
    ) : dive.status === "failed" ? (
      <Hint>{c.failed}</Hint>
    ) : (
      <>
        <p className="m-0 whitespace-pre-line text-base text-typography-900">{dive.text}</p>
        <Pages sources={dive.sources} />
      </>
    )}
  </div>
);

const ItemBlock: React.FC<{
  item: HubWatchItem;
  canEdit: boolean;
  onOpen: (what: "look" | "remove") => void;
}> = ({ item: i, canEdit, onOpen }) => (
  <SettingsBlock
    testId="hub-watch-item"
    title={i.name}
    summary={[
      c.kinds[i.kind],
      i.checkedAt ? c.checked(day(i.checkedAt)) : c.notChecked,
      ...(i.changes.length ? [c.changes(i.changes.length)] : []),
    ].join(" · ")}
  >
    <div className="flex flex-col gap-1">
      <SubHead>{c.why}</SubHead>
      <Hint>
        {i.why} {i.addedByName ? c.by(i.addedByName) : i.byAgent ? c.byAgent : ""}
      </Hint>
      {i.url && (
        <span className="text-sm">
          <Away url={i.url}>{c.site}</Away>
        </span>
      )}
    </div>
    <div className="flex flex-col gap-2">
      <SubHead>{c.changed}</SubHead>
      {i.changes.length ? <Changes rows={i.changes} /> : <Hint>{c.nothing}</Hint>}
    </div>
    {i.dives.length > 0 && (
      <div className="flex flex-col gap-4">
        <SubHead>{c.dives}</SubHead>
        {i.dives.map(d => (
          <Dive key={d.id} dive={d} />
        ))}
      </div>
    )}
    {canEdit && (
      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          size="sm"
          disabled={i.dives.some(running)}
          onClick={() => onOpen("look")}
        >
          {c.look}
        </Button>
        <Button variant="secondary" size="sm" onClick={() => onOpen("remove")}>
          {c.remove}
        </Button>
      </div>
    )}
  </SettingsBlock>
);

const KINDS = Object.entries(c.kinds).map(([value, label]) => ({ value, label }));

const AddDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<string>("competitor");
  const [url, setUrl] = useState("");
  const [why, setWhy] = useState("");
  const [add] = useAddHubWatchMutation();
  return (
    <SaveDialog
      title={c.form.addTitle}
      ready={!!name.trim()}
      done={c.added}
      save={() =>
        add({
          name: name.trim(),
          kind: kind as HubWatchKind,
          ...(url.trim() ? { url: url.trim() } : {}),
          ...(why.trim() ? { why: why.trim() } : {}),
        }).unwrap()
      }
      onClose={onClose}
    >
      <Field label={c.form.name} required>
        <Input value={name} maxLength={120} onChange={e => setName(e.target.value)} />
      </Field>
      <PickOne label={c.form.kind} value={kind} onValueChange={setKind} options={KINDS} />
      <Field label={c.form.url} hint={c.form.urlHint}>
        <Input value={url} maxLength={300} onChange={e => setUrl(e.target.value)} />
      </Field>
      <Field label={c.form.why}>
        <Textarea rows={2} value={why} maxLength={300} onChange={e => setWhy(e.target.value)} />
      </Field>
    </SaveDialog>
  );
};

const LookDialog: React.FC<{ item: HubWatchItem; onClose: () => void }> = ({ item, onClose }) => {
  const [question, setQuestion] = useState("");
  const [look] = useLookHubWatchMutation();
  return (
    <SaveDialog
      ready
      title={c.lookTitle(item.name)}
      go={c.lookGo}
      going={c.looking}
      done={c.started}
      save={() =>
        look({ id: item.id, ...(question.trim() ? { question: question.trim() } : {}) }).unwrap()
      }
      onClose={onClose}
    >
      <Field label={c.question} hint={c.questionHint}>
        <Textarea
          rows={3}
          value={question}
          maxLength={300}
          onChange={e => setQuestion(e.target.value)}
        />
      </Field>
      <Hint>{c.lookNote}</Hint>
    </SaveDialog>
  );
};

const RemoveDialog: React.FC<{ item: HubWatchItem; onClose: () => void }> = ({ item, onClose }) => {
  const [remove] = useRemoveHubWatchMutation();
  return (
    <SaveDialog
      danger
      ready
      title={c.removeTitle}
      go={c.removeGo}
      going={c.removing}
      done={c.removed}
      save={() => remove(item.id).unwrap()}
      onClose={onClose}
    >
      <p className="m-0 text-sm text-typography-900">{c.removeBody(item.name)}</p>
    </SaveDialog>
  );
};

/** 12-30 (owner): the outside world the agent keeps up with. What changed comes first. */
export const WatchListSettings: React.FC = () => {
  const [looking, setLooking] = useState(false);
  const query = useGetHubWatchListQuery(undefined, hubWatch(looking, LOOKING_MS));
  const [open, setOpen] = useState<Open>(null);
  const items = query.data?.items ?? [];
  const busy = items.some(i => i.dives.some(running));
  if (busy !== looking) setLooking(busy);
  const canEdit = !!query.data?.canEdit;
  const lately = items
    .flatMap(i => i.changes.map(x => ({ ...x, name: i.name })))
    .sort((a, b) => b.day.localeCompare(a.day))
    .slice(0, LATELY);
  const close = () => setOpen(null);
  return (
    <SettingsPage testId="hub-settings-watch-list">
      <SettingsHead title={c.title} intro={c.intro} />
      <HubQueryState query={query} loading={c.loading} failed={c.loadFailed}>
        {query.data && !query.data.on && (
          <InlineMessage tone="info">{canEdit ? c.off : c.offReader}</InlineMessage>
        )}
        {items.length ? (
          <>
            <section
              aria-label={c.lately}
              data-testid="hub-watch-lately"
              className="flex flex-col gap-3 border border-solid border-border-medium bg-white px-4 py-5"
            >
              <h3 className="m-0 text-lg font-semibold">{c.lately}</h3>
              {lately.length ? <Changes rows={lately} /> : <Hint>{c.noneLately}</Hint>}
            </section>
            <h3 className="m-0 pt-2 text-lg font-semibold">{c.onList}</h3>
            {items.map(i => (
              <ItemBlock
                key={i.id}
                item={i}
                canEdit={canEdit}
                onOpen={what => setOpen({ what, item: i })}
              />
            ))}
          </>
        ) : (
          <section
            data-testid="hub-watch-empty"
            className="flex flex-col gap-2 border border-solid border-border-medium bg-white p-6"
          >
            <h3 className="m-0 text-lg font-semibold">{c.emptyTitle}</h3>
            <p className="m-0 max-w-[720px] text-base text-typography-900">
              {canEdit ? c.empty : c.emptyReader}
            </p>
          </section>
        )}
        {canEdit && (
          <div>
            <Button
              variant={items.length ? "secondary" : "primary"}
              onClick={() => setOpen({ what: "add" })}
            >
              {c.add}
            </Button>
          </div>
        )}
      </HubQueryState>
      {open?.what === "add" && <AddDialog onClose={close} />}
      {open?.what === "look" && <LookDialog item={open.item} onClose={close} />}
      {open?.what === "remove" && <RemoveDialog item={open.item} onClose={close} />}
    </SettingsPage>
  );
};

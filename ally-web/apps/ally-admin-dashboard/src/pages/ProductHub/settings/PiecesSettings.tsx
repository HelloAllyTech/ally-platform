import React, { useCallback, useState } from "react";

import { Link, useSearchParams } from "react-router-dom";

import { SelectItem } from "@ally-ui-mono/ui-shared";
import {
  HUB_AGENTS,
  HubAgent,
  HubExpertiseTag,
  HubPiece,
  HubSettings,
  useCreateHubPieceMutation,
  useGetHubSettingsQuery,
  useUpdateHubPieceMutation,
} from "@api/productHub";

import {
  agentLabel,
  hubCopy,
  personName,
  pieceShownName,
  requirementLabel,
  shortDate,
} from "../copy";
import { Button } from "../HubButton";
import { Checkbox, TextInput, Select, Modal } from "../HubControls";
import { hubPath } from "../hubRoutes";
import { CheckDialog, CriteriaEditor, DraftCriterion } from "./CriteriaEditor";
import { keyFromName, runHubSave } from "./feedback";

const c = hubCopy.criteria;

/** The version line: "Version 3 · edited by Sandeep · 4 Dec". */
export const versionLine = (piece: HubPiece): string | null =>
  piece.criteria.version == null
    ? null
    : hubCopy.settings.edited(
        piece.criteria.version,
        piece.criteria.editedBy ? personName(piece.criteria.editedBy) : null,
        shortDate(piece.criteria.editedAt),
      );

const NewPieceDialog: React.FC<{
  tags: HubExpertiseTag[];
  onClose: () => void;
  onCreated: (key: string) => void;
}> = ({ tags, onClose, onCreated }) => {
  const [createPiece, state] = useCreateHubPieceMutation();
  const [name, setName] = useState("");
  const [agent, setAgent] = useState<HubAgent>("idea");
  const [first, setFirst] = useState<DraftCriterion | null>(null);
  const [editingFirst, setEditingFirst] = useState(false);
  const key = keyFromName(name);

  if (editingFirst) {
    return (
      <CheckDialog
        heading={c.firstCheck}
        initial={first}
        tags={tags}
        onClose={() => setEditingFirst(false)}
        onSave={item => {
          setFirst({ ...item, required: true });
          setEditingFirst(false);
        }}
      />
    );
  }

  return (
    <Modal
      open
      modalHeading={c.newPiece}
      primaryButtonText={hubCopy.settings.save}
      secondaryButtonText={hubCopy.settings.cancel}
      primaryButtonDisabled={!key || !first || state.isLoading}
      onRequestSubmit={async () => {
        if (!first) return;
        const ok = await runHubSave(() =>
          createPiece({ key, name: name.trim(), agent, criteria: [first] }),
        );
        if (ok) onCreated(key);
      }}
      onRequestClose={onClose}
      size="sm"
    >
      <div className="flex flex-col gap-4">
        <TextInput
          id="hub-new-piece-name"
          labelText={`${c.pieceName} *`}
          value={name}
          maxLength={120}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setName(e.target.value)}
        />
        <Select
          id="hub-new-piece-agent"
          labelText={c.interviewedBy}
          value={agent}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
            setAgent(e.target.value as HubAgent)
          }
        >
          {HUB_AGENTS.map(a => (
            <SelectItem key={a} value={a} text={agentLabel[a]} />
          ))}
        </Select>
        <div className="flex flex-col gap-2">
          <span className="text-base">{c.firstCheck} *</span>
          {first ? <span className="text-base">{first.label}</span> : null}
          <Button
            kind="tertiary"
            size="sm"
            className="self-start"
            onClick={() => setEditingFirst(true)}
          >
            {first ? c.editCheck : c.addCheck}
          </Button>
        </div>
      </div>
    </Modal>
  );
};

/** The selected piece's agent, default expertise and checks (the right side). */
const PieceDetail: React.FC<{
  piece: HubPiece;
  settings: HubSettings;
  readOnly: boolean;
  onDirtyChange: (dirty: boolean) => void;
}> = ({ piece, settings, readOnly, onDirtyChange }) => {
  const [updatePiece, state] = useUpdateHubPieceMutation();
  const { refetch } = useGetHubSettingsQuery();
  const tags = settings.expertise;
  const busy = readOnly || state.isLoading;
  const used = piece.usedByTypes.filter(u => u.requirement !== "not_used");
  const typeName = (id: string) => settings.types.find(t => t.id === id)?.name ?? "";
  const line = versionLine(piece);

  const toggleTag = (id: string) => {
    const next = piece.defaultExpertiseTagIds.includes(id)
      ? piece.defaultExpertiseTagIds.filter(t => t !== id)
      : [...piece.defaultExpertiseTagIds, id];
    void runHubSave(() => updatePiece({ id: piece.id, defaultExpertiseTagIds: next }));
  };

  return (
    <section
      aria-label={piece.name}
      className="flex min-w-0 flex-[999_1_480px] flex-col gap-4 p-5"
      data-testid="hub-piece-detail"
    >
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="m-0 flex-auto text-lg font-medium">
          {pieceShownName(piece)}
          {piece.archived && (
            <span className="ml-2 text-base font-normal text-typography-700">· {c.archived}</span>
          )}
        </h3>
        {line && (
          <span className="text-sm text-typography-700" data-testid="hub-piece-version">
            {line}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-end gap-6 text-base">
        <Select
          id="hub-piece-agent"
          labelText={c.interviewedBy}
          size="sm"
          value={piece.agent}
          disabled={busy}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
            void runHubSave(() => updatePiece({ id: piece.id, agent: e.target.value as HubAgent }))
          }
        >
          {HUB_AGENTS.map(a => (
            <SelectItem key={a} value={a} text={agentLabel[a]} />
          ))}
        </Select>
        <fieldset className="flex min-w-0 flex-col gap-1">
          <legend className="mb-1 text-xs text-typography-700">{c.defaultExpertise}</legend>
          {/* A phone wraps these (a pick-several list, 12-18) instead of scrolling sideways. */}
          <div className="flex gap-2 overflow-x-auto whitespace-nowrap max-md:flex-wrap max-md:overflow-visible">
            {tags
              .filter(t => !t.archived || piece.defaultExpertiseTagIds.includes(t.id))
              .map(tag => {
                const on = piece.defaultExpertiseTagIds.includes(tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    aria-pressed={on}
                    disabled={busy}
                    onClick={() => toggleTag(tag.id)}
                    className={`shrink-0 px-2.5 py-1 text-sm disabled:cursor-default ${
                      on
                        ? "bg-primary-100 text-primary-700"
                        : "border border-border-medium bg-gray-50 text-typography-700"
                    }`}
                  >
                    {tag.name}
                  </button>
                );
              })}
          </div>
        </fieldset>
        <Checkbox
          id="hub-piece-idea-owner"
          labelText={c.ideaOwnerToo}
          checked={piece.ideaOwnerAnswers}
          disabled={busy}
          onChange={(_e: unknown, { checked }: { checked: boolean }) =>
            void runHubSave(() => updatePiece({ id: piece.id, ideaOwnerAnswers: checked }))
          }
        />
      </div>

      <CriteriaEditor
        piece={piece}
        tags={tags}
        readOnly={readOnly}
        onDirtyChange={onDirtyChange}
        onReloadLatest={() => void refetch()}
      />

      <div className="border-t border-border-light pt-4">
        <div className="mb-2 text-base font-medium">{c.requiredFor}</div>
        <div className="flex flex-wrap gap-2 text-sm">
          {settings.types
            .filter(t => !t.archived)
            .map(t => ({
              typeId: t.id,
              requirement:
                piece.usedByTypes.find(u => u.typeId === t.id)?.requirement ?? "not_used",
            }))
            .map(u => (
              <span
                key={u.typeId}
                className={
                  u.requirement === "required"
                    ? "bg-success-50 px-2.5 py-1 text-success-600"
                    : "border border-border-medium bg-gray-50 px-2.5 py-[3px] text-typography-700"
                }
              >
                {typeName(u.typeId)} · {requirementLabel[u.requirement].toLowerCase()}
              </span>
            ))}
        </div>
        <Link to={hubPath.settings("types")} className="mt-2 inline-block text-sm">
          {c.editInTypes}
        </Link>
      </div>

      {!readOnly && !piece.archived && (
        <div className="flex flex-wrap items-center gap-3 border-t border-border-light pt-4">
          <Button
            kind="ghost"
            size="sm"
            disabled={used.length > 0 || state.isLoading}
            onClick={() => void runHubSave(() => updatePiece({ id: piece.id, archived: true }))}
          >
            {c.archivePiece}
          </Button>
          {used.length > 0 && (
            <span className="text-xs text-typography-700">{c.archiveBlocked}</span>
          )}
        </div>
      )}
    </section>
  );
};

/**
 * Settings › Pieces & criteria (design canvas board "SettingsCriteria"), master–detail: the pieces
 * on the left with their check counts, the selected one on the right. `?piece=<key>` keeps the
 * selection in the address, so a link opens the same piece.
 */
export const PiecesSettings: React.FC<{ settings: HubSettings; readOnly: boolean }> = ({
  settings,
  readOnly,
}) => {
  const [params, setParams] = useSearchParams();
  const [dirty, setDirty] = useState(false);
  const [creating, setCreating] = useState(false);
  const pieces = [...settings.pieces].sort(
    (a, b) => Number(a.archived) - Number(b.archived) || a.position - b.position,
  );
  const selected = pieces.find(x => x.key === params.get("piece")) ?? pieces[0] ?? null;
  const onDirtyChange = useCallback((d: boolean) => setDirty(d), []);

  const select = (key: string) => {
    if (key === selected?.key) return;
    if (dirty && !window.confirm(c.leaveWarning)) return;
    setParams(prev => {
      const next = new URLSearchParams(prev);
      next.set("piece", key);
      return next;
    });
  };

  return (
    <div className="flex flex-col gap-4" data-testid="hub-settings-criteria">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="m-0 flex-auto text-xl font-medium">{c.title}</h2>
        {!readOnly && (
          <Button kind="tertiary" size="md" onClick={() => setCreating(true)}>
            {c.newPiece}
          </Button>
        )}
      </div>
      <p className="m-0 text-base text-typography-700">{c.intro}</p>
      <div className="flex flex-wrap border border-border-light bg-white">
        <ul
          aria-label={c.pieces}
          className="m-0 w-full list-none border-b border-border-light p-0 md:max-w-[260px] md:flex-[1_1_220px] md:border-b-0 md:border-r"
        >
          {pieces.map((piece, i) => {
            const on = piece.id === selected?.id;
            return (
              <li key={piece.id}>
                <button
                  type="button"
                  aria-current={on ? "true" : undefined}
                  onClick={() => select(piece.key)}
                  className={`flex w-full justify-between gap-3 px-4 py-3.5 text-left text-base ${
                    i ? "border-t border-border-light" : ""
                  } ${on ? "bg-primary-50 font-medium shadow-[inset_3px_0_0_theme(colors.primary.500)]" : "hover:bg-gray-50"} ${
                    piece.archived ? "text-typography-700" : ""
                  }`}
                >
                  <span className="line-clamp-3 min-w-0 break-words" title={piece.name}>
                    {pieceShownName(piece)}
                  </span>
                  <span
                    className="shrink-0 font-normal text-typography-700"
                    aria-label={c.checks(piece.criteria.count)}
                  >
                    {piece.criteria.count}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {selected && (
          <PieceDetail
            key={selected.id}
            piece={selected}
            settings={settings}
            readOnly={readOnly}
            onDirtyChange={onDirtyChange}
          />
        )}
      </div>
      {creating && (
        <NewPieceDialog
          tags={settings.expertise}
          onClose={() => setCreating(false)}
          onCreated={key => {
            setCreating(false);
            setParams({ piece: key });
          }}
        />
      )}
    </div>
  );
};

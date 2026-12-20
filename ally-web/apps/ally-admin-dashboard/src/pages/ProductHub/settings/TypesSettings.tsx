import React, { useEffect, useMemo, useState } from "react";

import { SelectItem } from "@ally-ui-mono/ui-shared";
import {
  HUB_REQUIREMENTS,
  HubMatrixCell,
  HubRequirement,
  HubSettings,
  hubErrorMessage,
  isHubConflict,
  useGetHubSettingsQuery,
  useSaveHubMatrixMutation,
} from "@api/productHub";

import { Button } from "../HubButton";
import { SaveNotice, SaveNoticeState } from "./SaveNotice";
import { hubCopy, personName, pieceShownName, requirementLabel, shortDate } from "../copy";
import { Select } from "../HubControls";

const t = hubCopy.types;

/** `typeId → pieceId → requirement`, every pair filled (a missing cell is "Not used"). */
export type MatrixGrid = Record<string, Record<string, HubRequirement>>;

export const gridFromSettings = (settings: HubSettings): MatrixGrid => {
  const grid: MatrixGrid = {};
  settings.types.forEach(type => {
    grid[type.id] = {};
    settings.pieces.forEach(piece => {
      grid[type.id][piece.id] = "not_used";
    });
  });
  settings.matrix?.cells.forEach(cell => {
    if (grid[cell.typeId]) grid[cell.typeId][cell.pieceId] = cell.requirement;
  });
  return grid;
};

/** What the API stores: every cell but "Not used". */
export const cellsFromGrid = (grid: MatrixGrid): HubMatrixCell[] =>
  Object.entries(grid).flatMap(([typeId, row]) =>
    Object.entries(row)
      .filter(([, requirement]) => requirement !== "not_used")
      .map(([pieceId, requirement]) => ({ typeId, pieceId, requirement })),
  );

/**
 * Types (not archived) with no Required piece. ally-be refuses these too; saying it here first
 * spares a round trip. "Required if it has screens" doesn't count: an idea without screens would
 * then need nothing.
 */
export const typesWithoutRequired = (settings: HubSettings, grid: MatrixGrid): string[] =>
  settings.types
    .filter(type => !type.archived)
    .filter(type => !Object.values(grid[type.id] ?? {}).includes("required"))
    .map(type => type.name);

/**
 * Settings › Types: the types × pieces table, each cell one of four plain values. Edits stay here
 * until "Save as a new version", which makes a new version (plan.md HP5) [FP-0959].
 */
export const TypesSettings: React.FC<{ settings: HubSettings; readOnly: boolean }> = ({
  settings,
  readOnly,
}) => {
  const base = useMemo(() => gridFromSettings(settings), [settings]);
  const [grid, setGrid] = useState<MatrixGrid>(base);
  const [notice, setNotice] = useState<SaveNoticeState | null>(null);
  const [save, state] = useSaveHubMatrixMutation();
  const { refetch } = useGetHubSettingsQuery();
  useEffect(() => setGrid(base), [base]);

  const types = settings.types.filter(type => !type.archived);
  const pieces = settings.pieces.filter(piece => !piece.archived);
  const dirty = JSON.stringify(grid) !== JSON.stringify(base);
  const missing = typesWithoutRequired(settings, grid);
  const matrix = settings.matrix;

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const onSave = async () => {
    if (!matrix) return;
    setNotice(null);
    try {
      const result = await save({
        baseVersion: matrix.version,
        cells: cellsFromGrid(grid),
      }).unwrap();
      setNotice({
        kind: result.created ? "success" : "info",
        text: result.created ? t.savedVersion(result.version) : t.nothingChanged,
      });
    } catch (error) {
      setNotice(
        isHubConflict(error)
          ? { kind: "error", text: hubCopy.settings.conflict, conflict: true }
          : { kind: "error", text: hubErrorMessage(error, hubCopy.settings.saveFailed) },
      );
    }
  };

  return (
    <div className="flex flex-col gap-4" data-testid="hub-settings-types">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="m-0 flex-auto text-xl font-medium">{t.title}</h2>
        {matrix && (
          <span className="text-sm text-typography-700" data-testid="hub-matrix-version">
            {hubCopy.settings.edited(
              matrix.version,
              matrix.editedBy ? personName(matrix.editedBy) : null,
              shortDate(matrix.editedAt),
            )}
          </span>
        )}
      </div>
      <p className="m-0 text-base text-typography-700">{t.intro}</p>
      {types.length === 0 ? (
        <p className="m-0 border border-border-light bg-white p-5 text-base">{t.empty}</p>
      ) : (
        // 12-18: on a phone each type is a card, its pieces one per line with their choice
        // (nothing scrolls sideways); from md, the matrix.
        <div className="relative border border-border-light bg-white md:overflow-x-auto max-md:border-0 max-md:bg-transparent">
          <table
            className="w-full border-collapse text-base max-md:flex max-md:flex-col max-md:gap-3"
            data-testid="hub-matrix"
          >
            <thead className="max-md:hidden">
              <tr className="bg-gray-200 text-left">
                <th className="sticky left-0 bg-gray-200 px-4 py-2.5 font-semibold">{t.type}</th>
                {pieces.map(piece => (
                  <th key={piece.id} className="whitespace-nowrap px-3 py-2.5 font-semibold">
                    {pieceShownName(piece)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="max-md:contents">
              {types.map(type => (
                <tr
                  key={type.id}
                  className="border-t border-border-light max-md:flex max-md:flex-col max-md:gap-2 max-md:border max-md:bg-white max-md:p-4"
                >
                  <th
                    scope="row"
                    className="sticky left-0 whitespace-nowrap bg-white px-4 py-2 text-left font-normal max-md:static max-md:p-0 max-md:text-lg max-md:font-semibold"
                  >
                    {type.name}
                  </th>
                  {pieces.map(piece => {
                    const value = grid[type.id]?.[piece.id] ?? "not_used";
                    return (
                      <td
                        key={piece.id}
                        data-label={pieceShownName(piece)}
                        className={`${readOnly ? "px-3 py-2" : "min-w-[13rem] px-2 py-1.5"} max-md:flex max-md:min-w-0 max-md:flex-col max-md:gap-1 max-md:p-0 max-md:before:text-sm max-md:before:text-typography-700 max-md:before:content-[attr(data-label)]`}
                      >
                        {readOnly ? (
                          <span className={value === "not_used" ? "text-typography-700" : ""}>
                            {requirementLabel[value]}
                          </span>
                        ) : (
                          <Select
                            id={`hub-cell-${type.id}-${piece.id}`}
                            labelText={t.cellLabel(type.name, piece.name)}
                            hideLabel
                            size="sm"
                            value={value}
                            onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                              setGrid(g => ({
                                ...g,
                                [type.id]: {
                                  ...g[type.id],
                                  [piece.id]: e.target.value as HubRequirement,
                                },
                              }))
                            }
                          >
                            {HUB_REQUIREMENTS.map(r => (
                              <SelectItem key={r} value={r} text={requirementLabel[r]} />
                            ))}
                          </Select>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!readOnly && dirty && (
        <div
          role="region"
          aria-label={t.unsaved}
          className="flex flex-col gap-3 border border-primary-500 bg-primary-50 p-4"
        >
          <p className="m-0 text-base font-medium">{t.unsaved}</p>
          <p className="m-0 text-base">{hubCopy.criteria.keepVersionNote}</p>
          {missing.map(name => (
            <p key={name} className="m-0 text-base text-danger">
              {t.needsRequired(name)}
            </p>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button
              kind="primary"
              size="md"
              disabled={state.isLoading || missing.length > 0 || !matrix}
              onClick={() => void onSave()}
            >
              {t.save}
            </Button>
            <Button kind="secondary" size="md" onClick={() => setGrid(base)}>
              {t.discard}
            </Button>
          </div>
        </div>
      )}
      {notice && (
        <SaveNotice
          notice={notice}
          testId="hub-matrix-notice"
          onClose={() => setNotice(null)}
          onReloadLatest={() => {
            setNotice(null);
            void refetch();
          }}
        />
      )}
    </div>
  );
};

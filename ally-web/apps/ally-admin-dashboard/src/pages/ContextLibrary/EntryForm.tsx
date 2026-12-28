import React, { useMemo, useState } from "react";

import { toast } from "sonner";

import {
  Button,
  Checkbox,
  Field,
  Input,
  Textarea,
  Tooltip,
  TooltipProvider,
} from "@ally-ui-mono/design-system";
import { useCreateContextChunkMutation, useUpdateContextChunkMutation } from "@api";
import { TooltipIcon } from "@assets";
import { en } from "@constants";
import {
  ContextAttributeSpec,
  ContextChunk,
  ContextCollection,
  ContextEntryInput,
  ContextGateFinding,
} from "@types";

import { AudiencePicker, audienceBody, audienceOf, audienceValid } from "./AudiencePicker";
import {
  EntryHint,
  findingMessage,
  findingsFromError,
  humanise,
  textHints,
} from "./contextLibraryFormat";
import { useContextLibraryScope } from "./contextLibraryScope";
import { AudienceBadge, Chip } from "./ContextLibraryUi";

/** ally-be CL_BODY_MAX_CHARS. */
export const BODY_MAX_CHARS = 6_000;

interface EntryFormProps {
  collection: ContextCollection;
  /** Editing this entry; absent for a new one. */
  initial?: ContextChunk;
  onSaved: (chunk: ContextChunk) => void;
  onCancel: () => void;
}

type FacetValues = Record<string, string[]>;

const toList = (value: unknown): string[] =>
  Array.isArray(value) ? value.map(String) : value ? [String(value)] : [];

const HelpTip: React.FC<{ label: string }> = ({ label }) => (
  <TooltipProvider>
    <Tooltip label={label}>
      <Button variant="ghost" size="sm" iconOnly aria-label={label} icon={<TooltipIcon />} />
    </Tooltip>
  </TooltipProvider>
);

/**
 * A written entry, with fields generated from the collection's profile: the statement (with a
 * live count against the profile's limit), the full text, facets as chips from their
 * vocabularies, the profile's attributes, and Pin. Live hints mirror the backend's cheap
 * checks; the server's findings on a 400 appear beside the field they name.
 */
export const EntryForm: React.FC<EntryFormProps> = ({ collection, initial, onSaved, onCancel }) => {
  const strings = en.contextLibrary.entry;
  // An organisation's admin writes through the organisation routes: the entry is theirs.
  const { tenantId, orgNames } = useContextLibraryScope();
  // A platform admin chooses who it reaches; an organisation's own entry reaches only it.
  const choosesAudience = !tenantId;
  const audienceLocked = Boolean(initial?.ownerTenantId);
  const [audience, setAudience] = useState(() => audienceOf(initial));
  const [statement, setStatement] = useState(initial?.statement ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [facets, setFacets] = useState<FacetValues>(() =>
    Object.fromEntries(
      Object.keys(collection.facets).map(key => [key, toList(initial?.facets?.[key])]),
    ),
  );
  const [attributes, setAttributes] = useState<Record<string, unknown>>(
    () => initial?.attributes ?? {},
  );
  const [pinned, setPinned] = useState(initial?.pinned ?? false);
  const [findings, setFindings] = useState<ContextGateFinding[]>([]);
  const [create, createState] = useCreateContextChunkMutation();
  const [update, updateState] = useUpdateContextChunkMutation();
  const saving = createState.isLoading || updateState.isLoading;

  const hints = useMemo(() => {
    const all: EntryHint[] = [
      ...textHints("statement", statement, collection.statementMaxChars),
      ...textHints("body", body, BODY_MAX_CHARS),
    ];
    for (const [key, spec] of Object.entries(collection.attributes)) {
      const value = attributes[key];
      if (spec.type === "text" && typeof value === "string") {
        all.push(...textHints(key, value, spec.maxChars));
      }
    }
    return all;
  }, [attributes, body, collection.attributes, collection.statementMaxChars, statement]);

  const hintFor = (field: string) =>
    hints
      .filter(h => h.field === field)
      .map(h => h.message)
      .join(" ");
  const fieldNames = useMemo(
    () =>
      new Set([
        "statement",
        "body",
        ...Object.keys(collection.facets),
        ...Object.keys(collection.attributes),
      ]),
    [collection.attributes, collection.facets],
  );
  const findingFor = (field: string) =>
    findings
      .filter(f => f.field === field)
      .map(findingMessage)
      .join(" ");
  const otherFindings = findings.filter(f => !f.field || !fieldNames.has(f.field));

  const toggleFacet = (key: string, value: string, multi: boolean) =>
    setFacets(previous => {
      const current = previous[key] ?? [];
      const has = current.includes(value);
      const next = multi
        ? has
          ? current.filter(v => v !== value)
          : [...current, value]
        : has
          ? []
          : [value];
      return { ...previous, [key]: next };
    });

  const buildEntry = (): ContextEntryInput => {
    const facetBody: Record<string, string | string[]> = {};
    for (const [key, spec] of Object.entries(collection.facets)) {
      const values = facets[key] ?? [];
      if (spec.multi) {
        // An edit sends an emptied multi-value facet as [], so the server clears it.
        if (values.length || initial) facetBody[key] = values;
      } else if (values[0]) {
        facetBody[key] = values[0];
      }
    }
    const attributeBody: Record<string, unknown> = {};
    for (const [key, spec] of Object.entries(collection.attributes)) {
      const value = attributes[key];
      if (value === undefined || value === "") continue;
      if (spec.type === "text[]") {
        const list = toList(value).filter(item => item.trim());
        if (list.length) attributeBody[key] = list;
      } else {
        attributeBody[key] = value;
      }
    }
    return {
      statement: statement.trim(),
      body: body.trim() ? body : null,
      facets: facetBody,
      attributes: attributeBody,
      pinned,
      ...(choosesAudience && !audienceLocked ? audienceBody(audience) : {}),
    };
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!statement.trim()) {
      setFindings([{ reason: "missing_statement", field: "statement" }]);
      return;
    }
    if (choosesAudience && !audienceLocked && !audienceValid(audience)) return;
    setFindings([]);
    try {
      const entry = buildEntry();
      const saved = initial
        ? await update({ code: initial.code, entry, tenantId }).unwrap()
        : await create({ collectionId: collection.id, entry, tenantId }).unwrap();
      toast.success(strings.saved(saved.code));
      onSaved(saved);
    } catch (error) {
      const serverFindings = findingsFromError(error);
      setFindings(serverFindings);
      toast.error(strings.saveFailed);
    }
  };

  const renderAttribute = (key: string, spec: ContextAttributeSpec) => {
    const value = attributes[key];
    const set = (next: unknown) => setAttributes(previous => ({ ...previous, [key]: next }));
    const invalidText = findingFor(key);
    const warnText = hintFor(key);
    const counter =
      spec.maxChars && typeof value === "string"
        ? strings.chars(value.length, spec.maxChars)
        : undefined;
    switch (spec.type) {
      case "enum":
        return (
          <fieldset key={key} className="space-y-1">
            <legend className="text-xs text-typography-700">{spec.label}</legend>
            <div className="flex flex-wrap gap-1">
              {(spec.values ?? []).map(option => (
                <Chip
                  key={option}
                  pressed={value === option}
                  onClick={() => set(value === option ? undefined : option)}
                >
                  {humanise(option)}
                </Chip>
              ))}
            </div>
            {invalidText && <p className="text-xs text-red-700">{invalidText}</p>}
          </fieldset>
        );
      case "bool":
        return (
          <Checkbox key={key} label={spec.label} checked={value === true} onCheckedChange={set} />
        );
      case "text[]":
        return (
          <Field
            key={key}
            id={`cl-attr-${key}`}
            label={spec.label}
            hint={strings.textListHelp}
            error={invalidText}
          >
            <Textarea
              rows={3}
              value={toList(value).join("\n")}
              onChange={e => set(e.target.value.split("\n"))}
            />
          </Field>
        );
      case "text":
      default:
        return (
          <Field
            key={key}
            id={`cl-attr-${key}`}
            label={spec.label}
            hint={!invalidText && warnText ? warnText : counter}
            error={invalidText}
          >
            <Textarea
              rows={spec.maxChars && spec.maxChars <= 200 ? 2 : 3}
              value={typeof value === "string" ? value : ""}
              onChange={e => set(e.target.value)}
            />
          </Field>
        );
    }
  };

  const statementInvalid = findingFor("statement");
  const statementHint = hintFor("statement");

  return (
    <form onSubmit={submit} className="space-y-5" noValidate data-testid="cl-entry-form">
      {otherFindings.length > 0 && (
        <ul
          role="alert"
          className="rounded border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700"
        >
          {otherFindings.map((f, i) => (
            <li key={i}>
              {f.field ? `${humanise(f.field)}: ` : ""}
              {findingMessage(f)}
            </li>
          ))}
        </ul>
      )}

      <div>
        <div className="mb-1 flex items-center gap-1 text-xs text-typography-700">
          <span>{strings.statement}</span>
          <HelpTip label={strings.statementHelp} />
        </div>
        <Field
          id="cl-entry-statement"
          label={strings.statement}
          hint={
            !statementInvalid && statementHint
              ? statementHint
              : strings.chars(statement.length, collection.statementMaxChars)
          }
          error={statementInvalid}
        >
          <Textarea rows={2} value={statement} onChange={e => setStatement(e.target.value)} />
        </Field>
      </div>

      <div>
        <div className="mb-1 flex items-center gap-1 text-xs text-typography-700">
          <span>{strings.body}</span>
          <HelpTip label={strings.bodyHelp} />
        </div>
        <Field
          id="cl-entry-body"
          label={strings.body}
          hint={
            !findingFor("body") && hintFor("body")
              ? hintFor("body")
              : body
                ? strings.chars(body.length, BODY_MAX_CHARS)
                : undefined
          }
          error={findingFor("body")}
        >
          <Textarea rows={5} value={body} onChange={e => setBody(e.target.value)} />
        </Field>
      </div>

      {Object.entries(collection.facets).map(([key, spec]) => {
        const invalidText = findingFor(key);
        if (!spec.values?.length) {
          return (
            <Field
              key={key}
              id={`cl-facet-${key}`}
              label={spec.label}
              hint={strings.freeTextHelp}
              error={invalidText}
            >
              <Input
                value={(facets[key] ?? []).join(", ")}
                onChange={e =>
                  setFacets(previous => ({
                    ...previous,
                    [key]: e.target.value
                      .split(",")
                      .map(v => v.trim())
                      .filter(Boolean),
                  }))
                }
              />
            </Field>
          );
        }
        return (
          <fieldset key={key} className="space-y-1">
            <legend className="text-xs text-typography-700">{spec.label}</legend>
            <div className="flex flex-wrap gap-1">
              {spec.values.map(option => (
                <Chip
                  key={option}
                  pressed={(facets[key] ?? []).includes(option)}
                  onClick={() => toggleFacet(key, option, spec.multi)}
                >
                  {humanise(option)}
                </Chip>
              ))}
            </div>
            {invalidText && <p className="text-xs text-red-700">{invalidText}</p>}
          </fieldset>
        );
      })}

      {Object.entries(collection.attributes)
        .filter(([, spec]) => spec.shown !== false)
        .map(([key, spec]) => renderAttribute(key, spec))}

      {choosesAudience &&
        (audienceLocked && initial ? (
          <div className="space-y-1">
            <p className="text-xs text-typography-700">{en.contextLibrary.audience.pickerLabel}</p>
            <AudienceBadge chunk={initial} orgNames={orgNames} />
            <p className="text-xs text-typography-600">
              {en.contextLibrary.audience.ownedByOrganisation}
            </p>
          </div>
        ) : (
          <AudiencePicker value={audience} onChange={setAudience} orgNames={orgNames} />
        ))}

      <div className="flex items-center gap-1">
        <Checkbox label={strings.pinned} checked={pinned} onCheckedChange={setPinned} />
        <HelpTip label={strings.pinnedHelp} />
      </div>

      <div className="flex justify-end gap-2 border-t border-border-light pt-3">
        <Button variant="ghost" onClick={onCancel}>
          {strings.cancel}
        </Button>
        <Button
          type="submit"
          disabled={saving || (choosesAudience && !audienceLocked && !audienceValid(audience))}
        >
          {saving ? strings.saving : strings.save}
        </Button>
      </div>
    </form>
  );
};

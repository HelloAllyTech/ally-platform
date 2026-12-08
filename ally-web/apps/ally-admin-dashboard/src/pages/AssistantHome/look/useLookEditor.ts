import { useCallback, useEffect, useRef, useState } from "react";

import {
  useEditWorkingCopyFieldMutation,
  useGetBotPageQuery,
  useGetChatbotWorkingCopyQuery,
  useGetPendingChangesQuery,
  useUpdateBotPageBrandMutation,
} from "@api";

import { PRESETS } from "../../../botPage/look/presets";
import { textOnColour } from "../../../botPage/look/style";

import type { BotPageView, PageLook } from "../../../types/botPage";

/** Edits wait this long for the next one before saving (as the rest of the home). */
export const LOOK_SAVE_DEBOUNCE_MS = 600;

/** A refused colour: the reason, and the nearest readable shades to offer. */
export interface ColourRefusal {
  colour: string;
  darker: string | null;
  lighter: string | null;
}

export interface LookEditor {
  /** The look as the owner sees it now (changes show at once; the save follows). */
  look: PageLook | null;
  /** True once the assistant has gone live: changes wait for Publish changes. */
  staged: boolean;
  /** Change some fields. A colour no text reads on is refused here (`refusal`), never saved. */
  change: (patch: Partial<PageLook>) => void;
  /** Colour, font, light or dark and the bubble's colour back to the preset's. */
  backToPreset: () => void;
  refusal: ColourRefusal | null;
  clearRefusal: () => void;
  saving: boolean;
  /** Why the last save didn't go through. */
  error: string | null;
}

function shade(hex: string, step: number): string {
  const parts = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const next = parts.map(v => Math.round(step < 0 ? v * (1 + step) : v + (255 - v) * step));
  return `#${next.map(v => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

/** The nearest readable shade, darker (-1) or lighter (+1), as ally-be computes it. */
export function nearestReadable(hex: string, direction: -1 | 1): string | null {
  for (let i = 1; i <= 40; i++) {
    const candidate = shade(hex, direction * i * 0.02);
    if (textOnColour(candidate)) return candidate;
  }
  return null;
}

/**
 * A server from before CP1 sends no `look`: read it from the stored settings as ally-be does (a
 * page with no preset is Minimal, light, with the colour it shows today).
 */
export function lookFromSettings(page: BotPageView): PageLook {
  const { brand, branding, widget } = page.settings;
  const cp1 = Boolean(brand.preset);
  const preset = brand.preset ?? "minimal";
  const shown =
    (brand.accentContrast ?? brand.accent ?? (cp1 ? null : branding.accentColour))?.toUpperCase() ??
    null;
  return {
    preset,
    accent: shown && shown !== PRESETS[preset].accent ? shown : null,
    font: cp1 ? (brand.font ?? null) : null,
    theme: cp1 ? brand.theme : "light",
    logo: brand.logo ?? null,
    coverImage: cp1 ? brand.coverImage : null,
    avatar: cp1 ? (brand.avatar ?? null) : null,
    welcome: branding.welcome ?? "",
    welcomeMediaId: cp1 ? (brand.welcomeMediaId ?? null) : null,
    bubbleColour: cp1 ? (brand.bubbleColour ?? "brand") : "brand",
    bubblePosition: widget?.position === "left" ? "left" : "right",
    bubbleLabel: widget?.label ?? "Ask us",
  };
}

const messageOf = (error: unknown, fallback: string): string => {
  const data = (error as { data?: { message?: unknown } })?.data;
  return typeof data?.message === "string" ? data.message : fallback;
};

/**
 * CP1: the Look tab's state. Before the assistant has gone live, each change saves to the page as
 * you go (the brand PATCH, as before). After, the whole look is one working-copy field, `pageLook`:
 * it saves as a draft, the preview shows it, and people get it when the owner presses Publish
 * changes in the header.
 */
export const useLookEditor = (botId: string, failed: string): LookEditor => {
  const { data: page } = useGetBotPageQuery(botId);
  const { data: wc } = useGetChatbotWorkingCopyQuery(botId);
  const staged = Boolean(wc?.live);
  const draftId = staged ? (wc?.draftId ?? null) : null;
  const pending = useGetPendingChangesQuery(draftId ?? "", { skip: !draftId });
  const [saveBrand] = useUpdateBotPageBrandMutation();
  const [editField] = useEditWorkingCopyFieldMutation();

  const serverField = wc?.fields?.pageLook;
  const server: PageLook | null =
    (staged ? (serverField?.value as PageLook | null | undefined) : null) ??
    page?.look ??
    (page ? lookFromSettings(page) : null);

  const [local, setLocal] = useState<PageLook | null>(null);
  const [refusal, setRefusal] = useState<ColourRefusal | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const queued = useRef<Partial<PageLook>>({});
  const version = useRef<string | null>(null);
  useEffect(() => {
    if (serverField?.version) version.current = serverField.version;
  }, [serverField?.version]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const look = local ?? server;

  const flush = useCallback(
    async (next: PageLook) => {
      const patch = queued.current;
      queued.current = {};
      if (!Object.keys(patch).length) return;
      setSaving(true);
      setError(null);
      try {
        if (draftId) {
          const result = await editField({
            id: draftId,
            field: "pageLook",
            value: next,
            version: version.current ?? serverField?.version ?? "",
          }).unwrap();
          version.current = result.version;
          void pending.refetch();
        } else {
          await saveBrand({ id: botId, ...patch }).unwrap();
        }
      } catch (err) {
        setError(messageOf(err, failed));
        setLocal(null);
      } finally {
        setSaving(false);
      }
    },
    [botId, draftId, editField, failed, pending, saveBrand, serverField?.version],
  );

  const change = useCallback(
    (patch: Partial<PageLook>) => {
      if (!look) return;
      if (patch.accent && !textOnColour(patch.accent)) {
        setRefusal({
          colour: patch.accent,
          darker: nearestReadable(patch.accent, -1),
          lighter: nearestReadable(patch.accent, 1),
        });
        return;
      }
      if ("accent" in patch) setRefusal(null);
      // The preset's own colour is "no colour of my own".
      const preset = patch.preset ?? look.preset;
      const clean = { ...patch };
      if (clean.accent && clean.accent.toUpperCase() === PRESETS[preset].accent)
        clean.accent = null;
      const next = { ...look, ...clean };
      setLocal(next);
      queued.current = { ...queued.current, ...clean };
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(next), LOOK_SAVE_DEBOUNCE_MS);
    },
    [flush, look],
  );

  return {
    look,
    staged,
    change,
    backToPreset: () => change({ accent: null, font: null, theme: "light", bubbleColour: "brand" }),
    refusal,
    clearRefusal: () => setRefusal(null),
    saving,
    error,
  };
};

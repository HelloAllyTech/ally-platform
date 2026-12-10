import { TEMPLATE_COPY, fillIn } from "./copy";

const V = TEMPLATE_COPY.result.levers.values;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * A setting a template suggests, in the words the author sees for it elsewhere. Only the settings
 * that ask first are ever offered; one this doesn't know reads as its text, or not at all.
 */
export const leverValueWords = (key: string, value: unknown): string | null => {
  if (key === "how_much_it_reads" && typeof value === "string") {
    return V.how_much_it_reads[value] ?? null;
  }
  if (key === "audience_age" && typeof value === "string") {
    return V.audience_age[value] ?? null;
  }
  if (key === "who_can_chat" && isRecord(value)) {
    const parts = [
      typeof value.whatsapp === "string" ? V.whatsapp[value.whatsapp] : undefined,
      typeof value.chatPage === "string" ? V.chatPage[value.chatPage] : undefined,
    ].filter((p): p is string => Boolean(p));
    return parts.length ? parts.join("; ") : null;
  }
  if (key === "age_check" && isRecord(value) && typeof value.on === "boolean") {
    if (!value.on) return V.ageOff;
    return typeof value.minimumAge === "number" ? fillIn(V.ageOn, { n: value.minimumAge }) : null;
  }
  if (key === "risk_ladder" && (isRecord(value) || Array.isArray(value))) {
    // A template may write it by level or as a list of rungs; a level not set keeps its
    // default, and only the levels it sets are named.
    const byLevel: Record<string, unknown> = Array.isArray(value)
      ? Object.fromEntries(value.filter(isRecord).map(rung => [String(rung.level), rung.step]))
      : value;
    const rungs = Object.entries(byLevel)
      .filter(
        ([level, step]) => typeof step === "string" && V.riskLevels[level] && V.riskSteps[step],
      )
      .map(([level, step]) => `${V.riskLevels[level]}: ${V.riskSteps[step as string]}`);
    return rungs.length ? rungs.join("; ") : V.riskDefault;
  }
  if (key === "what_it_keeps" && isRecord(value)) {
    const parts: string[] = [];
    if (typeof value.remembersPeople === "boolean") {
      parts.push(value.remembersPeople ? V.remembers : V.forgets);
    }
    if (typeof value.keepChatsDays === "number") {
      parts.push(fillIn(V.keepDays, { n: value.keepChatsDays }));
    }
    const never = Array.isArray(value.neverRemember)
      ? value.neverRemember.filter((x): x is string => typeof x === "string" && x.trim() !== "")
      : [];
    if (never.length) parts.push(fillIn(V.never, { items: never.join(", ") }));
    return parts.length ? parts.join(". ") : null;
  }
  if (typeof value === "string" && value.trim()) return `“${value.trim()}”`;
  return null;
};

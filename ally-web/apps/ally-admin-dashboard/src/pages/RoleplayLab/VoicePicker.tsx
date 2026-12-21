import React, { useMemo, useState } from "react";

import { SidePanel } from "@ally-ui-mono/ui-shared";
import {
  useGetRoleplayLabRoleplayVoiceQuery,
  useGetRoleplayLabVoicesQuery,
  useLazyGetRoleplayLabVoicePreviewQuery,
  useSetRoleplayLabRoleplayVoiceMutation,
  type RoleplayLabRoleplay,
  type RoleplayLabVoice,
} from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import { TextInput } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";
import { useVoicePreview } from "@hooks/useVoicePreview";
import { formatDateTime } from "@utils";

import { CallIcon } from "./CallIcons";
import { ErrorNote } from "./LabPanels";

const voiceName = (voice: { name: string; provider: string } | null, own: string) =>
  voice ? (voice.provider ? `${voice.name} (${voice.provider})` : voice.name) : own;

/**
 * The voice a roleplay's character speaks in, from its card: the one in use (its code's own, or
 * one staff chose), every voice there is with a preview, Save and "Use the roleplay's own voice",
 * and the latest changes (who, when, from what to what). ally-be keeps every change; the next
 * call uses the voice saved, for everyone.
 */
export const VoicePicker: React.FC<{ roleplay: RoleplayLabRoleplay; onClose: () => void }> = ({
  roleplay,
  onClose,
}) => {
  const t = en.roleplayLab.voice;
  const voices = useGetRoleplayLabVoicesQuery();
  const setting = useGetRoleplayLabRoleplayVoiceQuery(roleplay.id);
  const [saveVoice, { isLoading: saving }] = useSetRoleplayLabRoleplayVoiceMutation();
  const [getPreview] = useLazyGetRoleplayLabVoicePreviewQuery();
  const preview = useVoicePreview((voiceId, text) => getPreview({ voiceId, text }).unwrap());
  const [picked, setPicked] = useState<string | null>(null);
  const [find, setFind] = useState("");
  const [outcome, setOutcome] = useState<"saved" | "failed" | null>(null);

  const override = setting.data?.override ?? null;
  const history = setting.data?.history ?? [];
  const selected = picked ?? override?.id ?? "";
  const list = useMemo(() => voices.data ?? [], [voices.data]);
  const shown = useMemo(() => {
    const words = find.trim().toLowerCase();
    return words
      ? list.filter(voice => `${voice.name} ${voice.provider}`.toLowerCase().includes(words))
      : list;
  }, [find, list]);

  const save = async (voiceId: string | null) => {
    setOutcome(null);
    try {
      await saveVoice({ roleplayId: roleplay.id, voiceId }).unwrap();
      setPicked(null);
      setOutcome("saved");
    } catch {
      setOutcome("failed");
    }
  };

  const ownVoice = roleplay.voice
    ? t.own(roleplay.voice.name, roleplay.voice.provider)
    : t.ownVoice;
  const groupName = `lab-voice-${roleplay.id}`;

  const previewControl = (voice: RoleplayLabVoice) => {
    const current = preview.playingVoiceId === voice.id;
    if (current && preview.isLoading) {
      return (
        <span
          role="status"
          aria-label={t.loadingPreview}
          className="h-5 w-5 animate-spin rounded-full border-2 border-gray-300 border-t-typography-800"
        />
      );
    }
    return (
      <button
        type="button"
        aria-label={current ? t.stop(voice.name) : t.play(voice.name)}
        onClick={() => (current ? preview.pause() : void preview.play(voice.id))}
        className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-typography-700 hover:bg-gray-100"
      >
        <CallIcon name={current ? "pause" : "play"} className="h-4 w-4" />
      </button>
    );
  };

  return (
    <SidePanel open onClose={onClose} title={t.title(roleplay.title)} closeLabel={t.close}>
      <div className="flex flex-col gap-5">
        <p className="text-sm text-typography-600">{t.intro}</p>

        <section aria-labelledby="lab-voice-now" className="flex flex-col gap-2">
          <h3 id="lab-voice-now" className="text-xs text-typography-500">
            {t.now}
          </h3>
          <p className="text-sm text-typography-900">
            {setting.isLoading
              ? t.loading
              : override
                ? t.chosen(override.name, override.provider)
                : ownVoice}
          </p>
          {override && (
            <div>
              <Button kind="tertiary" size="sm" disabled={saving} onClick={() => void save(null)}>
                {t.useOwn}
              </Button>
            </div>
          )}
        </section>

        <fieldset className="flex flex-col gap-2">
          <legend className="pb-2 text-xs text-typography-500">{t.choose}</legend>
          {voices.isLoading ? (
            <p className="text-sm text-typography-500">{t.loading}</p>
          ) : voices.isError ? (
            <div className="flex flex-col items-start gap-2">
              <ErrorNote>{t.loadFailed}</ErrorNote>
              <Button kind="ghost" size="sm" onClick={() => voices.refetch()}>
                {en.roleplayLab.retry}
              </Button>
            </div>
          ) : list.length === 0 ? (
            <p className="text-sm text-typography-500">{t.empty}</p>
          ) : (
            <>
              <TextInput
                id={`${groupName}-find`}
                labelText={t.find}
                placeholder={t.findPlaceholder}
                size="sm"
                value={find}
                onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                  setFind(event.target.value)
                }
              />
              {shown.length === 0 ? (
                <p className="text-sm text-typography-500">{t.noMatch}</p>
              ) : (
                <ul className="flex max-h-[45dvh] flex-col overflow-y-auto rounded-lg border border-border-light">
                  {shown.map(voice => (
                    <li
                      key={voice.id}
                      className={`flex items-center justify-between gap-2 border-b border-border-light px-3 py-2 last:border-b-0 ${
                        selected === voice.id ? "bg-primary-50" : ""
                      }`}
                    >
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-sm text-typography-900">
                        <input
                          type="radio"
                          name={groupName}
                          value={voice.id}
                          checked={selected === voice.id}
                          onChange={() => {
                            setPicked(voice.id);
                            setOutcome(null);
                          }}
                          className="accent-primary-500"
                        />
                        <span className="truncate">{voice.name}</span>
                        <span className="shrink-0 text-xs text-typography-500">
                          {voice.provider}
                        </span>
                      </label>
                      {previewControl(voice)}
                    </li>
                  ))}
                </ul>
              )}
              <div>
                <Button
                  kind="primary"
                  size="md"
                  disabled={!picked || picked === override?.id || saving}
                  onClick={() => void save(picked)}
                >
                  {saving ? t.saving : t.save}
                </Button>
              </div>
            </>
          )}
        </fieldset>
        {outcome === "saved" && (
          <p role="status" className="text-sm text-green-800">
            {t.saved}
          </p>
        )}
        {outcome === "failed" && <ErrorNote>{t.saveFailed}</ErrorNote>}

        <section aria-labelledby="lab-voice-history" className="flex flex-col gap-2">
          <h3 id="lab-voice-history" className="text-xs text-typography-500">
            {t.historyTitle}
          </h3>
          {history.length === 0 ? (
            <p className="text-sm text-typography-500">{t.historyEmpty}</p>
          ) : (
            <ol className="flex flex-col gap-2">
              {history.map(change => (
                <li key={`${change.at}-${change.newVoice?.id ?? "own"}`} className="text-sm">
                  <p className="text-xs text-typography-500">
                    {t.change(
                      change.changedBy?.name ?? en.roleplayLab.runs.formerUser,
                      formatDateTime(change.at),
                    )}
                  </p>
                  <p className="text-typography-900">
                    {t.fromTo(
                      voiceName(change.oldVoice, t.ownShort),
                      voiceName(change.newVoice, t.ownShort),
                    )}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </SidePanel>
  );
};

import React, { useEffect, useMemo, useState } from "react";

import { Link, Navigate } from "react-router-dom";
import { toast } from "sonner";

import {
  Button,
  Accordion,
  Checkbox,
  Dialog,
  Field,
  InlineMessage,
  Input,
  RadioGroup,
  Skeleton,
  Switch,
  Textarea,
} from "@ally-ui-mono/design-system";
import {
  useGetBuilderSettingsQuery,
  useGetRoadmapProductGoalsQuery,
  useResumeRoadmapAutoReleaseMutation,
  useUpdateBuilderSettingsMutation,
  useUpdateRoadmapV2SettingsMutation,
} from "@api";
import { ROUTES, en } from "@constants";
import type { RoadmapV2SettingsFields } from "@types";

import { useRoadmapRole } from "../../Opportunity/access/RoadmapGate";
import { AgentEmbedContext } from "../agentEmbed";
import { BuilderSettings } from "../BuilderSettings";
import { RoadmapAreaHeader } from "./components/RoadmapAreaHeader";
import { RoadmapBottomBar } from "./components/RoadmapBottomBar";
import { RoadmapBuildersManager } from "./settings/RoadmapBuildersManager";
import { canSeeSettings } from "./utils/redirects";
import {
  RoadmapSettingsForm,
  formFromSettings,
  patchFromForm,
  windowIsValid,
} from "./utils/settingsForm";
import { useRoadmapBreakpoint } from "../../Opportunity/hooks/useRoadmapBreakpoint";
import { shortDate } from "../../Opportunity/utils/copy";
import { RoadmapDropdown } from "../../ProductHub/components/RoadmapDropdown";
import { ProductGoalsManager } from "../../ProductStrategy/settings/ProductGoalsManager";
import { StrategyRankingManager } from "../../ProductStrategy/settings/StrategyRankingManager";

const t = () => en.roadmapV2Tools.settings;

const Group: React.FC<{
  id: string;
  title: string;
  help: string;
  children: React.ReactNode;
  className?: string;
}> = ({ id, title, help, children, className = "" }) => (
  <section aria-labelledby={id} className={`flex flex-col gap-3 ${className}`}>
    <div>
      <h2 id={id} className="m-0 text-lg font-semibold text-typography-900">
        {title}
      </h2>
      <p className="m-0 text-sm text-typography-600">{help}</p>
    </div>
    {children}
  </section>
);

/**
 * The two switches someone reaches for from a phone (§4.17): the Builder kill switch and Resume
 * auto-release. Turning builds back on asks first; turning them off never waits.
 */
export const EmergencyGroup: React.FC<{
  settings: (RoadmapV2SettingsFields & { enabled?: boolean }) | undefined;
}> = ({ settings }) => {
  const copy = t();
  const [update, { isLoading: saving }] = useUpdateBuilderSettingsMutation();
  const [resume, { isLoading: resuming }] = useResumeRoadmapAutoReleaseMutation();
  const [confirmOn, setConfirmOn] = useState(false);
  const enabled = !!settings?.enabled;
  const pausedAt = settings?.autoReleasePausedAt ?? null;

  const setEnabled = async (on: boolean) => {
    try {
      await update({ enabled: on }).unwrap();
      toast.success(copy.killSwitchSaved(on));
    } catch {
      toast.error(copy.killSwitchFailed);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-md border border-border-light bg-white p-4">
        <Switch
          label={
            <>
              {copy.killSwitch}{" "}
              <span className="text-ds-muted">
                {enabled ? copy.killSwitchOn : copy.killSwitchOff}
              </span>
            </>
          }
          checked={enabled}
          disabled={!settings || saving}
          onCheckedChange={(on: boolean) => (on ? setConfirmOn(true) : void setEnabled(false))}
        />
        <p className="m-0 pt-1 text-xs text-typography-600">{copy.killSwitchHelp}</p>
      </div>
      <div className="flex flex-col gap-2 rounded-md border border-border-light bg-white p-4">
        <p className="m-0 text-sm font-medium text-typography-900">{copy.breaker}</p>
        <p className="m-0 text-sm text-typography-600" aria-live="polite">
          {pausedAt
            ? copy.breakerPaused(shortDate(pausedAt), settings?.autoReleasePausedReason ?? "")
            : copy.breakerRunning}
        </p>
        {pausedAt && (
          <div className="w-full sm:w-fit">
            <Button
              variant="primary"
              size="md"
              fullWidth
              disabled={resuming}
              onClick={async () => {
                try {
                  const result = await resume().unwrap();
                  toast.success(result.wasPausedAt ? copy.resumed : copy.resumeNothing);
                } catch {
                  toast.error(copy.resumeFailed);
                }
              }}
            >
              {copy.resume}
            </Button>
          </div>
        )}
      </div>
      <Dialog
        open={confirmOn}
        size="sm"
        title={copy.killSwitchConfirmTitle}
        onOpenChange={open => {
          if (!open) setConfirmOn(false);
        }}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOn(false)}>
              {en.roadmapV2Tools.ship.cancel}
            </Button>
            <Button
              onClick={() => {
                setConfirmOn(false);
                void setEnabled(true);
              }}
            >
              {copy.killSwitchConfirm}
            </Button>
          </>
        }
      >
        <p className="text-sm text-typography-900">{copy.killSwitchConfirmBody}</p>
      </Dialog>
    </div>
  );
};

/** Release window, held paths and the limits P0 exposed. Saved together. */
export const RoadmapPolicyCard: React.FC<{ settings: RoadmapV2SettingsFields | undefined }> = ({
  settings,
}) => {
  const copy = t();
  const [form, setForm] = useState<RoadmapSettingsForm>(() => formFromSettings(settings));
  useEffect(() => setForm(formFromSettings(settings)), [settings]);
  const [update, { isLoading }] = useUpdateRoadmapV2SettingsMutation();
  const set = <K extends keyof RoadmapSettingsForm>(key: K, value: RoadmapSettingsForm[K]) =>
    setForm(f => ({ ...f, [key]: value }));
  const patch = useMemo(() => patchFromForm(form), [form]);
  const windowBad = form.windowOn && !windowIsValid(form);
  const hours = Array.from({ length: 25 }, (_, h) => h);

  const save = async () => {
    if (!patch) return;
    try {
      await update(patch).unwrap();
      toast.success(copy.saved);
    } catch {
      toast.error(copy.saveFailed);
    }
  };

  return (
    <div className="flex flex-col gap-4 rounded-md border border-border-light bg-white p-4">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium text-typography-900">
          {copy.releaseWindow}
        </legend>
        <p className="m-0 text-xs text-typography-600">{copy.releaseWindowHelp}</p>
        <RadioGroup
          label={copy.releaseWindow}
          value={form.windowOn ? "set" : "any"}
          onValueChange={value => set("windowOn", value === "set")}
          options={[
            { value: "any", label: copy.releaseWindowAnyTime },
            { value: "set", label: copy.releaseWindowSet },
          ]}
        />
        {form.windowOn && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-x-4" role="group" aria-label={copy.releaseDays}>
              {copy.days.map((label, day) => (
                <Checkbox
                  key={label}
                  label={label}
                  checked={form.days.includes(day)}
                  onCheckedChange={checked =>
                    set("days", checked ? [...form.days, day] : form.days.filter(d => d !== day))
                  }
                />
              ))}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <RoadmapDropdown
                id="roadmap-window-start"
                labelText={copy.releaseStart}
                value={String(form.startHour)}
                options={hours.slice(0, 24).map(h => ({ value: String(h), label: copy.hour(h) }))}
                onChange={value => set("startHour", Number(value))}
              />
              <RoadmapDropdown
                id="roadmap-window-end"
                labelText={copy.releaseEnd}
                value={String(form.endHour)}
                options={hours.slice(1).map(h => ({ value: String(h), label: copy.hour(h) }))}
                onChange={value => set("endHour", Number(value))}
              />
              <Field id="roadmap-window-tz" label={copy.releaseTimeZone}>
                <Input
                  value={form.timeZone}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    set("timeZone", e.target.value)
                  }
                />
              </Field>
            </div>
            {windowBad && <p className="m-0 text-sm text-red-700">{copy.invalidWindow}</p>}
          </div>
        )}
      </fieldset>

      <Field
        id="roadmap-held-paths"
        label={copy.heldPaths}
        hint={
          form.heldPaths.trim()
            ? copy.heldPathsHelp
            : `${copy.heldPathsDefault}. ${copy.heldPathsHelp}`
        }
      >
        <Textarea
          rows={5}
          value={form.heldPaths}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => set("heldPaths", e.target.value)}
        />
      </Field>

      <fieldset className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <legend className="mb-2 text-sm font-medium text-typography-900">{copy.limits}</legend>
        <Field
          id="roadmap-in-progress-limit"
          label={copy.inProgressLimit}
          hint={copy.inProgressLimitHelp}
        >
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={12}
            value={form.inProgressLimit}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
              set("inProgressLimit", e.target.value)
            }
          />
        </Field>
        <Field
          id="roadmap-max-lead-ceiling"
          label={copy.maxLeadCeiling}
          hint={copy.maxLeadCeilingHelp}
        >
          <Input
            type="number"
            inputMode="decimal"
            min={1}
            value={form.maxLeadCeilingUsd}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
              set("maxLeadCeilingUsd", e.target.value)
            }
          />
        </Field>
        <Field id="roadmap-amber-days" label={copy.amberDays} hint={copy.amberDaysHelp}>
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={60}
            value={form.awaitingReviewAmberDays}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
              set("awaitingReviewAmberDays", e.target.value)
            }
          />
        </Field>
      </fieldset>
      {!patch && !windowBad && <p className="m-0 text-sm text-red-700">{copy.invalidNumbers}</p>}
      <div>
        <Button
          variant="primary"
          size="md"
          disabled={!patch || isLoading}
          onClick={() => void save()}
        >
          {copy.save}
        </Button>
      </div>
    </div>
  );
};

/**
 * Roadmap → Settings (Owner, §4.1): Roadmap (strategy, goals, ranking) and Agent (the release policy and window, held paths, limits, then Builder's own settings: autonomy,
 * models, budgets, concurrency). The Emergency group — kill switch and Resume — comes first, and on
 * a phone it stays pinned at the top while the rest scrolls (§4.17).
 */
export const RoadmapSettingsPage: React.FC = () => {
  const { role } = useRoadmapRole();
  const breakpoint = useRoadmapBreakpoint();
  const phone = breakpoint === "phone";
  const copy = t();
  const allowed = canSeeSettings(role);
  const { data, isLoading, isError } = useGetBuilderSettingsQuery(undefined, { skip: !allowed });
  const { data: goals, isLoading: goalsLoading } = useGetRoadmapProductGoalsQuery(undefined, {
    skip: !allowed,
  });
  const settings = data as (RoadmapV2SettingsFields & { enabled?: boolean }) | undefined;
  const embed = useMemo(() => ({ embedded: true, readOnly: false }), []);

  if (!allowed) return <Navigate to={ROUTES.ROADMAP} replace />;

  const emergency = (
    <Group id="settings-emergency" title={copy.groups.emergency} help={copy.groupHelp.emergency}>
      <EmergencyGroup settings={settings} />
    </Group>
  );

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <RoadmapAreaHeader phone={phone} current={en.roadmapV2Tools.tabs.settings} />
      {phone && (
        <div
          className="sticky top-0 z-[5] max-h-[45vh] overflow-y-auto border-b border-border-light bg-neutral-50 px-4 py-3"
          data-testid="roadmap-settings-emergency-pinned"
        >
          {emergency}
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className={`mx-auto flex max-w-4xl flex-col gap-8 px-4 py-6 ${phone ? "pb-24" : ""}`}>
          {!phone && <p className="m-0 text-sm text-typography-600">{copy.intro}</p>}
          {isError && <InlineMessage tone="danger">{copy.loadFailed}</InlineMessage>}
          {!phone && emergency}

          <Group id="settings-roadmap" title={copy.groups.roadmap} help={copy.groupHelp.roadmap}>
            <Accordion
              items={[
                {
                  value: "strategy",
                  title: copy.roadmapSections.strategy,
                  content: (
                    <>
                      <p className="m-0 text-sm text-typography-700">
                        {copy.roadmapSections.strategyMoved}
                      </p>
                      <Link
                        to={ROUTES.ROADMAP_STRATEGY}
                        className="mt-2 inline-block text-sm font-medium underline"
                      >
                        {copy.roadmapSections.strategyOpen}
                      </Link>
                    </>
                  ),
                },
                {
                  value: "goals",
                  title: copy.roadmapSections.goals,
                  content: <ProductGoalsManager goals={goals ?? []} isLoading={goalsLoading} />,
                },
                {
                  value: "ranking",
                  title: copy.roadmapSections.ranking,
                  content: <StrategyRankingManager />,
                },
              ]}
            />
          </Group>

          <Group id="settings-builders" title={copy.groups.builders} help={copy.groupHelp.builders}>
            <RoadmapBuildersManager />
          </Group>

          <Group id="settings-agent" title={copy.groups.agent} help={copy.groupHelp.agent}>
            {isLoading ? (
              <Skeleton lines={6} />
            ) : (
              <>
                <h3 className="m-0 mt-2 text-base font-semibold text-typography-900">
                  {copy.release}
                </h3>
                <RoadmapPolicyCard settings={settings} />
                <h3 className="m-0 mt-2 text-base font-semibold text-typography-900">
                  {copy.builderAgent}
                </h3>
                <AgentEmbedContext.Provider value={embed}>
                  <BuilderSettings />
                </AgentEmbedContext.Provider>
              </>
            )}
          </Group>
        </div>
      </div>
      {phone && <RoadmapBottomBar hidden={false} />}
    </div>
  );
};

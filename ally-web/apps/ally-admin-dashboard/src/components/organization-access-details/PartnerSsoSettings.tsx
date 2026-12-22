import { FC, useEffect, useMemo, useState } from "react";

import { toast } from "sonner";

import {
  PartnerSsoConfig,
  useGetPartnerSsoConfigQuery,
  useUpdatePartnerSsoConfigMutation,
} from "@api";
import { TooltipIcon } from "@assets";
import { Button, ToggleSwitch } from "@components";
import { Tooltip } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";
import { getErrorMessage } from "@utils";

/**
 * Organisation → Partner sign-on (ally-be docs/partner-sso.md). Shown to
 * unrestricted platform admins only; ally-be enforces the same on every call.
 *
 * Save model: keys, the login page and account creation are edited and saved
 * together. The on/off switch saves at once, and only once a key is saved.
 */

const MAX_KEYS = 2;
const t = en.partnerSso;

interface PartnerSsoSettingsProps {
  tenantId: string;
}

interface Form {
  publicKeys: string[];
  loginStartUrl: string;
  autoCreateUsers: boolean;
}

const formFrom = (config: PartnerSsoConfig): Form => ({
  publicKeys: config.publicKeys.length ? config.publicKeys.map(k => k.pem) : [""],
  loginStartUrl: config.loginStartUrl ?? "",
  autoCreateUsers: config.autoCreateUsers,
});

const sameForm = (a: Form, b: Form) =>
  a.loginStartUrl.trim() === b.loginStartUrl.trim() &&
  a.autoCreateUsers === b.autoCreateUsers &&
  a.publicKeys
    .map(k => k.trim())
    .filter(Boolean)
    .join("\n") ===
    b.publicKeys
      .map(k => k.trim())
      .filter(Boolean)
      .join("\n");

const looksPrivate = (pem: string) => /PRIVATE KEY/.test(pem);

const FieldLabel: FC<{ label: string; hint?: string; htmlFor?: string }> = ({
  label,
  hint,
  htmlFor,
}) => (
  <div className="flex flex-row items-center gap-2 text-sm text-typography-700 font-normal">
    <label htmlFor={htmlFor}>{label}</label>
    {hint && (
      <Tooltip label={hint} align="top">
        <button type="button" className="cursor-pointer inline-flex items-center">
          <TooltipIcon />
        </button>
      </Tooltip>
    )}
  </div>
);

const CopyRow: FC<{ label: string; value: string }> = ({ label, value }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard can be blocked; the value is still selectable on screen.
    }
  };
  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
      <span className="text-xs text-typography-600 sm:w-56 shrink-0">{label}</span>
      <code className="text-xs bg-neutral-100 rounded px-2 py-1 break-all flex-1">{value}</code>
      <button
        type="button"
        onClick={copy}
        className="text-xs text-primary-600 hover:underline self-start sm:self-center"
        aria-label={`${t.copy} ${label}`}
      >
        {copied ? t.copied : t.copy}
      </button>
    </div>
  );
};

const inputClass =
  "w-full border border-border-light rounded px-3 py-2 text-sm text-typography-900 focus:outline-none focus:border-primary-500";

export const PartnerSsoSettings: FC<PartnerSsoSettingsProps> = ({ tenantId }) => {
  const { data: config, isLoading, isError } = useGetPartnerSsoConfigQuery(tenantId);
  const [update, { isLoading: isSaving }] = useUpdatePartnerSsoConfigMutation();
  const [isSwitching, setIsSwitching] = useState(false);

  const initial = useMemo(() => (config ? formFrom(config) : null), [config]);
  const [form, setForm] = useState<Form | null>(initial);
  useEffect(() => setForm(initial), [initial]);

  if (isLoading) {
    return (
      <div
        className="w-full animate-pulse flex flex-col gap-4 mt-2"
        data-testid="partner-sso-skeleton"
      >
        <div className="h-9 bg-neutral-200 rounded w-1/2" />
        <div className="h-40 bg-neutral-200 rounded w-full md:w-2/3" />
      </div>
    );
  }
  if (isError || !config || !form || !initial) {
    return <p className="text-sm text-error-600">{t.loadFailed}</p>;
  }

  const isDirty = !sameForm(form, initial);
  const hasPrivateKey = form.publicKeys.some(looksPrivate);
  const canSave = isDirty && !isSaving && !hasPrivateKey;
  const hasSavedKey = config.publicKeys.length > 0;

  const save = async (body: Parameters<typeof update>[0]["body"]) => {
    try {
      await update({ tenantId, body }).unwrap();
      toast.success(t.saved);
      return true;
    } catch (error) {
      toast.error(getErrorMessage(error, t.saveFailed));
      return false;
    }
  };

  const handleSwitch = async (next: boolean) => {
    setIsSwitching(true);
    await save({ enabled: next });
    setIsSwitching(false);
  };

  const handleSave = () =>
    save({
      publicKeys: form.publicKeys.map(k => k.trim()).filter(Boolean),
      loginStartUrl: form.loginStartUrl.trim() || null,
      autoCreateUsers: form.autoCreateUsers,
    });

  const setKey = (index: number, value: string) =>
    setForm({ ...form, publicKeys: form.publicKeys.map((k, i) => (i === index ? value : k)) });
  const removeKey = (index: number) => {
    const rest = form.publicKeys.filter((_, i) => i !== index);
    setForm({ ...form, publicKeys: rest.length ? rest : [""] });
  };

  const savedKeyFor = (pem: string) => config.publicKeys.find(k => k.pem.trim() === pem.trim());
  const i = config.integration;

  return (
    <div className="flex flex-col gap-6 w-full max-w-3xl">
      <p className="text-sm text-typography-700">{t.intro}</p>

      {/* On/off */}
      <div className="flex flex-col gap-2">
        <FieldLabel label={t.switchLabel} />
        <div className="flex flex-row items-center gap-2">
          <ToggleSwitch
            enabled={config.enabled}
            onChange={handleSwitch}
            disabled={isSwitching || (!config.enabled && !hasSavedKey)}
            label={t.switchLabel}
          />
          <span className="text-sm text-typography-900">
            {!config.enabled && !hasSavedKey
              ? t.switchNeedsKey
              : config.enabled
                ? t.switchOn
                : t.switchOff}
          </span>
        </div>
      </div>

      {/* Keys */}
      <div className="flex flex-col gap-2">
        <FieldLabel label={t.keysLabel} hint={t.keysHint} />
        {form.publicKeys.map((pem, index) => {
          const saved = savedKeyFor(pem);
          return (
            <div key={index} className="flex flex-col gap-1">
              <textarea
                aria-label={`${t.keysLabel} ${index + 1}`}
                className={`${inputClass} font-mono text-xs h-32`}
                placeholder={t.keyPlaceholder}
                value={pem}
                spellCheck={false}
                onChange={e => setKey(index, e.target.value)}
              />
              <div className="flex flex-row items-center gap-3 text-xs text-typography-600">
                {saved && (
                  <span>
                    {t.keyFingerprint}: <code>{saved.fingerprint}</code> · {t.keyAdded}{" "}
                    {new Date(saved.addedAt).toLocaleDateString()}
                  </span>
                )}
                {form.publicKeys.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeKey(index)}
                    className="text-error-600 hover:underline"
                  >
                    {t.removeKey}
                  </button>
                )}
              </div>
              {looksPrivate(pem) && <p className="text-xs text-error-600">{t.privateKeyWarning}</p>}
            </div>
          );
        })}
        {form.publicKeys.length < MAX_KEYS && (
          <button
            type="button"
            onClick={() => setForm({ ...form, publicKeys: [...form.publicKeys, ""] })}
            className="text-sm text-primary-600 hover:underline self-start"
          >
            {t.addKey}
          </button>
        )}
      </div>

      {/* Login page */}
      <div className="flex flex-col gap-2">
        <FieldLabel
          label={t.loginStartLabel}
          hint={t.loginStartHint}
          htmlFor="partner-sso-login-start"
        />
        <input
          id="partner-sso-login-start"
          type="url"
          className={inputClass}
          placeholder={t.loginStartPlaceholder}
          value={form.loginStartUrl}
          onChange={e => setForm({ ...form, loginStartUrl: e.target.value })}
        />
      </div>

      {/* Account creation */}
      <div className="flex flex-col gap-2">
        <FieldLabel label={t.autoCreateLabel} hint={t.autoCreateHint} />
        <ToggleSwitch
          enabled={form.autoCreateUsers}
          onChange={next => setForm({ ...form, autoCreateUsers: next })}
          label={t.autoCreateLabel}
        />
      </div>

      <div className="flex flex-row gap-3">
        <Button
          variant="secondary"
          onClick={() => setForm(initial)}
          disabled={!isDirty || isSaving}
          className="flex-1 sm:flex-none sm:w-[140px]"
        >
          {en.common.cancel}
        </Button>
        <Button
          variant="primary"
          onClick={handleSave}
          disabled={!canSave}
          className="flex-1 sm:flex-none sm:w-[140px]"
        >
          {isSaving ? t.saving : en.common.save}
        </Button>
      </div>

      {/* For the partner */}
      <div className="flex flex-col gap-2 border-t border-border-light pt-4">
        <h3 className="text-base text-typography-900">{t.integrationTitle}</h3>
        <p className="text-xs text-typography-600">{t.integrationHint}</p>
        <CopyRow label={t.issuer} value={config.issuer} />
        <CopyRow label={t.loginUrl} value={i.loginUrl} />
        <CopyRow label={t.loginAudience} value={i.loginAudience} />
        <CopyRow label={t.apiAudience} value={i.apiAudience} />
        <CopyRow label={t.algorithms} value={i.algorithms.join(", ")} />
        <CopyRow label={t.maxAge} value={String(i.loginTokenMaxAgeSeconds)} />
        <CopyRow label={t.endSessionsUrl} value={i.endSessionsUrl} />
        <CopyRow label={t.deactivateUrl} value={i.deactivateUrl} />
        <CopyRow label={t.reactivateUrl} value={i.reactivateUrl} />
        <CopyRow label={t.courseLink} value={i.courseLinkExample} />
      </div>
    </div>
  );
};

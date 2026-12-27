import { FC, useEffect, useMemo, useState } from "react";

import {
  Field,
  Select,
  Button,
  Checkbox,
  Combobox,
  Dialog,
  Input,
  Switch,
} from "@ally-ui-mono/design-system";

import {
  blankLandingPageForm,
  LANDING_LANGUAGE_LABELS,
  LANDING_LANGUAGE_NAMES_EN,
  LANDING_LANGUAGES,
  LandingPageFormValues,
  NAME_MAX,
  slugify,
  SLUG_MAX,
  validateLandingPageForm,
} from "./landingPageForm";
import { useGetTenantsQuery } from "../../api/userManagement";

interface LandingPageFormDialogProps {
  open: boolean;
  /** Create picks the organization; settings keeps the page's own and shows it. */
  mode: "create" | "settings";
  initial?: LandingPageFormValues;
  /** The page's organization, shown in settings mode. */
  tenantLabel?: string;
  /** The organization's code, to show the address as visitors will type it. */
  tenantCode?: string;
  submitting?: boolean;
  /** A message from the server (for example, that the address is taken). */
  serverError?: string | null;
  onClose: () => void;
  onSubmit: (values: LandingPageFormValues) => void;
}

/**
 * The few settings that are not visible on the page itself: which organization,
 * what to call the page and where it lives, which languages it offers, and
 * whether visitors may sign up. Everything else is edited on the page.
 */
export const LandingPageFormDialog: FC<LandingPageFormDialogProps> = ({
  open,
  mode,
  initial,
  tenantLabel,
  tenantCode,
  submitting = false,
  serverError,
  onClose,
  onSubmit,
}) => {
  const [values, setValues] = useState<LandingPageFormValues>(initial ?? blankLandingPageForm());
  const [slugTouched, setSlugTouched] = useState(mode === "settings");
  const [showErrors, setShowErrors] = useState(false);
  const [tenantSearch, setTenantSearch] = useState("");
  const [chosenTenant, setChosenTenant] = useState<{
    id: string;
    name: string;
    code: string;
  } | null>(null);

  const { data: tenantData } = useGetTenantsQuery(
    { limit: 50, search: tenantSearch || undefined },
    { skip: mode !== "create" || !open },
  );
  const tenants = useMemo(() => tenantData?.data ?? [], [tenantData]);
  // Keep the chosen organization in the list: a later search can narrow it out, and its name
  // would vanish from the field.
  const tenantOptions = useMemo(() => {
    const options = tenants.map(tenant => ({
      value: tenant.id,
      label: `${tenant.name} (${tenant.code})`,
    }));
    if (values.tenantId && !options.some(option => option.value === values.tenantId)) {
      const chosen = chosenTenant;
      if (chosen) options.unshift({ value: chosen.id, label: `${chosen.name} (${chosen.code})` });
    }
    return options;
  }, [tenants, values.tenantId, chosenTenant]);

  useEffect(() => {
    if (open) {
      setValues(initial ?? blankLandingPageForm());
      setSlugTouched(mode === "settings");
      setShowErrors(false);
      setChosenTenant(null);
    }
    // Reset only when the dialog opens, not on every change to `initial`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const errors = validateLandingPageForm(values, { needsTenant: mode === "create" });
  const code = tenantCode ?? tenants.find(tenant => tenant.id === values.tenantId)?.code ?? "";

  const set = (patch: Partial<LandingPageFormValues>) =>
    setValues(current => ({ ...current, ...patch }));

  const toggleLanguage = (language: (typeof LANDING_LANGUAGES)[number], on: boolean) => {
    const languages = on
      ? LANDING_LANGUAGES.filter(item => values.languages.includes(item) || item === language)
      : values.languages.filter(item => item !== language);
    set({
      languages,
      defaultLanguage: languages.includes(values.defaultLanguage)
        ? values.defaultLanguage
        : (languages[0] ?? "en"),
    });
  };

  const submit = () => {
    setShowErrors(true);
    if (Object.keys(errors).length > 0) return;
    onSubmit({ ...values, name: values.name.trim() });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={o => {
        if (!o) onClose();
      }}
      title={mode === "create" ? "New landing page" : "Page settings"}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={submitting} onClick={submit}>
            {mode === "create" ? "Create page" : "Save settings"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {mode === "create" ? (
          <Field
            id="landing-form-tenant"
            label="Organization"
            error={showErrors && errors.tenantId ? errors.tenantId : undefined}
          >
            <Combobox
              placeholder="Search organizations"
              options={tenantOptions}
              value={values.tenantId || undefined}
              onQueryChange={setTenantSearch}
              onValueChange={tenantId => {
                setChosenTenant(tenants.find(tenant => tenant.id === tenantId) ?? null);
                set({ tenantId });
              }}
            />
          </Field>
        ) : (
          <p>
            <strong>Organization:</strong> {tenantLabel}
          </p>
        )}

        <Field
          id="landing-form-name"
          label="Page name"
          hint="Only you see this. Visitors never do."
          error={showErrors && errors.name ? errors.name : undefined}
        >
          <Input
            maxLength={NAME_MAX}
            value={values.name}
            onChange={event => {
              const name = event.target.value;
              set({ name, ...(slugTouched ? {} : { slug: slugify(name) }) });
            }}
          />
        </Field>

        <Field
          id="landing-form-slug"
          label="Address"
          hint={`Visitors open ${code ? `/${code}` : "/<organization code>"}/${values.slug || "<address>"}`}
          error={showErrors && errors.slug ? errors.slug : undefined}
        >
          <Input
            maxLength={SLUG_MAX}
            value={values.slug}
            onChange={event => {
              setSlugTouched(true);
              set({ slug: event.target.value.toLowerCase() });
            }}
          />
        </Field>

        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm">Languages the page offers</legend>
          {LANDING_LANGUAGES.map(language => (
            <Checkbox
              key={language}
              label={`${LANDING_LANGUAGE_NAMES_EN[language]} (${LANDING_LANGUAGE_LABELS[language]})`}
              checked={values.languages.includes(language)}
              onCheckedChange={checked => toggleLanguage(language, checked)}
            />
          ))}
          {showErrors && errors.languages && (
            <p role="alert" className="text-sm text-red-700">
              {errors.languages}
            </p>
          )}
        </fieldset>

        {values.languages.length > 1 && (
          <Field label="Opens in">
            <Select
              options={values.languages.map(language => ({
                value: language,
                label: LANDING_LANGUAGE_NAMES_EN[language],
              }))}
              value={values.defaultLanguage}
              onValueChange={v => set({ defaultLanguage: v as typeof values.defaultLanguage })}
            />
          </Field>
        )}

        <Switch
          label={values.signUpEnabled ? "Visitors can sign up" : "Visitors can't sign up"}
          checked={values.signUpEnabled}
          onCheckedChange={on => set({ signUpEnabled: on })}
        />
        <p className="text-sm">
          Saved with the page. Sign-up itself isn&apos;t built yet, so this does nothing visible
          today.
        </p>

        {serverError && (
          <p role="alert" className="text-sm text-red-700">
            {serverError}
          </p>
        )}
      </div>
    </Dialog>
  );
};

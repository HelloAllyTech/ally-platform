import { useEffect, useState } from "react";

import { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import { ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { Button, Dialog, RowButton } from "@ally-ui-mono/design-system";
import { useSelectOrganisationMutation } from "@api";

import { PendingOrgSelection, registerOrgPicker } from "../../utils/orgSelection";

/**
 * Asks which organisation to sign in to when the email has accounts in more
 * than one (ally-be docs/multi-org-login.md). Mounted once in App; sign-in
 * screens reach it through `resolveSignIn`.
 */
export const OrgPickerHost = () => {
  const { t } = useTranslation();
  const [pending, setPending] = useState<PendingOrgSelection | null>(null);
  const [choosing, setChoosing] = useState<string | null>(null);
  const [selectOrganisation] = useSelectOrganisationMutation();

  useEffect(() => registerOrgPicker(setPending), []);

  const finish = (tokens: Parameters<PendingOrgSelection["resolve"]>[0]) => {
    pending?.resolve(tokens);
    setPending(null);
    setChoosing(null);
  };

  const pick = async (tenantId: string) => {
    if (!pending || choosing) return;
    setChoosing(tenantId);
    const result = await selectOrganisation({ selectionToken: pending.selectionToken, tenantId });
    if ("error" in result) {
      const data = (result.error as FetchBaseQueryError).data as { message?: string } | undefined;
      toast.error(data?.message ?? t("auth.orgPicker.error"));
      finish(null);
      return;
    }
    finish(result.data);
  };

  return (
    <Dialog
      open={!!pending}
      onOpenChange={next => {
        if (!next) finish(null);
      }}
      title={t("auth.orgPicker.title")}
      description={t("auth.orgPicker.subtitle")}
      size="sm"
      footer={
        <Button variant="link" size="sm" onClick={() => finish(null)} disabled={!!choosing}>
          {t("auth.orgPicker.cancel")}
        </Button>
      }
    >
      <div data-testid="org-picker">
        <ul className="flex flex-col gap-2">
          {pending?.organisations.map(org => (
            <li key={org.tenantId} className="rounded-ds-control border border-ds-line-strong">
              <RowButton
                onClick={() => pick(org.tenantId)}
                disabled={!!choosing}
                selected={choosing === org.tenantId}
              >
                <span className="ds-type-label flex-1">
                  {org.name}
                  {choosing === org.tenantId && (
                    <span className="ml-2 ds-type-caption text-ds-muted">
                      {t("auth.orgPicker.signingIn")}
                    </span>
                  )}
                </span>
                <ChevronRight aria-hidden className="h-4 w-4 shrink-0 self-center text-ds-muted" />
              </RowButton>
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  );
};

import { useEffect, useState } from "react";

import { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { ComposedModal, ModalBody } from "@ally-ui-mono/ui-shared";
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
    <ComposedModal
      open={!!pending}
      onClose={() => finish(null)}
      preventCloseOnClickOutside
      size="sm"
      className="font-primary !fixed !inset-0 !flex !items-center !justify-center"
    >
      <ModalBody className="p-6">
        <div className="flex flex-col gap-4" data-testid="org-picker">
          <div className="flex flex-col gap-1 text-center">
            <h2 className="text-2xl font-secondary text-typography-900">
              {t("auth.orgPicker.title")}
            </h2>
            <p className="text-sm text-typography-600">{t("auth.orgPicker.subtitle")}</p>
          </div>
          <ul className="flex flex-col gap-2">
            {pending?.organisations.map(org => (
              <li key={org.tenantId}>
                <button
                  type="button"
                  onClick={() => pick(org.tenantId)}
                  disabled={!!choosing}
                  className="w-full rounded-lg border border-border-light px-4 py-3 text-left text-base font-medium text-typography-900 hover:border-primary-500 hover:bg-primary-50 disabled:opacity-60"
                >
                  {org.name}
                  {choosing === org.tenantId && (
                    <span className="ml-2 text-sm text-typography-600">
                      {t("auth.orgPicker.signingIn")}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => finish(null)}
            disabled={!!choosing}
            className="self-center text-sm text-typography-600 underline"
          >
            {t("auth.orgPicker.cancel")}
          </button>
        </div>
      </ModalBody>
    </ComposedModal>
  );
};

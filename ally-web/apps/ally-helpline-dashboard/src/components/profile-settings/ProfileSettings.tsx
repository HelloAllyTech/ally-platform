import { FC } from "react";

import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { Button as DsButton, Dialog, Field, Input } from "@ally-ui-mono/design-system";

import { profileSettingsProps } from "./types";
import { ImageUploadField } from "../image-upload-field/ImageUploadField";

export const ProfileSettings: FC<profileSettingsProps> = ({
  isOpen,
  onClose,
  userData,
  formMethods,
  onButtonClick,
  getProfileUrl,
}) => {
  const { t } = useTranslation();

  const handleUploadFailure = () => {
    toast.error(t("profile.settings.error_image_size"));
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={open => {
        if (!open) onClose();
      }}
      title={t("profile.settings.title")}
      size="sm"
      footer={
        <>
          <DsButton variant="secondary" onClick={onClose}>
            {t("profile.settings.cancel")}
          </DsButton>
          <DsButton variant="primary" onClick={onButtonClick}>
            {t("profile.settings.done")}
          </DsButton>
        </>
      }
    >
      <div className="flex flex-col">
        <div className="flex flex-col gap-3">
          <ImageUploadField
            formMethods={formMethods}
            uploadId="profileImageUrl"
            uploadButtonName={t("profile.settings.upload_image")}
            uploadTitle={t("profile.settings.profile_image")}
            uploadHint={t("profile.settings.upload_hint")}
            onUpload={getProfileUrl}
            details={userData}
            onFailed={handleUploadFailure}
          />
          <div className="flex flex-col gap-5">
            <Field label={t("profile.settings.name")}>
              <Input placeholder={userData?.name ?? ""} disabled />
            </Field>
            <Field label={t("profile.settings.email")}>
              <Input placeholder={userData?.email ?? ""} disabled />
            </Field>
          </div>
        </div>
      </div>
    </Dialog>
  );
};

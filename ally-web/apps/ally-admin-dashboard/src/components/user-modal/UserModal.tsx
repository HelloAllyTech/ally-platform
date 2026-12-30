import { useEffect, useState } from "react";

import { Controller } from "react-hook-form";

import {
  Button as DsButton,
  Dialog,
  Dropdown,
  Field,
  Input,
  MultiCombobox,
  TabStrip,
  Textarea,
} from "@ally-ui-mono/design-system";
import { CreditField, ProfileCard, ToggleSwitch } from "@components";
import { en, FieldOptions, USER_MODAL_FIELDS_IDS, UserRole } from "@constants";
import { UserModalProps, FieldProps } from "@types";
import { formatCapitalizedEnum } from "@utils";

import { ImageUploadField } from "../image-upload-field/ImageUploadField";

export const UserModal: React.FC<UserModalProps> = ({
  isOpen = true,
  onClose: onCloseProp,
  title,
  fields,
  buttonName = "Save",
  details,
  handleClick,
  formMethods,
  imageUpload = false,
  uploadButtonName,
  uploadTitle,
  uploadId,
  uploadImageUrl,
  hasTabs = false,
  tabOptions,
  optionValues,
  extraContent,
}) => {
  const [activeTab, setActiveTab] = useState(tabOptions?.[0]?.id);

  useEffect(() => {
    setActiveTab(tabOptions?.[0]?.id);
  }, [tabOptions]);
  const control = formMethods?.control;
  const watchRoles = formMethods?.watch?.(USER_MODAL_FIELDS_IDS.ROLES) || [];
  const { isValid, isDirty } = formMethods?.formState || {};

  const handlePrimaryAction = formMethods
    ? formMethods.handleSubmit((data: any) => {
        if (handleClick) handleClick({ id: details?.id, ...data });
        formMethods.reset(data);
      })
    : handleClick;

  const handleCancel = () => {
    setActiveTab(tabOptions?.[0]?.id);
    onCloseProp();
  };

  const shouldShowField = (selectedField: FieldProps) => {
    if (
      selectedField.id === USER_MODAL_FIELDS_IDS.CREDITS &&
      fields.some(field => field.id === USER_MODAL_FIELDS_IDS.ROLES)
    ) {
      return Array.isArray(watchRoles) && watchRoles.includes(UserRole.LEARNER);
    }
    return true;
  };

  const handleLearnerRoleChange = (selectedRoles: string[]) => {
    if (!selectedRoles.includes(UserRole.LEARNER)) {
      formMethods.setValue(USER_MODAL_FIELDS_IDS.CREDITS, "", {
        shouldValidate: true,
      });
    }
  };

  const renderInputField = (field: FieldProps, index: number) => {
    if (!control) return null;

    return (
      <Controller
        key={index}
        name={field.id}
        control={control}
        defaultValue={details?.[field.id] ?? ""}
        rules={{
          required: field.required,
          maxLength: field.maxLength,
        }}
        render={({ field: controllerField, fieldState }) => (
          <div className="flex flex-col gap-2">
            <label
              htmlFor={field.id}
              className="text-sm text-typography-900 cursor-pointer font-primary"
            >
              {field.label}
              {field.required && <span className="text-destructive-500">*</span>}
            </label>
            <Input
              {...controllerField}
              value={controllerField.value ?? ""}
              id={field.id}
              type={field.inputType}
              placeholder={field.placeholder}
              aria-invalid={fieldState.error ? true : undefined}
            />
            {fieldState.error?.type === "maxLength" && (
              <span className="text-destructive-500 text-base">
                {en.userManagement.maxCharError(field.maxLength)}
              </span>
            )}
          </div>
        )}
      />
    );
  };

  const renderDropdownField = (field: FieldProps, index: number) => {
    if (!control) return null;

    return (
      <Controller
        key={index}
        name={field.id}
        control={control}
        rules={{
          required: field.required,
        }}
        defaultValue={details?.[field.id] ?? ""}
        render={({ field: controllerField }) => {
          // An option is a bare id and a name (an organisation's), shown exactly as written.
          const options = (field.options ?? []).map(option => ({
            id: option.id,
            value: String(option.id),
            label: "value" in option ? option.value : option.name,
          }));
          return (
            <Field label={field.label} required={field.required}>
              <Dropdown
                options={options}
                value={controllerField.value?.toString() || ""}
                onValueChange={value =>
                  controllerField.onChange(options.find(o => o.value === value)?.id ?? value)
                }
                placeholder={en.userManagement.selectOrg}
                loading={field.loading}
                emptyText={en.common.noOptionsAvailable}
                loadingText={en.common.loading}
              />
            </Field>
          );
        }}
      />
    );
  };

  const renderDropdownWithTagField = (field: FieldProps, index: number) => {
    if (!control) return null;

    // A tag this picker doesn't offer can be rendered but never removed or
    // re-added, so seed it only with the roles that ARE offered. The rest (the
    // super-admin tier, managed on the Ally admins tab) are shown as read-only
    // context by the caller's extraContent and re-added when the form is saved.
    const offeredRoles = new Set(
      (field.options ?? []).map(option => ("name" in option && option.name) || option.value),
    );
    const heldRoles: string[] = details?.roles ?? [];
    const heldOfferedRoles = heldRoles.filter(role => offeredRoles.has(role));
    const holdsUnofferedRole = heldRoles.some(role => !offeredRoles.has(role));

    return (
      <div key={field.id} className="flex flex-col gap-3">
        {details && <ProfileCard user={details} />}
        <Controller
          key={index}
          name={field.id}
          control={control}
          defaultValue={heldOfferedRoles}
          rules={{
            validate: (value: string[]) =>
              // "At least one role" is already satisfied by a role this picker
              // can't see, so an empty selection is valid for those accounts —
              // it's how the last app role gets taken off a staff account.
              holdsUnofferedRole ||
              (value && value.length > 0) ||
              en.userManagement.changeRoleErrorMessage,
          }}
          render={({ field: controllerField, fieldState }) => (
            <div className="flex flex-col gap-3">
              {heldOfferedRoles.length > 0 && (
                <p className="ds-type-body text-ds-ink">
                  {en.userManagement.currentRoles}{" "}
                  <span className="text-ds-ink-2">
                    {heldOfferedRoles.map(formatCapitalizedEnum).join(", ")}
                  </span>
                </p>
              )}
              <Field
                label={field.label}
                required={field.required}
                error={fieldState.error?.message}
              >
                <MultiCombobox
                  options={(field.options ?? []).map(option => {
                    const name = ("name" in option && option.name) || option.value;
                    return { value: name, label: formatCapitalizedEnum(name) };
                  })}
                  // Only the roles this picker offers are shown and sent back; the form's own
                  // value can also hold ones it never shows (see above).
                  values={(controllerField.value ?? heldOfferedRoles).filter((role: string) =>
                    offeredRoles.has(role),
                  )}
                  onValuesChange={(selectedRoles: string[]) => {
                    controllerField.onChange(selectedRoles);
                    handleLearnerRoleChange(selectedRoles);
                  }}
                  placeholder={field.placeholder}
                  removeLabel="Remove"
                  loading={field.loading}
                  emptyText={en.common.noOptionsAvailable}
                  loadingText={en.common.loading}
                />
              </Field>
            </div>
          )}
        />
      </div>
    );
  };

  const renderTextareaField = (field: FieldProps, index: number) => {
    if (!control) return null;

    return (
      <Controller
        key={index}
        name={field.id}
        control={control}
        defaultValue={details?.[field.id] ?? ""}
        rules={{
          maxLength: field.maxLength,
          required: field.required,
        }}
        render={({ field: controllerField, fieldState }) => (
          <div className="flex flex-col gap-2">
            <label
              htmlFor={field.id}
              className="text-sm text-typography-900 cursor-pointer font-primary"
            >
              {field.label}
              {field.required && <span className="text-destructive-500">*</span>}
            </label>
            <Textarea
              {...controllerField}
              value={controllerField.value ?? ""}
              id={field.id}
              aria-label={field.label}
              placeholder={field.placeholder}
              rows={4}
            />
            {fieldState.error?.type === "maxLength" && (
              <span className="text-destructive-500 text-xs">
                {en.userManagement.textAreaUpperLimit}
              </span>
            )}
          </div>
        )}
      />
    );
  };

  const renderCreditField = (field: FieldProps, index: number) => {
    if (!control) return null;
    return (
      <Controller
        key={index}
        name={field.id}
        control={control}
        rules={{
          validate: value => {
            if (!value) return en.userManagement.creditRequiredError;
            if (value < 0) return en.userManagement.creditNotNegativeError;
            if (value > field.maxLength) return en.userManagement.creditLimitError;
            return true;
          },
        }}
        defaultValue={details?.creditLimit ?? 0}
        render={({ field: controllerField, fieldState }) => (
          <>
            <CreditField
              onChange={controllerField.onChange}
              userData={details}
              value={controllerField.value ?? ""}
            />
            {fieldState.error && (
              <span className="text-destructive-500 text-xs">{fieldState.error.message}</span>
            )}
          </>
        )}
      />
    );
  };

  const renderDisabledField = (field: FieldProps) => {
    return (
      <div key={field.id} className="flex flex-col gap-2">
        <label
          htmlFor={field.id}
          className="text-sm text-typography-900 cursor-pointer font-primary"
        >
          {field.label}
        </label>

        <Input
          id={field.id}
          type={field.inputType}
          value={details?.[field.id] ?? ""}
          placeholder={field.placeholder ?? ""}
          disabled
        />
      </div>
    );
  };

  const renderField = (field: FieldProps, index: number) => {
    if (!shouldShowField(field)) {
      return null;
    }
    switch (field.fieldType) {
      case FieldOptions.INPUT:
        return renderInputField(field, index);
      case FieldOptions.DROPDOWN:
        return renderDropdownField(field, index);
      case FieldOptions.DROPDOWN_WITH_TAG:
        return renderDropdownWithTagField(field, index);
      case FieldOptions.TEXTAREA:
        return renderTextareaField(field, index);
      case FieldOptions.CREDITS:
        return renderCreditField(field, index);
      case FieldOptions.DISABLED_FIELD:
        return renderDisabledField(field);
      default:
        return null;
    }
  };

  if (!isOpen) return null;

  const showTabs = hasTabs && tabOptions?.length > 0;
  const isFirstTab = !hasTabs || activeTab === tabOptions?.[0]?.id;
  const isSecondTab = hasTabs && activeTab === tabOptions?.[1]?.id;
  const isPrimaryButtonDisabled = !isValid || !isDirty;

  return (
    <Dialog
      open
      onOpenChange={open => {
        if (!open) handleCancel();
      }}
      title={title ?? ""}
      footer={
        <>
          <DsButton variant="secondary" onClick={handleCancel} data-testid="cancel-button">
            {en.userManagement.cancel}
          </DsButton>
          <DsButton
            variant="primary"
            data-testid="save-button"
            onClick={handlePrimaryAction}
            disabled={isPrimaryButtonDisabled}
          >
            {buttonName}
          </DsButton>
        </>
      }
    >
      <div className="flex flex-col gap-4 md:gap-5">
        {/* Tabs */}
        {showTabs && (
          <div className="w-full mb-2 md:mb-6 flex-shrink-0">
            <TabStrip
              label={title ?? "Sections"}
              items={tabOptions.map(t => ({ value: t.id, label: t.label }))}
              value={activeTab ?? ""}
              onValueChange={setActiveTab}
            />
          </div>
        )}

        {/* Content */}
        <div>
          {isFirstTab && (
            <div className="flex flex-col gap-5">
              {imageUpload && (
                <ImageUploadField
                  formMethods={formMethods}
                  uploadId={uploadId}
                  uploadButtonName={uploadButtonName}
                  uploadTitle={uploadTitle}
                  onUpload={uploadImageUrl}
                  details={details}
                />
              )}
              {fields.map((field, index) => renderField(field, index))}
              {extraContent && (
                <div className="pt-2 border-t border-border-light">{extraContent}</div>
              )}
            </div>
          )}

          {isSecondTab && (
            <div className="flex flex-col gap-4">
              {optionValues?.map(tab => (
                <div
                  key={tab.id}
                  className="flex justify-between items-center gap-2 min-h-9 md:h-9"
                >
                  <label
                    htmlFor={tab.id}
                    className="text-sm text-typography-900 cursor-pointer font-primary"
                  >
                    {tab.label}
                  </label>
                  <div className="flex gap-2 items-center">
                    <ToggleSwitch enabled={tab.value} onChange={() => tab.onClick(!tab.value)} />
                    <span className="text-sm text-typography-600 font-normal">
                      {tab.value ? en.common.enabled : en.common.disabled}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
};

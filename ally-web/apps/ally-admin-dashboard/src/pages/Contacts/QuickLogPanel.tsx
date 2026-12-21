import { FC, useMemo, useState } from "react";

import { toast } from "sonner";

import { useAddCrmLogMutation, useGetCrmContactsQuery } from "@api";
import { EntitySidePanel } from "@components";
import { TextArea } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";

import { ContactPicker } from "./ContactPicker";
import { LogDatePicker, toIsoDay } from "./LogDatePicker";
import { useIsMobile } from "./useIsMobile";

const todayIso = () => toIsoDay(new Date());

interface QuickLogPanelProps {
  onClose: () => void;
}

/**
 * Log a conversation without first finding the contact in the list: pick anyone from a dropdown,
 * say what happened, save. The server stamps who logged it and when.
 */
export const QuickLogPanel: FC<QuickLogPanelProps> = ({ onClose }) => {
  const t = en.crm.quickLog;
  const logT = en.crm.logs;
  const isMobile = useIsMobile();
  const [contactId, setContactId] = useState("");
  const [summary, setSummary] = useState("");
  const [occurredOn, setOccurredOn] = useState(todayIso);

  // The whole shared list (not the page's search), so every contact can be picked.
  const { data, isLoading } = useGetCrmContactsQuery({ limit: 500 });
  const contacts = useMemo(() => data?.contacts ?? [], [data]);
  const [addLog, { isLoading: isSaving }] = useAddCrmLogMutation();

  const dirty = contactId !== "" || summary.trim() !== "";
  const canSave = contactId !== "" && summary.trim() !== "" && !isSaving;

  const handleSave = async () => {
    const contact = contacts.find(c => c.id === contactId);
    const result = await addLog({
      contactId,
      data: { summary: summary.trim(), occurredOn: occurredOn || undefined },
    });
    if ("error" in result && result.error) {
      toast.error(en.crm.toasts.logFailed);
      return;
    }
    toast.success(t.toast(contact?.fullName ?? ""));
    onClose();
  };

  return (
    <EntitySidePanel
      isOpen
      title={t.title}
      dirty={dirty}
      saveDisabled={!canSave}
      saveDisabledReason={t.contactRequired}
      unsavedChangesWarning={t.unsavedChangesWarning}
      stickyFooter
      onClose={onClose}
      onSave={handleSave}
    >
      <div
        className="flex flex-col gap-4 [&_input]:text-base [&_textarea]:text-base md:[&_input]:text-sm md:[&_textarea]:text-sm"
        data-testid="quick-log-panel"
      >
        {!isLoading && contacts.length === 0 ? (
          <p className="text-sm text-typography-700">{t.noContacts}</p>
        ) : (
          <>
            <ContactPicker
              id="quick-log-contact"
              label={t.contactLabel}
              placeholder={t.contactPlaceholder}
              contacts={contacts}
              value={contactId}
              disabled={isLoading}
              onChange={setContactId}
            />

            <div className="md:w-[220px]">
              <LogDatePicker
                id="quick-log-date"
                label={logT.dateLabel}
                value={occurredOn}
                onChange={setOccurredOn}
                size={isMobile ? "md" : "sm"}
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="quick-log-summary" className="text-sm text-typography-900">
                {logT.summaryLabel}
              </label>
              <TextArea
                id="quick-log-summary"
                labelText={logT.summaryLabel}
                hideLabel
                rows={6}
                placeholder={logT.summaryPlaceholder}
                value={summary}
                onChange={e => setSummary(e.target.value)}
              />
            </div>

            <p className="text-xs text-typography-700">{t.stamp}</p>
          </>
        )}
      </div>
    </EntitySidePanel>
  );
};

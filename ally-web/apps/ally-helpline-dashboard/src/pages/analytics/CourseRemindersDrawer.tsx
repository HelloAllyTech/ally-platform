import { FunctionComponent, useEffect, useState } from "react";

import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { Field, Input } from "@ally-ui-mono/design-system";
import { useUpdateCourseReminderMutation } from "@api";
import { Button, Drawer, ToggleSwitch } from "@components";
import { CourseReminderSetting } from "@types";

interface CourseRemindersDrawerProps {
  open: boolean;
  onClose: () => void;
  trackId: string;
  courseTitle: string;
  setting: CourseReminderSetting | undefined;
  /** Changing reminders needs `edit:learner-progress`; others see them read-only. */
  canEdit: boolean;
}

/** "2027-01-31" for the date field, in the admin's own time zone. */
const toDateField = (iso: string | null): string => {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** The end of that day, so a course is overdue only once the day is over. */
const fromDateField = (value: string): string | null =>
  value ? new Date(`${value}T23:59:59`).toISOString() : null;

export const formatReminderDate = (iso: string): string =>
  new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/**
 * "On", "On · due 15 Jan 2027", "Off" or "Off · due 15 Jan 2027": a due date
 * stands on its own (OPP-0916), so it shows whether or not reminders are on.
 */
export const reminderStatusLabel = (
  t: (key: string, options?: Record<string, unknown>) => string,
  setting: CourseReminderSetting | undefined,
): string => {
  const date = setting?.dueAt ? formatReminderDate(setting.dueAt) : null;
  if (setting?.enabled) {
    return date
      ? t("organizationMetrics.courseReminders.onWithDue", { date })
      : t("organizationMetrics.courseReminders.on");
  }
  return date
    ? t("organizationMetrics.courseReminders.offWithDue", { date })
    : t("organizationMetrics.courseReminders.off");
};

/**
 * Course reminders for one course (OPP-1055): an org admin turns them on and may set a due
 * date. Learners who started the course and haven't finished it get a reminder every two days
 * until they finish or turn them off; after the due date the reminder says it's overdue.
 */
export const CourseRemindersDrawer: FunctionComponent<CourseRemindersDrawerProps> = ({
  open,
  onClose,
  trackId,
  courseTitle,
  setting,
  canEdit,
}) => {
  const { t } = useTranslation();
  const [enabled, setEnabled] = useState(!!setting?.enabled);
  const [dueDate, setDueDate] = useState(toDateField(setting?.dueAt ?? null));
  const [save, { isLoading }] = useUpdateCourseReminderMutation();

  useEffect(() => {
    setEnabled(!!setting?.enabled);
    setDueDate(toDateField(setting?.dueAt ?? null));
  }, [setting, open]);

  const unchanged =
    enabled === !!setting?.enabled && dueDate === toDateField(setting?.dueAt ?? null);

  const onSave = async () => {
    try {
      await save({ trackId, enabled, dueAt: fromDateField(dueDate) }).unwrap();
      toast.success(t("organizationMetrics.courseReminders.saved"));
      onClose();
    } catch (err) {
      const message = (err as { data?: { message?: string } })?.data?.message;
      toast.error(message || t("organizationMetrics.courseReminders.saveError"));
    }
  };

  return (
    <Drawer open={open} onClose={onClose} title={t("organizationMetrics.courseReminders.title")}>
      <div className="flex flex-col gap-4" data-testid="course-reminders-drawer">
        <div className="text-sm font-medium text-typography-800">{courseTitle}</div>
        <p className="text-sm text-typography-600">
          {t("organizationMetrics.courseReminders.explainer")}
        </p>
        {canEdit ? (
          <>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm text-typography-800">
                {t("organizationMetrics.courseReminders.toggle")}
              </span>
              <span data-testid="course-reminders-toggle">
                <ToggleSwitch
                  enabled={enabled}
                  onChange={setEnabled}
                  label={t("organizationMetrics.courseReminders.toggle")}
                />
              </span>
            </div>
            <Field
              id={`course-reminder-due-${trackId}`}
              label={t("organizationMetrics.courseReminders.dueDate")}
              hint={t("organizationMetrics.courseReminders.dueDateHelp")}
            >
              <Input
                type="date"
                value={dueDate}
                onChange={e => setDueDate(e.target.value)}
                data-testid="course-reminders-due"
              />
            </Field>
            <div className="flex gap-2">
              <Button
                onClick={onSave}
                disabled={unchanged || isLoading}
                data-testid="course-reminders-save"
              >
                {t("organizationMetrics.courseReminders.save")}
              </Button>
              <Button variant="text" onClick={onClose}>
                {t("organizationMetrics.courseReminders.cancel")}
              </Button>
            </div>
          </>
        ) : (
          <p className="text-sm text-typography-800" data-testid="course-reminders-readonly">
            {reminderStatusLabel(t, setting)}
          </p>
        )}
      </div>
    </Drawer>
  );
};

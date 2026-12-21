import { FC, ReactNode, useState } from "react";

import { Link } from "react-router-dom";
import { toast } from "sonner";

import { useConvertLabRoleplayMutation, useGetLabRoleplayStudioDetailsQuery } from "@api";
import { Button } from "@components/button";
import { ConfirmDialog } from "@components/confirm-dialog";
import { InlineLoading, Tag } from "@components/design-system-v2/adapters/Controls";
import { ButtonVariant } from "@components/types";
import { ROUTES } from "@constants/common";
import { en } from "@constants/en";

const strings = en.labRoleplayStudio;

interface LabRoleplayStudioPanelProps {
  scenarioId: number;
  title: string;
  /** Whether this admin may change roleplays (Studio's Edit). */
  canConvert: boolean;
  /** After it is a normal roleplay: the page opens it in the editor. */
  onConverted: () => void;
}

const Row: FC<{ label: string; children: ReactNode }> = ({ label, children }) => (
  <div className="grid gap-1 md:grid-cols-[220px_1fr] py-3 border-b border-border-light last:border-0">
    <dt className="text-sm text-typography-600">{label}</dt>
    <dd className="text-sm text-typography-900 whitespace-pre-line">{children}</dd>
  </div>
);

/**
 * A released Lab roleplay on Studio's view and edit pages. Its row only lists it (it plays from
 * the Lab's code), so the form would be empty: this shows what the Lab built instead, and offers
 * to turn it into a normal roleplay, after which the editor and the Roleplay Agent keep building
 * it from those fields.
 */
export const LabRoleplayStudioPanel: FC<LabRoleplayStudioPanelProps> = ({
  scenarioId,
  title,
  canConvert,
  onConverted,
}) => {
  const { data, isLoading, isError } = useGetLabRoleplayStudioDetailsQuery(scenarioId);
  const [convert, { isLoading: isConverting }] = useConvertLabRoleplayMutation();
  const [confirming, setConfirming] = useState(false);

  const handleConvert = async () => {
    try {
      await convert(scenarioId).unwrap();
      setConfirming(false);
      toast.success(strings.converted);
      onConverted();
    } catch (error) {
      const message =
        (error as { data?: { message?: string } })?.data?.message ?? String(error ?? "");
      toast.error(strings.convertFailed(message));
    }
  };

  const labLink = data?.code
    ? `${ROUTES.ROLEPLAY_LAB}?view=roleplays&code=${encodeURIComponent(data.code)}`
    : ROUTES.ROLEPLAY_LAB;
  const withdrawn = data?.status === "withdrawn";

  return (
    <div
      className="flex flex-col gap-4 py-4 overflow-y-auto custom-scrollbar"
      data-testid="lab-roleplay-panel"
    >
      <div className="rounded-sm border border-primary-200 bg-primary-50 p-4" role="note">
        <div className="flex items-center gap-2">
          <Tag type="purple" size="sm" className="!m-0">
            {strings.listTag}
          </Tag>
          <p className="font-semibold text-typography-900">{strings.bannerTitle}</p>
        </div>
        <p className="mt-1 text-sm text-typography-800">{strings.bannerBody}</p>
        {withdrawn ? (
          <p className="mt-2 text-sm text-typography-800">{strings.withdrawn}</p>
        ) : (
          canConvert && <p className="mt-2 text-sm text-typography-800">{strings.convertHint}</p>
        )}
        <div className="mt-3 flex flex-wrap gap-3">
          {canConvert && !withdrawn && data?.status === "released" && (
            <Button
              variant={ButtonVariant.PRIMARY}
              onClick={() => setConfirming(true)}
              className="h-[40px] px-4"
              data-testid="lab-convert"
            >
              {strings.convert}
            </Button>
          )}
          <Link
            to={labLink}
            className="inline-flex h-[40px] items-center px-4 text-sm text-primary-600 hover:underline"
          >
            {strings.openInLab}
          </Link>
        </div>
      </div>

      {isLoading && <InlineLoading description={strings.detailsLoading} />}
      {isError && <p className="text-sm text-typography-600">{strings.detailsFailed}</p>}
      {data && (
        <dl
          className="rounded-sm border border-border-light bg-white px-4"
          data-testid="lab-details"
        >
          <Row label={strings.fields.character}>{data.about || data.character}</Row>
          <Row label={strings.fields.openingLine}>“{data.openingLine}”</Row>
          <Row label={strings.fields.brief}>{data.brief}</Row>
          <Row label={strings.fields.summary}>{data.summary}</Row>
          <Row label={strings.fields.skills}>
            {data.focusSkills
              .map(skill =>
                skill.competency
                  ? `${skill.competency} (${skill.code})`
                  : `${skill.code}: ${strings.fields.noCompetency}`,
              )
              .join("\n")}
          </Row>
          <Row label={strings.fields.languages}>{data.languages.join(", ")}</Row>
          {data.voice && (
            <Row label={strings.fields.voice}>
              {[data.voice.name, data.voice.gender].filter(Boolean).join(", ")}
            </Row>
          )}
          <Row label={strings.fields.setting}>{data.setting}</Row>
          <Row label={strings.fields.version}>
            {[data.code, data.version].filter(Boolean).join(" · ")}
          </Row>
        </dl>
      )}

      <ConfirmDialog
        isOpen={confirming}
        title={strings.confirmTitle(title)}
        consequence={strings.confirmBody}
        irreversible
        confirmLabel={isConverting ? strings.converting : strings.confirm}
        cancelLabel={strings.cancel}
        onConfirm={() => void handleConvert()}
        onCancel={() => setConfirming(false)}
        isLoading={isConverting}
      />
    </div>
  );
};

import { FC } from "react";

import { Button, RadioGroup, Select } from "@ally-ui-mono/design-system";
import { en } from "@constants";
import { LANDING_LIMITS, LandingChapter, StoryBeat } from "@types";

import {
  HelpTooltip,
  LandingBlockPanel,
  LandingTextField,
  hintClass,
  labelClass,
} from "./LandingFields";
import { LandingBlockProps, LandingSectionsProps } from "./landingTypes";

/** The library Select cannot hold an empty-string item, so "none" travels as this stand-in. */
const NONE = "__none__";

const BEAT_ORDER: StoryBeat[] = [
  StoryBeat.SETUP,
  StoryBeat.CONFLICT,
  StoryBeat.CHALLENGE,
  StoryBeat.CLIMAX,
  StoryBeat.RESOLUTION,
];

export const StoryArcBlock: FC<LandingBlockProps & LandingSectionsProps> = ({
  page,
  update,
  sections,
}) => {
  const copy = en.courseLanding.arc;
  const chaptersBySection = new Map(page.arc.chapters.map(chapter => [chapter.sectionId, chapter]));

  const setChapter = (sectionId: string, patch: Partial<Pick<LandingChapter, "beat" | "teaser">>) =>
    update(draft => {
      const existing = draft.arc.chapters.find(chapter => chapter.sectionId === sectionId);
      if (existing) Object.assign(existing, patch);
      else draft.arc.chapters.push({ sectionId, beat: null, teaser: null, ...patch });
    });

  return (
    <LandingBlockPanel
      title={en.courseLanding.blocks.arc}
      fallback={en.courseLanding.fallback.arc}
      isOff={!page.arc.enabled}
      intro={copy.helper}
    >
      {sections.length === 0 && <p className={hintClass}>{copy.empty}</p>}

      <div className="flex flex-col gap-3">
        {sections.map((section, index) => {
          const sectionId = section.serverId;
          const chapter = sectionId ? chaptersBySection.get(sectionId) : undefined;
          const title = section.title?.trim() || `Section ${index + 1}`;
          return (
            <div
              key={section.localId}
              className="flex flex-col gap-3 border border-border-light rounded-md p-3"
              data-testid="landing-chapter"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-col min-w-0">
                  <span className="text-xs text-typography-500">
                    {copy.chapterHeading(index + 1)}
                  </span>
                  <span className="text-sm font-medium text-typography-900 truncate">{title}</span>
                </div>
                {sectionId && (
                  <span className="inline-flex items-center gap-1.5">
                    <RadioGroup
                      label={`${copy.hardCall.label}: ${title}`}
                      value={page.arc.hardCallSectionId === sectionId ? sectionId : ""}
                      onValueChange={() => {
                        update(draft => {
                          draft.arc.hardCallSectionId = sectionId;
                        });
                      }}
                      options={[
                        {
                          value: sectionId,
                          label: (
                            <>
                              <span aria-hidden="true">{copy.hardCall.label}</span>
                              <span className="sr-only">{`${copy.hardCall.label}: ${title}`}</span>
                            </>
                          ),
                        },
                      ]}
                    />
                    <HelpTooltip label={copy.hardCall.tooltip} name={copy.hardCall.label} />
                  </span>
                )}
              </div>

              {sectionId ? (
                <div className="grid grid-cols-1 md:grid-cols-[180px_1fr] gap-3">
                  <div className="flex flex-col gap-1.5">
                    <span className="inline-flex items-center gap-1">
                      <label htmlFor={`landing-beat-${sectionId}`} className={labelClass}>
                        {copy.beat.label}
                      </label>
                      <HelpTooltip label={copy.beat.tooltip} name={copy.beat.label} />
                    </span>
                    <Select
                      id={`landing-beat-${sectionId}`}
                      value={chapter?.beat ?? NONE}
                      onValueChange={value =>
                        setChapter(sectionId, {
                          beat: value === NONE ? null : (value as StoryBeat),
                        })
                      }
                      options={[
                        { value: NONE, label: copy.beat.none },
                        ...BEAT_ORDER.map(beat => ({
                          value: beat,
                          label: copy.beat.options[beat],
                        })),
                      ]}
                    />
                  </div>
                  <LandingTextField
                    label={copy.teaser.label}
                    value={chapter?.teaser ?? null}
                    onChange={value => setChapter(sectionId, { teaser: value })}
                    max={LANDING_LIMITS.teaserMax}
                    placeholder={copy.teaser.placeholder}
                  />
                </div>
              ) : (
                <p className={hintClass}>{copy.unsaved}</p>
              )}
            </div>
          );
        })}
      </div>

      {page.arc.hardCallSectionId && (
        <div>
          <Button
            variant="link"
            size="sm"
            onClick={() => {
              update(draft => {
                draft.arc.hardCallSectionId = null;
              });
            }}
          >
            {copy.hardCall.clear}
          </Button>
        </div>
      )}
    </LandingBlockPanel>
  );
};

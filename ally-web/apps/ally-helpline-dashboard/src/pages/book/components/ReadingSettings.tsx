import { Minus, Plus, RotateCcw } from "lucide-react";

import { Button } from "@ally-ui-mono/design-system";

import { OptionGroup } from "./OptionGroup";
import { BOOK_EVENTS, BOOK_PROPS, useBookTrack } from "../analytics/bookAnalytics";
import { COPY } from "../copy";
import { activePreset, PRESETS, type PresetId, stepSize } from "../model/prefs";
import { type BookPrefs, SIZES } from "../state/bookLocalState";
import { useBookPrefs } from "../state/BookStateContext";

const S = COPY.settings;

/**
 * The body of the Aa panel (PLAN §9.6). Every control applies immediately to the
 * text behind it — there is no Save. Rendered inside a popover on wide screens and
 * a bottom sheet on phones.
 */
export const ReadingSettings = ({
  chapterMinutes,
  onShowLegend,
}: {
  /** Reading time of the open chapter at each depth, when a chapter is open. */
  chapterMinutes?: { essentials: number; full: number } | null;
  onShowLegend?: () => void;
}) => {
  const [prefs, setPrefsRaw] = useBookPrefs();
  const track = useBookTrack();
  const preset = activePreset(prefs);
  /** Which setting changed — its name, never its value (depth is reported on its own). */
  const changed = (setting: string) =>
    track(BOOK_EVENTS.BOOK_READING_SETTINGS_CHANGED, { [BOOK_PROPS.BOOK_SETTING]: setting });
  const setPrefs = (next: Partial<BookPrefs>, setting: string) => {
    setPrefsRaw(next);
    changed(setting);
  };
  const set =
    <K extends keyof BookPrefs>(key: K) =>
    (value: BookPrefs[K]) => {
      setPrefs({ [key]: value } as Partial<BookPrefs>, key);
      if (key === "depth")
        track(BOOK_EVENTS.BOOK_DEPTH_CHANGED, { [BOOK_PROPS.BOOK_DEPTH]: String(value) });
    };
  const sizeStep = SIZES.indexOf(prefs.size) + 1;

  return (
    <div className="book-settings">
      <OptionGroup<PresetId>
        label={S.presets}
        value={preset}
        variant="card"
        columns={3}
        onChange={id => setPrefs(PRESETS[id], "preset")}
        options={[
          { value: "comfortable", label: S.presetComfortable, hint: S.presetComfortableHint },
          { value: "large", label: S.presetLarge, hint: S.presetLargeHint },
          {
            value: "distractionFree",
            label: S.presetDistractionFree,
            hint: S.presetDistractionFreeHint,
          },
        ]}
      />

      <OptionGroup<BookPrefs["theme"]>
        label={S.theme}
        value={prefs.theme}
        variant="card"
        columns={4}
        onChange={set("theme")}
        options={[
          { value: "light", label: S.themeLight, attrs: { "data-swatch": "light" } },
          { value: "sepia", label: S.themeSepia, attrs: { "data-swatch": "sepia" } },
          { value: "dark", label: S.themeDark, attrs: { "data-swatch": "dark" } },
          { value: "system", label: S.themeSystem, attrs: { "data-swatch": "system" } },
        ]}
      />

      <div className="book-options">
        <div className="book-options__label" id="book-size-label">
          {S.textSize}
        </div>
        <div className="book-stepper" role="group" aria-labelledby="book-size-label">
          <Button
            variant="secondary"
            size="sm"
            icon={<Minus aria-hidden="true" size={16} />}
            onClick={() => setPrefs({ size: stepSize(prefs.size, -1) }, "size")}
            disabled={sizeStep === 1}
            aria-label={S.smaller}
          >
            <span aria-hidden="true" className="book-stepper__a book-stepper__a--small">
              A
            </span>
          </Button>
          <div className="book-stepper__dots" aria-live="polite">
            <span className="book-visually-hidden">{S.sizeValue(sizeStep)}</span>
            {SIZES.map((s, i) => (
              <span
                key={s}
                aria-hidden="true"
                className="book-stepper__dot"
                data-on={i < sizeStep ? "true" : "false"}
              />
            ))}
          </div>
          <Button
            variant="secondary"
            size="sm"
            icon={<Plus aria-hidden="true" size={16} />}
            onClick={() => setPrefs({ size: stepSize(prefs.size, 1) }, "size")}
            disabled={sizeStep === SIZES.length}
            aria-label={S.larger}
          >
            <span aria-hidden="true" className="book-stepper__a book-stepper__a--large">
              A
            </span>
          </Button>
        </div>
      </div>

      <OptionGroup<BookPrefs["font"]>
        label={S.font}
        value={prefs.font}
        variant="card"
        columns={2}
        onChange={set("font")}
        options={[
          { value: "serif", label: S.fontSerif, attrs: { "data-face": "serif" } },
          { value: "sans", label: S.fontSans, attrs: { "data-face": "sans" } },
          {
            value: "hyperlegible",
            label: S.fontHyperlegible,
            attrs: { "data-face": "hyperlegible" },
          },
          { value: "dyslexic", label: S.fontDyslexic, attrs: { "data-face": "dyslexic" } },
        ]}
      />

      <OptionGroup<BookPrefs["depth"]>
        label={S.depth}
        value={prefs.depth}
        variant="card"
        columns={2}
        onChange={set("depth")}
        options={[
          {
            value: "essentials",
            label: S.depthEssentials,
            hint: chapterMinutes
              ? S.depthReadingTime(chapterMinutes.essentials)
              : S.depthEssentialsHint,
          },
          {
            value: "full",
            label: S.depthFull,
            hint: chapterMinutes ? S.depthReadingTime(chapterMinutes.full) : S.depthFullHint,
          },
        ]}
      />

      <OptionGroup<BookPrefs["width"]>
        label={S.width}
        value={prefs.width}
        columns={3}
        onChange={set("width")}
        options={[
          { value: "narrow", label: S.widthNarrow },
          { value: "comfortable", label: S.widthComfortable },
          { value: "wide", label: S.widthWide },
        ]}
      />

      <OptionGroup<BookPrefs["spacing"]>
        label={S.spacing}
        value={prefs.spacing}
        columns={3}
        onChange={set("spacing")}
        options={[
          { value: "compact", label: S.spacingCompact },
          { value: "comfortable", label: S.spacingComfortable },
          { value: "airy", label: S.spacingAiry },
        ]}
      />

      <div className="book-settings__foot">
        <Button
          variant="link"
          size="sm"
          icon={<RotateCcw aria-hidden="true" size={16} />}
          onClick={() => setPrefs({ theme: "system", ...PRESETS.comfortable }, "reset")}
        >
          {S.reset}
        </Button>
        {onShowLegend && (
          <Button variant="link" size="sm" onClick={onShowLegend}>
            {S.help}
          </Button>
        )}
      </div>
    </div>
  );
};

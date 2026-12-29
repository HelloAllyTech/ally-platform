import { FC, useCallback, useRef, useState } from "react";

import { ChevronLeft, ChevronRight, X } from "lucide-react";

import { Block } from "./BlockControls";
import { cloneConfig, withText } from "./edit";
import { EditableImage } from "./EditableImage";
import { EditableText } from "./EditableText";
import { LANDING_CHROME, LANGUAGE_NAMES_EN, pickText } from "./languages";
import {
  LandingImageUploader,
  LandingLanguage,
  LandingQuoteSlide,
  LANDING_PAGE_LIMITS,
} from "./types";
import { cx } from "../../lib/cx";
import { Button } from "../Button";
import { PagerDots } from "../PagerDots";

interface QuoteSliderProps {
  enabled: boolean;
  slides: LandingQuoteSlide[];
  language: LandingLanguage;
  defaultLanguage: LandingLanguage;
  editable: boolean;
  onToggle: (next: boolean) => void;
  onSlidesChange: (next: LandingQuoteSlide[]) => void;
  onUpload?: LandingImageUploader;
  /** The focus template: quotes on a tinted panel, across the whole column. */
  tinted?: boolean;
}

const AVATAR =
  "flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-ds-full border border-ds-line bg-ds-accent-soft";

const blankSlide = (): LandingQuoteSlide => ({ quote: {}, name: {}, role: {}, photoUrl: null });

/**
 * The quote slider. A scroll-snap track, so a phone swipes it natively, with
 * arrows and dots for everyone else. It never advances on its own: on a page
 * about suicide prevention, text that moves while someone reads it is the wrong
 * default. While editing, each slide's text and photo are edited where they
 * stand, and slides can be added or removed.
 */
export const QuoteSlider: FC<QuoteSliderProps> = ({
  enabled,
  slides,
  language,
  defaultLanguage,
  editable,
  onToggle,
  onSlidesChange,
  onUpload,
  tinted = false,
}) => {
  const chrome = LANDING_CHROME[language];
  const languageName = LANGUAGE_NAMES_EN[language];
  const track = useRef<HTMLUListElement | null>(null);
  const [active, setActive] = useState(0);

  const goTo = useCallback(
    (index: number) => {
      const element = track.current;
      const clamped = Math.max(0, Math.min(slides.length - 1, index));
      setActive(clamped);
      element?.scrollTo?.({ left: clamped * element.clientWidth, behavior: "smooth" });
    },
    [slides.length],
  );

  const onScroll = () => {
    const element = track.current;
    if (element?.clientWidth) setActive(Math.round(element.scrollLeft / element.clientWidth));
  };

  const edit = (index: number, change: (slide: LandingQuoteSlide) => void) => {
    const next = cloneConfig(slides);
    change(next[index]);
    onSlidesChange(next);
  };

  if (!editable && (!enabled || slides.length === 0)) return null;

  return (
    <Block label="Quote slider" enabled={enabled} editable={editable} onToggle={onToggle}>
      <section
        className={cx("mx-auto mt-ds-2 w-full py-ds-2", !tinted && "max-w-2xl")}
        aria-roledescription="carousel"
        aria-label={chrome.options}
      >
        {slides.length === 0 && editable && (
          <p className="ds-type-caption m-0 mb-ds-2 italic text-ds-muted">
            No quotes yet. Add the first one below.
          </p>
        )}
        <ul
          className="m-0 flex list-none snap-x snap-mandatory overflow-x-auto p-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          ref={track}
          onScroll={onScroll}
        >
          {slides.map((slide, index) => (
            <li
              key={index}
              className="shrink-0 basis-full snap-start px-ds-1"
              aria-roledescription="slide"
              aria-label={`${index + 1} / ${slides.length}`}
            >
              <blockquote
                className={cx(
                  "group/quote relative m-0 rounded-ds-card border p-ds-6 max-sm:p-ds-5",
                  tinted ? "border-transparent bg-ds-accent-soft" : "border-ds-line bg-ds-surface",
                )}
              >
                {editable && (
                  <div className="absolute right-ds-2 top-ds-2 opacity-0 focus-within:opacity-100 group-hover/quote:opacity-100">
                    <Button
                      variant="secondary"
                      size="xs"
                      iconOnly
                      aria-label={`Remove quote ${index + 1}`}
                      title="Remove this quote"
                      icon={<X aria-hidden />}
                      onClick={() => onSlidesChange(slides.filter((_, at) => at !== index))}
                    />
                  </div>
                )}
                <EditableText
                  tag="p"
                  multiline
                  className="ds-type-h3 m-0 mb-ds-4 block text-ds-ink"
                  editable={editable}
                  value={
                    editable
                      ? (slide.quote[language] ?? "")
                      : pickText(slide.quote, language, defaultLanguage)
                  }
                  placeholder={`Add the quote in ${languageName}`}
                  onChange={value =>
                    edit(index, item => (item.quote = withText(item.quote, language, value)))
                  }
                />
                <footer className="flex items-center gap-ds-3">
                  <EditableImage
                    className={AVATAR}
                    imageClassName="h-full w-full object-cover"
                    compact
                    src={slide.photoUrl}
                    alt={pickText(slide.name, language, defaultLanguage)}
                    editable={editable}
                    emptyLabel="Add a photo"
                    onUpload={onUpload}
                    onChange={photoUrl => edit(index, item => (item.photoUrl = photoUrl))}
                  />
                  {!editable && !slide.photoUrl && <span className={AVATAR} aria-hidden="true" />}
                  <span className="ds-type-body-compact flex flex-col text-ds-ink">
                    <EditableText
                      editable={editable}
                      value={
                        editable
                          ? (slide.name[language] ?? "")
                          : pickText(slide.name, language, defaultLanguage)
                      }
                      placeholder="Name"
                      onChange={value =>
                        edit(index, item => (item.name = withText(item.name, language, value)))
                      }
                    />
                    <EditableText
                      className="ds-type-caption text-ds-muted"
                      editable={editable}
                      value={
                        editable
                          ? (slide.role[language] ?? "")
                          : pickText(slide.role, language, defaultLanguage)
                      }
                      placeholder="Role"
                      onChange={value =>
                        edit(index, item => (item.role = withText(item.role, language, value)))
                      }
                    />
                  </span>
                </footer>
              </blockquote>
            </li>
          ))}
        </ul>

        {slides.length > 1 && (
          <div className="mt-ds-3 flex items-center justify-center gap-ds-3">
            <Button
              variant="secondary"
              size="sm"
              iconOnly
              aria-label={chrome.previousQuote}
              icon={<ChevronLeft aria-hidden />}
              disabled={active === 0}
              onClick={() => goTo(active - 1)}
            />
            <PagerDots
              aria-label={chrome.options}
              items={slides.map((_, index) => ({
                key: String(index),
                label: chrome.goToQuote.replace("{n}", String(index + 1)),
              }))}
              current={active}
              onSelect={goTo}
            />
            <Button
              variant="secondary"
              size="sm"
              iconOnly
              aria-label={chrome.nextQuote}
              icon={<ChevronRight aria-hidden />}
              disabled={active === slides.length - 1}
              onClick={() => goTo(active + 1)}
            />
          </div>
        )}

        {editable && slides.length < LANDING_PAGE_LIMITS.SLIDES && (
          <div className="mt-ds-2">
            <Button
              variant="link"
              size="sm"
              onClick={() => {
                onSlidesChange([...slides, blankSlide()]);
                setTimeout(() => goTo(slides.length), 0);
              }}
            >
              + Add a quote
            </Button>
          </div>
        )}
      </section>
    </Block>
  );
};

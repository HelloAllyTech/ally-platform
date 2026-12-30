import { FC, MouseEvent, ReactNode } from "react";

import { X } from "lucide-react";

import { AllyLogo } from "./AllyLogo";
import { Block } from "./BlockControls";
import { cloneConfig, withText } from "./edit";
import { EditableImage } from "./EditableImage";
import { EditableText } from "./EditableText";
import { LANDING_CHROME, LANGUAGE_LABELS, LANGUAGE_NAMES_EN, pickText } from "./languages";
import { LinkField } from "./LinkField";
import { QuoteSlider } from "./QuoteSlider";
import {
  LANDING_CARD_KEYS,
  LandingBranding,
  LandingCard,
  LandingCardKey,
  LandingImageUploader,
  LandingLanguage,
  LandingPageConfig,
  LANDING_PAGE_LIMITS,
} from "./types";
import { cx } from "../../lib/cx";
import { Button } from "../Button";
import { Checkbox } from "../Choice";
import { Dropdown } from "../Dropdown";

export interface LandingPageViewProps {
  config: LandingPageConfig;
  branding: LandingBranding;
  language: LandingLanguage;
  onLanguageChange: (language: LandingLanguage) => void;
  /** Which block's own page is open, or null for the landing page. */
  section: LandingCardKey | null;
  onSectionChange: (section: LandingCardKey | null) => void;
  /** The draft with in-place controls. Off is the page exactly as visitors see it. */
  editable?: boolean;
  onConfigChange?: (next: LandingPageConfig) => void;
  onUploadImage?: LandingImageUploader;
  /** Opens the login panel. Left out where logging in makes no sense (the editor). */
  onLogIn?: () => void;
  /** Real addresses for the section links, so they can open in a new tab on the public site. */
  sectionHref?: (section: LandingCardKey | null) => string;
  /** Rendered after the page: the login panel and the like. */
  children?: ReactNode;
  /**
   * Make the page at least as tall as the screen, so the footer rests at the bottom of a
   * short page. The public site wants it; the editor, which has a toolbar above, does not.
   */
  fillScreen?: boolean;
}

const CARD =
  "flex flex-col gap-ds-2 text-left text-ds-ink no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-accent";
const PARTNER_LOGO = "block h-3.5 w-auto max-sm:h-3";
const MAIN = "mx-auto flex w-full shrink-0 grow flex-col px-ds-4 pb-ds-6 max-sm:pb-ds-4";
const MUTED_NOTE = "ds-type-caption text-ds-muted";

/** A click that should open a new tab or window is left to the browser. */
const isPlainClick = (event: MouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/**
 * One landing page, drawn from its configuration in one of three templates.
 * The public site and the admin editor both render this component; the only
 * difference is `editable`, which turns every text into click-to-edit, gives
 * every image a hover cross and upload button, and lets each block be hidden.
 * Navigation between the landing page and a block's page is state the caller
 * owns, so the editor needs no router and the public site can use real URLs.
 */
export const LandingPageView: FC<LandingPageViewProps> = ({
  config,
  branding,
  language,
  onLanguageChange,
  section,
  onSectionChange,
  editable = false,
  onConfigChange,
  onUploadImage,
  onLogIn,
  sectionHref,
  children,
  fillScreen = false,
}) => {
  const chrome = LANDING_CHROME[language];
  const languageName = LANGUAGE_NAMES_EN[language];
  const split = config.template === "split";
  const focus = config.template === "focus";
  const defaultLanguage = config.languages.default;

  const change = (edit: (draft: LandingPageConfig) => void) => {
    if (!onConfigChange) return;
    const next = cloneConfig(config);
    edit(next);
    onConfigChange(next);
  };

  /** What this text shows: while editing, only this language; otherwise with the fallback. */
  const shown = (text: Partial<Record<LandingLanguage, string>> | undefined): string =>
    editable ? (text?.[language] ?? "") : pickText(text, language, defaultLanguage);

  const open = (event: MouseEvent, target: LandingCardKey | null) => {
    if (editable || isPlainClick(event)) event.preventDefault();
    if (editable || isPlainClick(event)) onSectionChange(target);
  };

  const card = (key: LandingCardKey): LandingCard =>
    config.cards.items.find(item => item.key === key) as LandingCard;

  const editCard = (key: LandingCardKey, edit: (card: LandingCard) => void) =>
    change(draft => edit(draft.cards.items.find(item => item.key === key) as LandingCard));

  // ---- header ----------------------------------------------------------------

  const tenantLogo = branding.logoUrl;
  const logoSrc = config.logo.source === "custom" ? config.logo.url : tenantLogo;
  const logoAlt = pickText(config.logo.alt, language, defaultLanguage) || branding.displayName;

  const header = (
    <header className="flex items-center justify-between gap-ds-3 border-b border-ds-line bg-ds-surface px-ds-4 py-ds-3">
      <span className="flex min-w-0 items-center gap-ds-3">
        <EditableImage
          imageClassName="block h-10 w-auto max-w-[200px] object-contain max-sm:h-8"
          src={logoSrc}
          alt={logoAlt}
          editable={editable}
          emptyLabel={config.logo.source === "custom" ? "Add a logo" : "Upload a different logo"}
          removable={config.logo.source === "custom"}
          onUpload={onUploadImage}
          onChange={url =>
            change(draft => {
              draft.logo.source = url ? "custom" : "tenant";
              draft.logo.url = url;
            })
          }
        />
        {!logoSrc && <span className="ds-type-h4">{branding.displayName}</span>}
        {editable && logoSrc && config.logo.source === "tenant" && (
          <span className={MUTED_NOTE}>Organization logo</span>
        )}
      </span>
      <div className="flex items-center gap-ds-3">
        <Button variant="secondary" onClick={onLogIn} disabled={!onLogIn && !editable}>
          {chrome.logIn}
        </Button>
        {config.languages.enabled.length > 1 && (
          <div className="w-32" aria-label={chrome.language}>
            <Dropdown
              aria-label={chrome.language}
              value={LANGUAGE_LABELS[language]}
              options={config.languages.enabled.map(code => ({
                value: LANGUAGE_LABELS[code],
                label: LANGUAGE_LABELS[code],
              }))}
              onValueChange={label =>
                onLanguageChange(
                  config.languages.enabled.find(code => LANGUAGE_LABELS[code] === label) ??
                    defaultLanguage,
                )
              }
            />
          </div>
        )}
      </div>
    </header>
  );

  const helpline = (
    <Block
      label="Helpline line"
      enabled={config.helpline.enabled}
      editable={editable}
      onToggle={next => change(draft => (draft.helpline.enabled = next))}
    >
      <div
        className="ds-type-body-compact border-b border-ds-line bg-ds-accent-soft px-ds-4 py-ds-3 text-center text-ds-accent-text"
        role="note"
      >
        <EditableText
          editable={editable}
          value={shown(config.helpline.text)}
          placeholder={`Add the helpline line in ${languageName}`}
          onChange={value =>
            change(draft => (draft.helpline.text = withText(draft.helpline.text, language, value)))
          }
        />
      </div>
    </Block>
  );

  // ---- landing page ------------------------------------------------------------

  const home = (
    <main className={cx(MAIN, focus ? "max-w-2xl" : "max-w-4xl")}>
      <section
        className={cx(
          "flex flex-col gap-ds-4 pb-ds-4 pt-ds-8 max-sm:pb-ds-2 max-sm:pt-ds-6",
          focus ? "order-2 items-start text-left" : "order-1 items-center text-center",
          split && "sm:flex-row sm:gap-ds-8 sm:text-left",
        )}
      >
        <div className={split ? "sm:flex-1" : undefined}>
          <EditableText
            tag="h1"
            className="ds-type-display m-0 mb-ds-2 max-sm:text-3xl"
            editable={editable}
            value={shown(config.headings.first)}
            placeholder={`Add the first heading in ${languageName}`}
            onChange={value =>
              change(
                draft => (draft.headings.first = withText(draft.headings.first, language, value)),
              )
            }
          />
          <EditableText
            tag="p"
            className="ds-type-h3 m-0 mb-ds-2"
            editable={editable}
            value={shown(config.headings.second)}
            placeholder={`Add the second heading in ${languageName}`}
            onChange={value =>
              change(
                draft => (draft.headings.second = withText(draft.headings.second, language, value)),
              )
            }
          />
          <EditableText
            tag="p"
            multiline
            className={cx("ds-type-body m-0 text-ds-ink-2", !split && !focus && "mx-auto max-w-md")}
            editable={editable}
            value={shown(config.headings.third)}
            placeholder={`Add the third heading in ${languageName}`}
            onChange={value =>
              change(
                draft => (draft.headings.third = withText(draft.headings.third, language, value)),
              )
            }
          />
        </div>
        {(editable || (config.hero.enabled && config.hero.imageUrl)) && (
          <Block
            label="Hero image"
            enabled={config.hero.enabled}
            editable={editable}
            onToggle={next => change(draft => (draft.hero.enabled = next))}
            className={cx("w-full", split && "sm:flex-1")}
          >
            <EditableImage
              className="block w-full"
              imageClassName="block max-h-[340px] w-full rounded-ds-card object-cover"
              src={config.hero.imageUrl}
              alt={pickText(config.hero.imageAlt, language, defaultLanguage)}
              editable={editable}
              emptyLabel="Add a hero image"
              onUpload={onUploadImage}
              onChange={url => change(draft => (draft.hero.imageUrl = url))}
            />
          </Block>
        )}
      </section>

      <div className={split ? "order-3" : focus ? "order-1 mt-ds-4" : "order-2"}>
        <QuoteSlider
          enabled={config.slider.enabled}
          slides={config.slider.slides}
          language={language}
          defaultLanguage={defaultLanguage}
          editable={editable}
          onToggle={next => change(draft => (draft.slider.enabled = next))}
          onSlidesChange={slides => change(draft => (draft.slider.slides = slides))}
          onUpload={onUploadImage}
          tinted={focus}
        />
      </div>

      <div className={split ? "order-2" : "order-3"}>
        <Block
          label="Cards"
          enabled={config.cards.enabled}
          editable={editable}
          onToggle={next => change(draft => (draft.cards.enabled = next))}
        >
          <section
            className={cx(
              "mt-ds-2 grid py-ds-4",
              focus ? "grid-cols-1" : "gap-ds-3",
              !focus && !split && "sm:grid-cols-[repeat(auto-fit,minmax(220px,1fr))]",
            )}
            aria-label={chrome.options}
          >
            {LANDING_CARD_KEYS.map(key => {
              const item = card(key);
              if (!editable && !item.enabled) return null;
              const cardClass = cx(
                CARD,
                focus
                  ? "border-b border-ds-line py-ds-4"
                  : "rounded-ds-card border border-ds-line bg-ds-surface p-ds-5 max-sm:p-ds-4",
                split && "sm:flex-row sm:flex-wrap sm:items-baseline sm:gap-x-ds-6",
              );
              const inner = (
                <>
                  <EditableText
                    className={cx("ds-type-h4", split && "sm:basis-52")}
                    editable={editable}
                    stopClick
                    value={shown(item.title)}
                    placeholder={`Add the card title in ${languageName}`}
                    onChange={value =>
                      editCard(
                        key,
                        target => (target.title = withText(target.title, language, value)),
                      )
                    }
                  />
                  <EditableText
                    className={cx("ds-type-body-compact text-ds-ink-2", split && "sm:flex-1")}
                    multiline
                    editable={editable}
                    stopClick
                    value={shown(item.intro)}
                    placeholder={`Add a short intro in ${languageName}`}
                    onChange={value =>
                      editCard(
                        key,
                        target => (target.intro = withText(target.intro, language, value)),
                      )
                    }
                  />
                </>
              );
              if (editable) {
                return (
                  <div key={key} className={cx(cardClass, !item.enabled && "opacity-50")}>
                    {inner}
                    <span className="mt-ds-2 flex gap-ds-3">
                      <Button variant="link" size="sm" onClick={() => onSectionChange(key)}>
                        Edit this page ›
                      </Button>
                      <Button
                        variant="link"
                        size="sm"
                        onClick={() => editCard(key, target => (target.enabled = !target.enabled))}
                      >
                        {item.enabled ? "Hide card" : "Show card"}
                      </Button>
                    </span>
                  </div>
                );
              }
              return (
                <a
                  key={key}
                  className={cx(cardClass, "hover:border-ds-accent")}
                  href={sectionHref?.(key) ?? "#"}
                  onClick={event => open(event, key)}
                >
                  {inner}
                </a>
              );
            })}
          </section>
        </Block>
      </div>
    </main>
  );

  // ---- a block's own page ------------------------------------------------------

  const sectionPage = (key: LandingCardKey) => {
    const item = card(key);
    return (
      <main className={cx(MAIN, focus ? "max-w-2xl" : "max-w-4xl")}>
        <nav className="ds-type-body-compact pb-ds-1 pt-ds-5" aria-label={chrome.breadcrumb}>
          <ol className="m-0 flex list-none flex-wrap items-center gap-ds-2 p-0">
            <li>
              <a
                className="text-ds-accent-text"
                href={sectionHref?.(null) ?? "#"}
                onClick={event => open(event, null)}
              >
                {chrome.home}
              </a>
            </li>
            <li
              aria-current="page"
              className="text-ds-ink-2 before:mr-ds-2 before:text-ds-muted before:content-['/']"
            >
              {shown(item.title) || (editable ? "Untitled" : "")}
            </li>
          </ol>
        </nav>

        <header className="pb-ds-4 pt-ds-2">
          <EditableText
            tag="h1"
            className="ds-type-h1 m-0 mb-ds-2"
            editable={editable}
            value={shown(item.title)}
            placeholder={`Add the page title in ${languageName}`}
            onChange={value =>
              editCard(key, target => (target.title = withText(target.title, language, value)))
            }
          />
          <EditableText
            tag="p"
            multiline
            className="ds-type-body m-0 max-w-xl text-ds-ink-2"
            editable={editable}
            value={shown(item.intro)}
            placeholder={`Add an intro in ${languageName}`}
            onChange={value =>
              editCard(key, target => (target.intro = withText(target.intro, language, value)))
            }
          />
        </header>

        <ul className="m-0 grid list-none gap-ds-3 p-0 pb-ds-4 sm:grid-cols-[repeat(auto-fit,minmax(220px,1fr))]">
          {item.entries.map((entry, index) => {
            const body = (
              <>
                <EditableText
                  className="ds-type-h4"
                  editable={editable}
                  stopClick
                  value={shown(entry.title)}
                  placeholder={`Add a title in ${languageName}`}
                  onChange={value =>
                    editCard(
                      key,
                      target =>
                        (target.entries[index].title = withText(
                          target.entries[index].title,
                          language,
                          value,
                        )),
                    )
                  }
                />
                <EditableText
                  className="ds-type-body-compact text-ds-muted"
                  multiline
                  editable={editable}
                  stopClick
                  value={shown(entry.description)}
                  placeholder={`Add a description in ${languageName}`}
                  onChange={value =>
                    editCard(
                      key,
                      target =>
                        (target.entries[index].description = withText(
                          target.entries[index].description,
                          language,
                          value,
                        )),
                    )
                  }
                />
              </>
            );
            return (
              <li
                key={index}
                className="group/item relative flex flex-col items-start gap-ds-1 rounded-ds-card border border-ds-line bg-ds-surface p-ds-5 max-sm:p-ds-4"
              >
                {editable ? (
                  <>
                    <div className="absolute right-ds-2 top-ds-2 opacity-0 focus-within:opacity-100 group-hover/item:opacity-100">
                      <Button
                        variant="secondary"
                        size="xs"
                        iconOnly
                        aria-label={`Remove entry ${index + 1}`}
                        title="Remove this entry"
                        icon={<X aria-hidden />}
                        onClick={() => editCard(key, target => target.entries.splice(index, 1))}
                      />
                    </div>
                    {body}
                    <LinkField
                      label="Link"
                      value={entry.linkUrl}
                      onChange={url =>
                        editCard(key, target => (target.entries[index].linkUrl = url))
                      }
                    />
                  </>
                ) : entry.linkUrl ? (
                  <a
                    className="flex flex-col gap-ds-1 text-ds-ink no-underline"
                    href={entry.linkUrl}
                  >
                    {body}
                  </a>
                ) : (
                  body
                )}
              </li>
            );
          })}
        </ul>

        {editable && item.entries.length < LANDING_PAGE_LIMITS.ENTRIES_PER_CARD && (
          <div className="self-start">
            <Button
              variant="link"
              size="sm"
              onClick={() =>
                editCard(key, target =>
                  target.entries.push({ title: {}, description: {}, linkUrl: null }),
                )
              }
            >
              + Add an entry
            </Button>
          </div>
        )}
      </main>
    );
  };

  // ---- footer ------------------------------------------------------------------

  const footer = (
    <footer
      className={cx(
        "ds-type-caption w-full border-t border-ds-line bg-ds-surface px-ds-4 py-ds-3 text-center text-ds-muted max-sm:py-ds-2",
        // Pinned for visitors. While editing, its controls are tall and would cover the work.
        !editable && "sticky bottom-0 z-[1]",
      )}
    >
      <Block
        label="Disclaimer"
        enabled={config.footer.disclaimer.enabled}
        editable={editable}
        onToggle={next => change(draft => (draft.footer.disclaimer.enabled = next))}
      >
        <EditableText
          tag="p"
          multiline
          className="m-0"
          editable={editable}
          value={shown(config.footer.disclaimer.text)}
          placeholder={`Add the disclaimer in ${languageName}`}
          onChange={value =>
            change(
              draft =>
                (draft.footer.disclaimer.text = withText(
                  draft.footer.disclaimer.text,
                  language,
                  value,
                )),
            )
          }
        />
      </Block>

      <div className="mt-ds-3 flex items-center justify-between gap-ds-4 max-sm:mt-ds-2">
        <div className="flex items-center gap-ds-4">
          {editable && (
            <span className="flex gap-ds-3">
              <Checkbox
                label="Ally logo"
                checked={config.footer.showAllyLogo}
                onCheckedChange={checked => change(draft => (draft.footer.showAllyLogo = checked))}
              />
              <Checkbox
                label="Organization logo"
                checked={config.footer.showTenantLogo}
                onCheckedChange={checked =>
                  change(draft => (draft.footer.showTenantLogo = checked))
                }
              />
            </span>
          )}
          {config.footer.showTenantLogo && tenantLogo && (
            <img className="block h-6 w-auto" src={tenantLogo} alt={branding.displayName} />
          )}
          {config.footer.showAllyLogo && (
            <span className="block w-10 text-ds-ink max-sm:w-8 [&>svg]:h-auto [&>svg]:w-full">
              <AllyLogo />
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-ds-4">
          {config.footer.partners.map((partner, index) => (
            <span key={index} className="inline-flex flex-col items-end gap-ds-1">
              {editable ? (
                <>
                  <EditableImage
                    imageClassName={PARTNER_LOGO}
                    src={partner.logoUrl}
                    alt={partner.name}
                    editable
                    emptyLabel={partner.name || "Partner logo"}
                    onUpload={onUploadImage}
                    onChange={url =>
                      change(draft => {
                        if (url) draft.footer.partners[index].logoUrl = url;
                        else draft.footer.partners.splice(index, 1);
                      })
                    }
                  />
                  <EditableText
                    editable
                    value={partner.name}
                    placeholder="Partner name"
                    onChange={value => change(draft => (draft.footer.partners[index].name = value))}
                  />
                  <LinkField
                    label="Link"
                    value={partner.linkUrl}
                    onChange={url => change(draft => (draft.footer.partners[index].linkUrl = url))}
                  />
                </>
              ) : partner.linkUrl ? (
                <a href={partner.linkUrl} target="_blank" rel="noreferrer">
                  <img className={PARTNER_LOGO} src={partner.logoUrl} alt={partner.name} />
                </a>
              ) : (
                <img className={PARTNER_LOGO} src={partner.logoUrl} alt={partner.name} />
              )}
            </span>
          ))}
          {editable && config.footer.partners.length < LANDING_PAGE_LIMITS.PARTNERS && (
            <EditableImage
              src={null}
              alt=""
              editable
              emptyLabel="+ Add a partner logo"
              onUpload={onUploadImage}
              onChange={url => {
                if (url) {
                  change(draft =>
                    draft.footer.partners.push({ name: "", logoUrl: url, linkUrl: null }),
                  );
                }
              }}
            />
          )}
        </div>
      </div>
    </footer>
  );

  return (
    <div
      // `lp` styles nothing: the editor's layout and the tests find the page by it.
      className={cx(
        "lp ds-type-body flex flex-col bg-ds-paper text-ds-ink",
        fillScreen ? "min-h-screen" : "min-h-full",
      )}
      lang={language}
      data-template={config.template}
      data-editing={editable ? "true" : "false"}
      data-fill={fillScreen ? "true" : "false"}
    >
      {header}
      {helpline}
      {section ? sectionPage(section) : home}
      {footer}
      {children}
    </div>
  );
};

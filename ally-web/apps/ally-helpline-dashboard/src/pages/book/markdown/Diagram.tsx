import { useEffect, useId, useRef, useState } from "react";

import DOMPurify from "dompurify";
import { Maximize2 } from "lucide-react";

import { useFocusTrap } from "../components/Sheet";
import { COPY } from "../copy";

/**
 * A ```mermaid diagram (PLAN §8, §9.8). mermaid is ~1 MB, so it is imported only
 * when a diagram scrolls near the viewport. Colours come from the reader theme's
 * custom properties at draw time, and the diagram redraws when the theme changes,
 * so it works in light, sepia and dark without any colour written in code.
 * The figure's text alternative is the author's alt text; the drawn SVG is hidden
 * from assistive tech. Tap to see it full screen (pinch to zoom on phones).
 */
type MermaidApi = typeof import("mermaid").default;
let mermaidPromise: Promise<MermaidApi> | null = null;
const loadMermaid = () => (mermaidPromise ??= import("mermaid").then(m => m.default));

const themeVars = (el: Element) => {
  const cs = getComputedStyle(el);
  const v = (name: string) => cs.getPropertyValue(name).trim();
  return {
    background: v("--reader-bg"),
    primaryColor: v("--reader-surface"),
    primaryBorderColor: v("--reader-ink-soft"),
    primaryTextColor: v("--reader-ink"),
    secondaryColor: v("--reader-surface"),
    tertiaryColor: v("--reader-bg"),
    lineColor: v("--reader-ink-soft"),
    arrowheadColor: v("--reader-ink-soft"),
    titleColor: v("--reader-ink"),
    clusterBorder: v("--reader-rule"),
    errorBkgColor: v("--reader-surface"),
    errorTextColor: v("--reader-ink"),
    textColor: v("--reader-ink"),
    mainBkg: v("--reader-surface"),
    nodeBorder: v("--reader-ink-soft"),
    clusterBkg: v("--reader-bg"),
    edgeLabelBackground: v("--reader-bg"),
    fontFamily: v("--reader-ui-font") || "serif",
    fontSize: "15px",
  };
};

let counter = 0;

export const Diagram = ({ code, alt, caption }: { code: string; alt: string; caption: string }) => {
  const figure = useRef<HTMLElement>(null);
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [near, setNear] = useState(false);
  const [themeKey, setThemeKey] = useState("");
  const [enlarged, setEnlarged] = useState(false);
  const captionId = useId();

  // Load when within a screen of the viewport.
  useEffect(() => {
    const el = figure.current;
    if (!el) return undefined;
    if (typeof IntersectionObserver === "undefined") {
      setNear(true);
      return undefined;
    }
    const io = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting)) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: "100% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Redraw when the reader theme changes (the island's data-reader-theme attribute).
  useEffect(() => {
    const island = figure.current?.closest("[data-reader-theme]");
    if (!island) return undefined;
    const read = () => setThemeKey(island.getAttribute("data-reader-theme") ?? "");
    read();
    const mo = new MutationObserver(read);
    mo.observe(island, { attributes: true, attributeFilter: ["data-reader-theme"] });
    return () => mo.disconnect();
  }, []);

  useEffect(() => {
    if (!near || !figure.current) return undefined;
    let cancelled = false;
    const el = figure.current;
    loadMermaid()
      .then(async mermaid => {
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: "base",
          themeVariables: themeVars(el),
          // SVG text, not HTML in <foreignObject>: it survives the SVG sanitiser,
          // prints, and scales in the full-screen view. (v11 reads the top-level key.)
          htmlLabels: false,
          flowchart: { htmlLabels: false, useMaxWidth: true },
        });
        const { svg: out } = await mermaid.render(`book-diagram-${++counter}`, code);
        if (!cancelled) {
          // mermaid's strict mode already sanitises; this is a second, independent pass.
          setSvg(
            DOMPurify.sanitize(out, {
              USE_PROFILES: { svg: true, svgFilters: true },
            }) as unknown as string,
          );
          setFailed(false);
        }
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [near, code, themeKey]);

  return (
    <figure
      ref={figure}
      className="book-diagram"
      aria-describedby={caption ? captionId : undefined}
    >
      {failed ? (
        <p className="book-diagram__fallback">
          {COPY.chapter.diagramFailed} {alt}
        </p>
      ) : (
        <button
          type="button"
          className="book-diagram__frame"
          onClick={() => svg && setEnlarged(true)}
          aria-label={`${alt} — ${COPY.chapter.diagramEnlarge}`}
          disabled={!svg}
        >
          {svg ? (
            <span
              className="book-diagram__svg"
              aria-hidden="true"
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          ) : (
            <span className="book-diagram__placeholder book-skeleton" aria-hidden="true" />
          )}
          {svg && <Maximize2 className="book-diagram__zoom" aria-hidden="true" size={16} />}
        </button>
      )}
      {caption && (
        <figcaption id={captionId} className="book-diagram__caption">
          {caption}
        </figcaption>
      )}
      {enlarged && svg && (
        <DiagramLightbox svg={svg} alt={alt} onClose={() => setEnlarged(false)} />
      )}
    </figure>
  );
};

const DiagramLightbox = ({
  svg,
  alt,
  onClose,
}: {
  svg: string;
  alt: string;
  onClose: () => void;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, true, onClose);
  return (
    <div
      className="book-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      ref={ref}
      tabIndex={-1}
    >
      <button
        type="button"
        className="book-lightbox__close book-button"
        onClick={onClose}
        data-autofocus
      >
        {COPY.chapter.diagramClose}
      </button>
      <div
        className="book-lightbox__svg"
        role="img"
        aria-label={alt}
        dangerouslySetInnerHTML={{ __html: svg }}
      />
    </div>
  );
};

import { useEffect, useMemo, useRef } from "react";

import { FocusHeadings } from "./components/parts";
import { pickCopy } from "./copy";
import { loadFont } from "./look/fonts";
import { resolveLook } from "./look/style";
import { useDeviceDark } from "./look/useDeviceDark";
import { Chat } from "./screens/Chat";
import { Cover } from "./screens/Cover";
import "./page.css";
import { surfaceProps } from "./theme";

import type { PublicBotPage } from "./types";

/**
 * The bot page as a visitor would see it, drawn from the same screens, for the dashboard's live
 * preview in a phone frame. It sends nothing: the chat shows a sample exchange.
 */
export function BotPagePreview({
  page,
  screen,
  sampleReply,
  statusLine,
  empty = false,
}: {
  page: PublicBotPage;
  screen: "cover" | "chat";
  sampleReply: string;
  /** The header's status line, for example "Usually replies in seconds". */
  statusLine?: string;
  /** CP1: the chat before anyone types (welcome, its media, suggested questions). */
  empty?: boolean;
}) {
  const deviceDark = useDeviceDark();
  const font = resolveLook(page.branding).font;
  useEffect(() => loadFont(font), [font]);
  const copy = useMemo(() => pickCopy(page.language, "en"), [page.language]);
  // Hidden from assistive technology and out of the tab order: a picture of the page, not a page.
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    frame.current?.setAttribute("inert", "");
  }, []);
  const noop = () => undefined;
  return (
    <FocusHeadings.Provider value={false}>
      <div
        ref={frame}
        aria-hidden="true"
        {...surfaceProps(page.branding, deviceDark)}
        className="brand-surface bp-root"
        style={{
          ...surfaceProps(page.branding, deviceDark).style,
          pointerEvents: "none",
          overflow: "hidden",
        }}
      >
        {screen === "cover" ? (
          <Cover page={page} copy={copy} onStart={noop} />
        ) : (
          <Chat
            page={page}
            copy={copy}
            messages={
              empty
                ? []
                : page.suggestedQuestions[0]
                  ? [
                      { id: "q", role: "user", text: page.suggestedQuestions[0], citations: [] },
                      { id: "a", role: "assistant", text: sampleReply, citations: [] },
                    ]
                  : [{ id: "a", role: "assistant", text: sampleReply, citations: [] }]
            }
            pending={null}
            onSend={noop}
            onNewChat={noop}
            statusLine={statusLine}
          />
        )}
      </div>
    </FocusHeadings.Provider>
  );
}

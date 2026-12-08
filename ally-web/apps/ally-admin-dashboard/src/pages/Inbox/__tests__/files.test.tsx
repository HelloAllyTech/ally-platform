import React from "react";

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";

import type { InboxAttachment } from "@api";

// eslint-disable-next-line import/first
import { MessageFiles } from "../WaParts";

/** MM1: a file the assistant sent says which one, and a video plays in the thread. */
const file = (over: Partial<InboxAttachment>): InboxAttachment => ({
  kind: "image",
  mimeType: "image/jpeg",
  filename: null,
  caption: null,
  voice: false,
  transcript: null,
  transcriptError: null,
  durationSec: null,
  url: "https://s3.example/f",
  ...over,
});

describe("MessageFiles (MM1)", () => {
  it('shows "Sent: {title}" above a file the assistant sent from the library', () => {
    render(
      <MessageFiles
        attachments={[
          file({ kind: "image", title: "Clinic map", caption: "The entrance is on the lane" }),
        ]}
      />,
    );
    const line = screen.getByTestId("inbox-file-sent");
    expect(line).toHaveTextContent("Sent: Clinic map");
    // Above the file.
    expect(line.compareDocumentPosition(screen.getByRole("img"))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it("shows no line for a file without a title (the person's own, or an older one)", () => {
    render(<MessageFiles attachments={[file({ kind: "image" })]} />);
    expect(screen.queryByTestId("inbox-file-sent")).not.toBeInTheDocument();
  });

  it("plays a video the assistant sent, never by itself", () => {
    const { container } = render(
      <MessageFiles
        attachments={[
          file({
            kind: "video",
            mimeType: "video/mp4",
            title: "Your first visit",
            url: "https://s3.example/v.mp4",
          }),
        ]}
      />,
    );
    expect(screen.getByText("Sent: Your first visit")).toBeInTheDocument();
    const video = container.querySelector("video")!;
    expect(video).toHaveAttribute("src", "https://s3.example/v.mp4");
    expect(video).toHaveAttribute("preload", "none");
    expect(video).toHaveAttribute("controls");
    expect(video).not.toHaveAttribute("autoplay");
  });

  it("keeps a source file's document link, now with its title above", () => {
    render(
      <MessageFiles
        attachments={[
          file({
            kind: "document",
            mimeType: "application/pdf",
            filename: "Fees and timings.pdf",
            title: "Fees and timings",
            url: "https://s3.example/fees.pdf",
          }),
        ]}
      />,
    );
    expect(screen.getByText("Sent: Fees and timings")).toBeInTheDocument();
    expect(screen.getByText("Open Fees and timings.pdf")).toHaveAttribute(
      "href",
      "https://s3.example/fees.pdf",
    );
  });
});

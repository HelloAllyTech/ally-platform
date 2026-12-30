import React from "react";

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";

import type { MediaItemView, MediaLibraryView } from "@types";

/**
 * MM1: "What it knows → What it can send" (approved mock and TEXTS-MM1): the list and its states,
 * the "may not have fitted" note, adding with the server's refusals, the edit drawer's required
 * lines and Try it, removal with Undo, and the viewer's read-only list.
 */
const h = vi.hoisted(() => ({
  library: { current: null as unknown },
  documents: [] as unknown[],
  calls: {} as Record<string, unknown[]>,
  results: {} as Record<string, (arg: unknown) => Promise<unknown>>,
}));
const mutation = vi.hoisted(
  () =>
    (name: string) =>
    (): [(arg: unknown) => { unwrap: () => Promise<unknown> }, { isLoading: boolean }] => {
      const trigger = (arg: unknown) => {
        (h.calls[name] ??= []).push(arg);
        const run = h.results[name] ?? (() => Promise.resolve({}));
        return { unwrap: () => run(arg) };
      };
      return [trigger, { isLoading: false }];
    },
);
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetMediaLibraryQuery: () => ({ data: h.library.current, isLoading: false, isError: false }),
  useGetMediaDocumentsQuery: () => ({ data: h.documents }),
  useUploadMediaMutation: mutation("upload"),
  useAddMediaFromDocumentMutation: mutation("fromDocument"),
  useUpdateMediaMutation: mutation("update"),
  useRemoveMediaMutation: mutation("remove"),
  useRestoreMediaMutation: mutation("restore"),
  useTryMediaMutation: mutation("try"),
}));

import { ToastProvider } from "@ally-ui-mono/design-system";

import { MEDIA } from "../copy/media";
import { MediaLibrary } from "../media/MediaLibrary";

const item = (extra: Partial<MediaItemView> = {}): MediaItemView => ({
  id: "m1",
  chatbotId: "bot",
  kind: "image",
  title: "Map to the clinic",
  sendWhen: "someone asks where we are or how to reach us",
  caption: "The entrance is on the lane behind Lakeview Pharmacy.",
  altText: "Map of Lake Road",
  languages: [],
  active: true,
  file: {
    name: "map.png",
    mimeType: "image/jpeg",
    sizeBytes: 412 * 1024,
    durationSec: null,
    width: 1200,
    height: 900,
  },
  sourceDocumentId: null,
  mismatchCount: 0,
  mismatchExamples: [],
  status: "live",
  thumbUrl: null,
  createdAt: "2026-12-07T10:00:00Z",
  updatedAt: "2026-12-07T10:00:00Z",
  ...extra,
});

const library = (items: MediaItemView[], usedBytes = 13.6 * 1024 * 1024): MediaLibraryView => ({
  items,
  usedBytes,
  capBytes: 200 * 1024 * 1024,
});

beforeEach(() => {
  h.library.current = library([]);
  h.documents = [];
  h.calls = {};
  h.results = {};
});

describe("What it can send (MM1)", () => {
  it("shows an empty library with the approved examples", () => {
    render(
      <ToastProvider>
        <MediaLibrary botId="bot" canEdit />
      </ToastProvider>,
    );
    expect(screen.getByText(MEDIA.empty.title)).toBeInTheDocument();
    for (const example of MEDIA.empty.examples)
      expect(screen.getByText(example)).toBeInTheDocument();
    expect(screen.getByTestId("media-add")).toHaveTextContent("Add a file");
  });

  it("lists each file with its line, kind, size, languages and status", () => {
    h.library.current = library([
      item(),
      item({
        id: "m2",
        kind: "audio",
        title: "Welcome (Hindi)",
        languages: ["hi"],
        status: "changed",
        file: { ...item().file, sizeBytes: 1.1 * 1024 * 1024, durationSec: 48 },
      }),
      item({
        id: "m3",
        kind: "video",
        title: "First visit",
        status: "new",
        languages: ["en", "hi"],
        file: { ...item().file, sizeBytes: 11.8 * 1024 * 1024, durationSec: 125 },
      }),
      item({ id: "m4", kind: "document", title: "Fees and timings", active: false }),
    ]);
    render(
      <ToastProvider>
        <MediaLibrary botId="bot" canEdit />
      </ToastProvider>,
    );
    expect(screen.getByText("13.6 MB of 200 MB used")).toBeInTheDocument();
    const map = screen.getByTestId("media-item-m1");
    expect(within(map).getByText("Live")).toBeInTheDocument();
    expect(within(map).getByText("Photo · 412 KB · All languages")).toBeInTheDocument();
    expect(
      within(screen.getByTestId("media-item-m2")).getByText("Changes not published"),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId("media-item-m2")).getByText("Recording · 1.1 MB · 0:48 · Hindi"),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId("media-item-m3")).getByText("Not published yet"),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId("media-item-m3")).getByText(
        "Video · 11.8 MB · 2:05 · English, Hindi",
      ),
    ).toBeInTheDocument();
    expect(screen.getByTestId("media-item-m4").querySelector(".mm-chip")).toHaveTextContent("Off");
    expect(screen.getByText(MEDIA.library.footnote)).toBeInTheDocument();
  });

  it("switches a file off from the list", () => {
    h.library.current = library([item()]);
    render(
      <ToastProvider>
        <MediaLibrary botId="bot" canEdit />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole("switch", { name: "On: Map to the clinic" }));
    expect(h.calls.update).toEqual([{ id: "bot", mediaId: "m1", patch: { active: false } }]);
  });

  it("shows the may-not-have-fitted note, with its examples on demand", () => {
    h.library.current = library([
      item({
        mismatchCount: 3,
        mismatchExamples: ["Is parking free there?", "Home visits?", "Reports?"],
      }),
    ]);
    render(
      <ToastProvider>
        <MediaLibrary botId="bot" canEdit />
      </ToastProvider>,
    );
    const note = screen.getByTestId("media-mismatch-m1");
    expect(note).toHaveTextContent("Sent 3 times when it may not have fitted.");
    fireEvent.click(within(note).getByRole("button", { name: "See examples" }));
    expect(note).toHaveTextContent("Asked: “Is parking free there?”");
    expect(note).toHaveTextContent(MEDIA.mismatch.advice);
    expect(within(note).getByRole("button", { name: "Hide examples" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("is read-only for a viewer", () => {
    h.library.current = library([item()]);
    render(
      <ToastProvider>
        <MediaLibrary botId="bot" canEdit={false} />
      </ToastProvider>,
    );
    expect(screen.getByTestId("media-viewer-note")).toHaveTextContent(MEDIA.library.viewerNote);
    expect(screen.queryByTestId("media-add")).toBeNull();
    expect(screen.queryByRole("button", { name: /Edit/ })).toBeNull();
    expect(screen.getByRole("switch", { name: "On: Map to the clinic" })).toBeDisabled();
  });

  describe("adding a file", () => {
    const upload = async (file: File) => {
      render(
        <ToastProvider>
          <MediaLibrary botId="bot" canEdit />
        </ToastProvider>,
      );
      fireEvent.click(screen.getByTestId("media-add"));
      const dialog = screen.getByTestId("media-add-dialog");
      for (const [kind, limit] of MEDIA.add.limits) {
        expect(within(dialog).getByText(kind)).toBeInTheDocument();
        expect(within(dialog).getByText(limit)).toBeInTheDocument();
      }
      await act(async () => {
        fireEvent.change(screen.getByTestId("media-file-input"), { target: { files: [file] } });
      });
    };

    it("shows the server's refusal and offers another file", async () => {
      h.results.upload = () =>
        Promise.reject({
          data: {
            code: "disguised",
            heading: "This file isn't what its name says.",
            message:
              "“clinic-photo.jpg” isn't a photo, video, recording or PDF, so we didn't keep it.",
          },
        });
      await upload(new File(["MZ"], "clinic-photo.jpg", { type: "image/jpeg" }));
      const refused = await screen.findByTestId("media-refused");
      expect(refused).toHaveTextContent("This file isn't what its name says.");
      expect(refused).toHaveTextContent("so we didn't keep it.");
      expect(screen.getByRole("button", { name: "Choose another file" })).toBeInTheDocument();
    });

    it("shows the server's line even when no heading came with it (RX1 F3)", async () => {
      h.results.upload = () =>
        Promise.reject({ data: { message: "This one is 3 minutes 20 seconds." } });
      await upload(new File(["x"], "talk.mp4", { type: "video/mp4" }));
      const refused = await screen.findByTestId("media-refused");
      expect(refused).toHaveTextContent("This one is 3 minutes 20 seconds.");
    });

    it("opens the new file's details, asking for the required lines", async () => {
      h.results.upload = () => {
        h.library.current = library([
          item({ id: "new", sendWhen: "", altText: null, status: "new" }),
        ]);
        return Promise.resolve({ id: "new" });
      };
      await upload(new File(["png"], "map.png", { type: "image/png" }));
      const drawer = await screen.findByTestId("media-edit");
      expect(within(drawer).getByRole("heading", { name: "Add details" })).toBeInTheDocument();
      expect(within(drawer).getByText(MEDIA.edit.requiredSendWhen)).toBeInTheDocument();
      expect(within(drawer).getByText(MEDIA.edit.requiredAlt)).toBeInTheDocument();
    });
  });

  it("chooses a PDF from the assistant's documents, never a non-PDF or one already added", async () => {
    h.documents = [
      {
        id: "d1",
        title: "Fees and timings",
        fileName: "fees.pdf",
        sizeBytes: 240 * 1024,
        isPdf: true,
        alreadyAdded: true,
      },
      {
        id: "d2",
        title: "Consent form",
        fileName: "consent.pdf",
        sizeBytes: 180 * 1024,
        isPdf: true,
        alreadyAdded: false,
      },
      {
        id: "d3",
        title: "Price list",
        fileName: "prices.docx",
        sizeBytes: 50 * 1024,
        isPdf: false,
        alreadyAdded: false,
      },
    ];
    h.results.fromDocument = () => Promise.resolve({ id: "x" });
    render(
      <ToastProvider>
        <MediaLibrary botId="bot" canEdit />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByTestId("media-pick"));
    const dialog = screen.getByTestId("media-pick-dialog");
    expect(within(dialog).getByText("PDF · 240 KB · Already added")).toBeInTheDocument();
    expect(within(dialog).getByText("50 KB · Only PDFs can be sent")).toBeInTheDocument();
    const radios = within(dialog).getAllByRole("radio");
    expect(radios.map(r => (r as HTMLInputElement).disabled)).toEqual([true, false, true]);
    fireEvent.click(radios[1]);
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Add to what it can send" }));
    });
    expect(h.calls.fromDocument).toEqual([{ id: "bot", documentId: "d2" }]);
  });

  describe("the edit drawer", () => {
    const open = (extra: Partial<MediaItemView> = {}) => {
      h.library.current = library([item(extra)]);
      render(
        <ToastProvider>
          <MediaLibrary botId="bot" canEdit />
        </ToastProvider>,
      );
      fireEvent.click(screen.getByRole("button", { name: /Edit/ }));
      return screen.getByTestId("media-edit");
    };

    it("saves a changed line when the owner leaves the field", async () => {
      const drawer = open();
      const line = within(drawer).getByLabelText(/Send this when…/);
      fireEvent.change(line, { target: { value: "someone asks for directions" } });
      await act(async () => {
        fireEvent.blur(line);
      });
      expect(h.calls.update).toEqual([
        { id: "bot", mediaId: "m1", patch: { sendWhen: "someone asks for directions" } },
      ]);
      expect(within(drawer).getByText("Saved")).toBeInTheDocument();
    });

    it("never saves an empty line, and says why", async () => {
      const drawer = open();
      const line = within(drawer).getByLabelText(/Send this when…/);
      fireEvent.change(line, { target: { value: "  " } });
      fireEvent.blur(line);
      expect(h.calls.update).toBeUndefined();
      expect(within(drawer).getByRole("alert")).toHaveTextContent(MEDIA.edit.requiredSendWhen);
    });

    it("explains a recording's caption on WhatsApp", () => {
      const drawer = open({ kind: "audio", altText: null });
      expect(within(drawer).getByText(MEDIA.edit.fields.captionAudio[1])).toBeInTheDocument();
      expect(within(drawer).queryByLabelText(/Describe the photo/)).toBeNull();
    });

    it("chooses languages, All languages clearing them", () => {
      const drawer = open({ languages: ["hi"] });
      fireEvent.click(within(drawer).getByRole("button", { name: "English" }));
      fireEvent.click(within(drawer).getByRole("button", { name: "All languages" }));
      expect(h.calls.update).toEqual([
        { id: "bot", mediaId: "m1", patch: { languages: ["hi", "en"] } },
        { id: "bot", mediaId: "m1", patch: { languages: [] } },
      ]);
    });

    it.each([
      [
        {
          attached: true,
          title: "Map to the clinic",
          other: null,
          reply: "We're at 14 Lake Road.",
        },
        "✓ Attached: Map to the clinic",
        null,
      ],
      [
        {
          attached: false,
          title: "Map to the clinic",
          other: null,
          reply: "We're at 14 Lake Road.",
        },
        "Not attached",
        MEDIA.edit.try.noHint,
      ],
      [
        { attached: false, title: "Map to the clinic", other: "Fees and timings", reply: "…" },
        "Not attached",
        "It attached “Fees and timings” instead.",
      ],
    ])("Try it says what happened", async (result, head, hint) => {
      h.results.try = () => Promise.resolve(result);
      const drawer = open();
      await act(async () => {
        fireEvent.click(within(drawer).getByRole("button", { name: "Try it" }));
      });
      expect(h.calls.try).toEqual([{ id: "bot", mediaId: "m1", question: "Where is the clinic?" }]);
      const shown = await screen.findByTestId("media-try-result");
      expect(shown).toHaveTextContent(head);
      if (hint) expect(shown).toHaveTextContent(hint);
    });

    it("removes with Undo while the removal waits for Publish changes", async () => {
      const drawer = open();
      await act(async () => {
        fireEvent.click(within(drawer).getByRole("button", { name: MEDIA.edit.remove }));
      });
      expect(h.calls.remove).toEqual([{ id: "bot", mediaId: "m1" }]);
      await waitFor(() => expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument());
      fireEvent.click(screen.getByRole("button", { name: "Undo" }));
      expect(h.calls.restore).toEqual([{ id: "bot", mediaId: "m1" }]);
    });
  });
});

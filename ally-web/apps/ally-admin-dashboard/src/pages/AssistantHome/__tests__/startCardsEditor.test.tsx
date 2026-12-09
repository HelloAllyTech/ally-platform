import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React, { useState } from "react";

import { StartCardsEditor, previewStartCards } from "../look/StartCardsEditor";

import type { StartCard, StartCardsChoice } from "../../../types/botPage";
import type { MediaItemView } from "../../../types/mediaLibrary";

/** Share → Chat page → Look → Start cards: automatic, or the owner's own cards in their order. */

const options: StartCard[] = [
  { kind: "callback", list: "Callback requests", key: "callback_requests" },
  { kind: "book", list: "Appointments", key: "appointments" },
  { kind: "media", media: "image", title: null },
];

const file = (id: string, title: string, over: Partial<MediaItemView> = {}): MediaItemView =>
  ({
    id,
    kind: "image",
    title,
    active: true,
    status: "live",
    thumbUrl: `https://s3/${id}.jpg`,
    file: { durationSec: null, width: 800, height: 600 },
    ...over,
  }) as MediaItemView;

const files = [
  file("p1", "Waiting room"),
  file("p2", "Eye test room"),
  file("p3", "Frames wall"),
  file("p4", "Not published", { status: "new" }),
];

const Harness: React.FC<{
  start?: StartCardsChoice | null;
  onSave?(v: StartCardsChoice | null): void;
}> = ({ start = null, onSave }) => {
  const [value, setValue] = useState<StartCardsChoice | null>(start);
  return (
    <StartCardsEditor
      value={value}
      options={options}
      files={files}
      disabled={false}
      onChange={next => {
        setValue(next);
        onSave?.(next);
      }}
    />
  );
};

describe("StartCardsEditor", () => {
  it("shows what Automatic shows, and starts my own from its list cards", async () => {
    const onSave = vi.fn();
    render(<Harness onSave={onSave} />);
    expect(screen.getByTestId("start-cards-editor")).toHaveTextContent(
      "Shows now: Call back: Callback requests · Book: Appointments · Photos",
    );
    await userEvent.click(screen.getByRole("radio", { name: "Choose my own" }));
    expect(onSave).toHaveBeenLastCalledWith({
      cards: [
        { type: "list", key: "callback_requests" },
        { type: "list", key: "appointments" },
      ],
      person: true,
    });
  });

  it("puts three photos at the top, in order, with only published files offered", async () => {
    const onSave = vi.fn();
    render(<Harness start={{ cards: [], person: true }} onSave={onSave} />);
    expect(screen.queryByText("+ Not published")).not.toBeInTheDocument();
    for (const title of ["Waiting room", "Eye test room", "Frames wall"]) {
      await userEvent.click(screen.getByRole("button", { name: `+ ${title}` }));
    }
    expect(onSave).toHaveBeenLastCalledWith({
      cards: [
        { type: "file", mediaId: "p1" },
        { type: "file", mediaId: "p2" },
        { type: "file", mediaId: "p3" },
      ],
      person: true,
    });
    await userEvent.click(screen.getByRole("button", { name: "Move up: File: Frames wall" }));
    expect(onSave.mock.lastCall?.[0].cards.map((c: { mediaId: string }) => c.mediaId)).toEqual([
      "p1",
      "p3",
      "p2",
    ]);
  });

  it("adds my own card, needs a title and a message, and turns Talk to a person off", async () => {
    const onSave = vi.fn();
    render(<Harness start={{ cards: [], person: true }} onSave={onSave} />);
    await userEvent.click(screen.getByRole("button", { name: "+ Your own card" }));
    const form = screen.getByTestId("own-card-form");
    await userEvent.click(within(form).getByRole("button", { name: "Add card" }));
    expect(within(form).getByRole("alert")).toHaveTextContent("Add a title and a message.");
    await userEvent.type(within(form).getByLabelText("Title"), "Our offers");
    await userEvent.type(within(form).getByLabelText("Message it sends"), "Any offers?");
    await userEvent.click(within(screen.getByTestId("own-card-icon")).getByRole("button"));
    await userEvent.click(screen.getByRole("option", { name: "Offer" }));
    await userEvent.click(within(form).getByRole("button", { name: "Add card" }));
    expect(onSave).toHaveBeenLastCalledWith({
      cards: [{ type: "own", title: "Our offers", sub: "", send: "Any offers?", icon: "tag" }],
      person: true,
    });
    await userEvent.click(screen.getByRole("switch", { name: /Talk to a person/ }));
    expect(onSave.mock.lastCall?.[0].person).toBe(false);
  });

  it("marks a chosen list that's no longer available, and Automatic goes back to null", async () => {
    const onSave = vi.fn();
    render(
      <Harness start={{ cards: [{ type: "list", key: "gone" }], person: true }} onSave={onSave} />,
    );
    expect(screen.getByTestId("start-cards-chosen")).toHaveTextContent(
      "No longer available, so it's hidden from the page",
    );
    await userEvent.click(screen.getByRole("radio", { name: "Automatic" }));
    expect(onSave).toHaveBeenLastCalledWith(null);
  });

  it("previews the page's cards: photos as pictures, gone ones left out", () => {
    expect(previewStartCards(null, options, files)).toEqual(options);
    expect(
      previewStartCards(
        {
          person: true,
          cards: [
            { type: "file", mediaId: "p1" },
            { type: "file", mediaId: "p4" },
            { type: "list", key: "appointments" },
            { type: "own", title: "Hi", sub: "", send: "Hello", icon: "chat" },
          ],
        },
        options,
        files,
      ),
    ).toEqual([
      { kind: "file", media: "image", title: "Waiting room", image: "https://s3/p1.jpg" },
      options[1],
      { kind: "own", title: "Hi", sub: "", send: "Hello", icon: "chat" },
    ]);
  });
});

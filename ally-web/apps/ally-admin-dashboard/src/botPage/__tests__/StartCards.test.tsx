import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { StartCards, oneOf, wordCard } from "../components/StartCards";
import { en } from "../copy/en";
import { hi } from "../copy/hi";

import type { StartCard } from "../types";

/** What a new chat offers to do, as cards built from the assistant's lists and files. */

const cards: StartCard[] = [
  { kind: "book", list: "Appointments" },
  { kind: "callback", list: "Callback requests" },
  { kind: "browse", list: "Services" },
  { kind: "media", media: "image", title: null },
  { kind: "media", media: "document", title: "Price list" },
];

describe("StartCards", () => {
  it("shows a card for each thing it can do, and Talk to a person where the page offers one", () => {
    render(
      <StartCards
        cards={cards}
        copy={en}
        business="Drishti Eye Care"
        busy={false}
        onSend={vi.fn()}
        onAskPerson={vi.fn()}
      />,
    );
    const group = screen.getByTestId("start-cards");
    expect(within(group).getByRole("heading")).toHaveTextContent("I can help you with");
    const titles = within(group)
      .getAllByRole("button")
      .map(b => b.querySelector(".bp-start__title")?.textContent);
    expect(titles).toEqual([
      "Book an appointment",
      "Ask us to call you",
      "Services",
      "See photos",
      "Price list",
      "Talk to a person",
    ]);
    expect(group).toHaveTextContent("Someone from Drishti Eye Care will reply");
  });

  it("sends the card's message on a tap; Talk to a person asks the team instead", async () => {
    const onSend = vi.fn();
    const onAskPerson = vi.fn();
    render(
      <StartCards
        cards={cards}
        copy={en}
        business="Drishti"
        busy={false}
        onSend={onSend}
        onAskPerson={onAskPerson}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: /Book an appointment/ }));
    expect(onSend).toHaveBeenLastCalledWith("I'd like to book an appointment.");
    await userEvent.click(screen.getByRole("button", { name: /Price list/ }));
    expect(onSend).toHaveBeenLastCalledWith('Can you send me "Price list"?');
    await userEvent.click(screen.getByRole("button", { name: /Talk to a person/ }));
    expect(onAskPerson).toHaveBeenCalledTimes(1);
    expect(onSend).toHaveBeenCalledTimes(2);
  });

  it("shows nothing with no cards and no person to ask (Try it)", () => {
    const { container } = render(
      <StartCards cards={[]} copy={en} business="X" busy={false} onSend={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("can't be tapped while a reply is on its way", () => {
    render(<StartCards cards={cards} copy={en} business="X" busy onSend={vi.fn()} />);
    for (const button of screen.getAllByRole("button")) expect(button).toBeDisabled();
  });

  it("words one of a list in English, and keeps the owner's name in Hindi", () => {
    expect(oneOf("Appointments", "en")).toBe("an appointment");
    expect(oneOf("Bookings", "en")).toBe("a booking");
    expect(oneOf("Classes", "en")).toBe("a class");
    expect(oneOf("Site visits", "en")).toBe("a site visit");
    expect(oneOf("Appointments", "hi")).toBe("Appointments");
    expect(wordCard({ kind: "book", list: "Appointments" }, hi).send).toBe(
      "मुझे Appointments बुक करना है।",
    );
  });
});

describe("a new chat with start cards", () => {
  it("leads with the cards, then only two questions, quieter", async () => {
    const { BotPageApp } = await import("../BotPageApp");
    const page = {
      slug: "drishti",
      access: "public",
      branding: {
        logoUrl: null,
        accentColour: "#1F3A8A",
        title: "Drishti",
        assistantName: "Drishti",
      },
      suggestedQuestions: ["What do you do?", "Where are you?", "Hours?", "Fees?"],
      startCards: [{ kind: "book", list: "Appointments" }],
      prechat: [],
      maxMessageChars: 200,
      language: "en",
      turnstileSiteKey: null,
    };
    const api = {
      page: vi.fn().mockResolvedValue(page),
      session: vi.fn().mockResolvedValue({ state: "ready", intakeDone: true, signedInAs: null }),
      conversation: vi.fn().mockResolvedValue({ conversationId: null, messages: [] }),
      listen: vi.fn().mockResolvedValue(undefined),
    };
    render(<BotPageApp slug="drishti" api={api as never} />);
    await userEvent.click(await screen.findByRole("button", { name: "Start" }));
    expect(await screen.findByTestId("start-cards")).toHaveTextContent("Book an appointment");
    expect(screen.getByText("Or ask")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "What do you do?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Where are you?" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Hours?" })).not.toBeInTheDocument();
  });
});

describe("the urgent help line on a new chat", () => {
  async function chatWith(crisis: { numbers: string | null; compact: boolean }) {
    const { BotPageApp } = await import("../BotPageApp");
    const page = {
      slug: "drishti",
      access: "public",
      branding: {
        logoUrl: null,
        accentColour: "#1F3A8A",
        title: "Drishti",
        assistantName: "Drishti",
      },
      suggestedQuestions: [],
      prechat: [],
      maxMessageChars: 200,
      language: "en",
      turnstileSiteKey: null,
      crisis,
    };
    const api = {
      page: vi.fn().mockResolvedValue(page),
      session: vi.fn().mockResolvedValue({ state: "ready", intakeDone: true, signedInAs: null }),
      conversation: vi.fn().mockResolvedValue({ conversationId: null, messages: [] }),
      listen: vi.fn().mockResolvedValue(undefined),
    };
    render(<BotPageApp slug="drishti" api={api as never} />);
    await userEvent.click(await screen.findByRole("button", { name: "Start" }));
    await screen.findByRole("textbox");
  }

  it("sits small under the message box when the assistant isn't a helpline, numbers and all", async () => {
    await chatWith({ numbers: null, compact: true });
    const crisis = screen.getByTestId("bp-crisis-info");
    expect(crisis).toHaveClass("bp-crisis--quiet");
    expect(screen.getByTestId("bp-crisis-line")).toHaveTextContent("112 · 14416");
    const form = screen.getByRole("textbox").closest("form")!;
    expect(form.compareDocumentPosition(crisis) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("stays in full above the conversation for a helpline", async () => {
    await chatWith({ numbers: "Call 1800-000", compact: false });
    const crisis = screen.getByTestId("bp-crisis-info");
    expect(crisis).not.toHaveClass("bp-crisis--quiet");
    expect(screen.getByTestId("bp-crisis-numbers")).toBeInTheDocument();
    const form = screen.getByRole("textbox").closest("form")!;
    expect(form.compareDocumentPosition(crisis) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
  });
});

describe("the owner's own start cards", () => {
  const chosen: StartCard[] = [
    { kind: "file", media: "image", title: "Waiting room", image: "https://s3/room.jpg" },
    { kind: "file", media: "document", title: "Price list", image: null },
    {
      kind: "own",
      title: "Our offers",
      sub: "This month",
      send: "What offers do you have?",
      icon: "tag",
    },
  ];

  it("shows a chosen photo as a picture, a file by its title, and the owner's own words", async () => {
    const onSend = vi.fn();
    render(<StartCards cards={chosen} copy={en} business="Drishti" busy={false} onSend={onSend} />);
    const group = screen.getByTestId("start-cards");
    const photo = group.querySelector(".bp-start__card--photo img");
    expect(photo).toHaveAttribute("src", "https://s3/room.jpg");
    const buttons = within(group).getAllByRole("button");
    expect(buttons.map(b => b.querySelector(".bp-start__title")?.textContent)).toEqual([
      "Waiting room",
      "Price list",
      "Our offers",
    ]);
    expect(buttons[2]).toHaveTextContent("This month");
    await userEvent.click(buttons[0]);
    expect(onSend).toHaveBeenLastCalledWith('Can you send me "Waiting room"?');
    await userEvent.click(buttons[2]);
    expect(onSend).toHaveBeenLastCalledWith("What offers do you have?");
  });
});

/** RX1 K30: Sahara's two browse cards both said "See what we offer". */
describe("a browse card's line", () => {
  it("says what that list is for, so two cards never read the same", () => {
    const places = wordCard({ kind: "browse", list: "Our centres", key: "service_locations" }, en);
    const groups = wordCard({ kind: "browse", list: "Groups", key: "support_groups" }, en);
    expect(places.sub).toBe("Find a place near you");
    expect(groups.sub).not.toBe(places.sub);
    expect(wordCard({ kind: "browse", list: "Services", key: "services" }, en).sub).toBe(
      "See what we offer",
    );
    // A list Ally doesn't know, or an older server with no key: the general line.
    expect(wordCard({ kind: "browse", list: "Menu", key: "menu" }, en).sub).toBe(
      "See what we offer",
    );
    expect(wordCard({ kind: "browse", list: "Menu" }, hi).sub).toBe("देखें हम क्या देते हैं");
    expect(wordCard({ kind: "browse", list: "केंद्र", key: "service_locations" }, hi).sub).not.toBe(
      "देखें हम क्या देते हैं",
    );
  });
});

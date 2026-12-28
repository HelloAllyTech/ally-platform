import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockContacts, mockMatches, mockContact, mockManagers, mockAddLog } = vi.hoisted(() => ({
  mockContacts: vi.fn(),
  mockAddLog: vi.fn(),
  mockMatches: vi.fn(),
  mockContact: vi.fn(),
  mockManagers: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

vi.mock("@api", async importOriginal => {
  const actual = await importOriginal<typeof import("@api")>();
  return {
    ...actual,
    useGetCrmContactsQuery: (...a: any[]) => mockContacts(...a),
    useGetCrmContactMatchesQuery: (...a: any[]) => mockMatches(...a),
    useGetCrmContactQuery: (...a: any[]) => mockContact(...a),
    useGetCrmManagersQuery: (...a: any[]) => mockManagers(...a),
    useCreateCrmContactMutation: () => [vi.fn(), { isLoading: false }],
    useUpdateCrmContactMutation: () => [vi.fn(), { isLoading: false }],
    useDeleteCrmContactMutation: () => [vi.fn(), { isLoading: false }],
    useAddCrmLogMutation: () => [mockAddLog, { isLoading: false }],
    useDeleteCrmLogMutation: () => [vi.fn()],
  };
});

// Same import order the app uses, so the api -> utils -> store cycle resolves.
import "@constants";

import { Contacts } from "../Contacts";
import { formatDay } from "../formatDay";
import { diffFormValues } from "../ContactPanel";

/** Open a Carbon dropdown by its id (the trigger is a button, never a native select). */
const openDropdown = (id: string) => {
  const el = document.getElementById(id) as HTMLElement;
  fireEvent.click(el.tagName === "BUTTON" ? el : (el.querySelector("button") as HTMLElement));
};
const pickOption = (id: string, name: string) => {
  openDropdown(id);
  fireEvent.click(screen.getByRole("option", { name }));
};

const ada = {
  id: "c-1",
  fullName: "Ada Lovelace",
  organization: "Analytical Engines",
  jobTitle: "Founder",
  notes: "Met at a conference",
  relationshipManagerId: 7,
  relationshipManagerName: "Zed",
  createdAt: "2026-11-20T10:00:00Z",
  updatedAt: "2026-11-20T10:00:00Z",
  lastLoggedOn: "2026-11-25",
  logCount: 1,
};

describe("Contacts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockContacts.mockReturnValue({ data: { contacts: [ada] }, isLoading: false, isError: false });
    mockMatches.mockReturnValue({ data: { contacts: [] } });
    mockContact.mockReturnValue({ data: undefined, isLoading: false, isError: false });
    mockManagers.mockReturnValue({ data: { managers: [{ userId: 7, name: "Zed" }] } });
  });

  it("lists contacts with organization, job title and manager", () => {
    render(<Contacts />);

    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("Analytical Engines")).toBeInTheDocument();
    expect(screen.getByText("Founder")).toBeInTheDocument();
    // "Zed" is also an option in the Responsibility filter, so look in the table.
    expect(within(screen.getByRole("table")).getByText("Zed")).toBeInTheDocument();
  });

  it("says so when there are no contacts", () => {
    mockContacts.mockReturnValue({ data: { contacts: [] }, isLoading: false, isError: false });
    render(<Contacts />);

    expect(screen.getByText(/No contacts yet/)).toBeInTheDocument();
  });

  it("opens a blank form from Add contact and lists the manager choices", () => {
    render(<Contacts />);
    fireEvent.click(screen.getByTestId("add-contact"));

    expect(screen.getByText("New contact")).toBeInTheDocument();
    expect(screen.getByLabelText("Full name")).toBeInTheDocument();
    openDropdown("crm-manager");
    expect(screen.getByRole("option", { name: "Unassigned" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Zed" })).toBeInTheDocument();
    expect(document.querySelector("select")).toBeNull();
  });

  it("opens an existing contact with its log", () => {
    mockContact.mockReturnValue({
      data: { ...ada, logs: [] },
      isLoading: false,
      isError: false,
    });
    render(<Contacts />);
    fireEvent.click(screen.getByText("Ada Lovelace"));

    expect(screen.getByDisplayValue("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByTestId("crm-log")).toBeInTheDocument();
  });
});

describe("Contacts quick log", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockContacts.mockReturnValue({ data: { contacts: [ada] }, isLoading: false, isError: false });
    mockMatches.mockReturnValue({ data: { contacts: [] } });
    mockContact.mockReturnValue({ data: undefined, isLoading: false, isError: false });
    mockManagers.mockReturnValue({ data: { managers: [{ userId: 7, name: "Zed" }] } });
    mockAddLog.mockResolvedValue({ data: [] });
  });

  it("opens a side panel from Log conversation and saves against the picked contact", async () => {
    render(<Contacts />);
    fireEvent.click(screen.getByTestId("quick-log"));

    const panel = screen.getByTestId("quick-log-panel");
    expect(within(panel).getByText(/time it was logged and your name/)).toBeInTheDocument();

    // A searchable combobox: type to narrow the list, then choose.
    fireEvent.change(document.getElementById("quick-log-contact") as HTMLElement, {
      target: { value: "Ada" },
    });
    fireEvent.mouseDown(screen.getByRole("option", { name: /Ada Lovelace/ }));
    fireEvent.change(within(panel).getByLabelText("What happened"), {
      target: { value: "  Agreed to a pilot  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(mockAddLog).toHaveBeenCalledWith({
        contactId: "c-1",
        data: {
          summary: "Agreed to a pilot",
          occurredOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        },
      }),
    );
  });

  it("keeps Save off until a contact and a note are filled in", () => {
    render(<Contacts />);
    fireEvent.click(screen.getByTestId("quick-log"));

    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });
});

describe("Contacts sorting and filtering", () => {
  const bea = {
    ...ada,
    id: "c-2",
    fullName: "Bea Example",
    relationshipManagerId: null,
    relationshipManagerName: null,
    lastLoggedOn: null,
    organization: null,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockContacts.mockReturnValue({
      data: { contacts: [bea, ada] },
      isLoading: false,
      isError: false,
    });
    mockMatches.mockReturnValue({ data: { contacts: [] } });
    mockContact.mockReturnValue({ data: undefined, isLoading: false, isError: false });
    mockManagers.mockReturnValue({ data: { managers: [{ userId: 7, name: "Zed" }] } });
  });

  const names = () =>
    screen
      .getAllByRole("row")
      .slice(1)
      .map(r => within(r).getAllByRole("cell")[0].textContent);

  it("sorts A-Z by default and flips when a column header is clicked", () => {
    render(<Contacts />);
    expect(names()).toEqual(["Ada Lovelace", "Bea Example"]);

    fireEvent.click(screen.getByTestId("sort-name"));
    expect(names()).toEqual(["Bea Example", "Ada Lovelace"]);
  });

  it("filters to unassigned contacts and clears again", () => {
    render(<Contacts />);
    pickOption("crm-filter-manager", "Unassigned");

    expect(names()).toEqual(["Bea Example"]);
    expect(screen.getByTestId("contact-count")).toHaveTextContent("Showing 1 of 2");

    fireEvent.click(screen.getByTestId("clear-filters"));
    expect(names()).toEqual(["Ada Lovelace", "Bea Example"]);
  });

  it("says so when the filters hide everyone", () => {
    render(<Contacts />);
    pickOption("crm-filter-logged", "Never logged");
    pickOption("crm-filter-manager", "Zed");

    expect(screen.getByText("No contacts match these filters.")).toBeInTheDocument();
  });
});

describe("Contacts on a phone", () => {
  const bea = { ...ada, id: "c-2", fullName: "Bea Example", lastLoggedOn: null };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: true,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    mockContacts.mockReturnValue({
      data: { contacts: [bea, ada] },
      isLoading: false,
      isError: false,
    });
    mockMatches.mockReturnValue({ data: { contacts: [] } });
    mockContact.mockReturnValue({ data: undefined, isLoading: false, isError: false });
    mockManagers.mockReturnValue({ data: { managers: [{ userId: 7, name: "Zed" }] } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows tappable cards instead of a table", () => {
    render(<Contacts />);

    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    const cards = screen.getAllByTestId("contact-card");
    expect(cards).toHaveLength(2);
    expect(cards[0]).toHaveTextContent("Ada Lovelace");
    expect(cards[0]).toHaveTextContent("Analytical Engines · Founder");
    expect(cards[0]).toHaveTextContent("Responsibility: Zed");

    fireEvent.click(cards[0]);
    expect(screen.getByText("Contact")).toBeInTheDocument();
  });

  it("sorts from a dropdown, since there are no column headers", () => {
    render(<Contacts />);
    pickOption("crm-sort", "Name Z–A");

    expect(screen.getAllByTestId("contact-card")[0]).toHaveTextContent("Bea Example");
  });
});

describe("Contact log", () => {
  const log = (
    id: string,
    occurredOn: string,
    summary: string,
    authorName: string,
    createdAt: string,
  ) => ({
    id,
    contactId: "c-1",
    occurredOn,
    summary,
    authorId: 1,
    authorName,
    createdAt,
  });
  const logs = [
    log("l-1", "2026-11-01", "Intro call about the pilot", "Zed", "2026-11-01T09:00:00Z"),
    log("l-3", "2026-11-20", "Sent the proposal", "Amy", "2026-11-20T10:00:00Z"),
    log("l-2", "2026-11-20", "Follow-up email", "Zed", "2026-11-20T15:00:00Z"),
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    mockContacts.mockReturnValue({ data: { contacts: [ada] }, isLoading: false, isError: false });
    mockMatches.mockReturnValue({ data: { contacts: [] } });
    mockManagers.mockReturnValue({ data: { managers: [{ userId: 7, name: "Zed" }] } });
    mockContact.mockReturnValue({ data: { ...ada, logs }, isLoading: false, isError: false });
  });

  const openAda = () => {
    render(<Contacts />);
    fireEvent.click(screen.getByText("Ada Lovelace"));
  };
  const summaries = () =>
    within(screen.getByTestId("log-list"))
      .getAllByRole("listitem")
      .map(li => li.querySelector("p:nth-of-type(2)")?.textContent);

  it("lists the newest conversation first, latest logged first within a day", () => {
    openAda();
    expect(summaries()).toEqual([
      "Follow-up email",
      "Sent the proposal",
      "Intro call about the pilot",
    ]);
  });

  it("shows the date and who logged each one", () => {
    openAda();
    const first = within(screen.getByTestId("log-list")).getAllByRole("listitem")[0];
    expect(first).toHaveTextContent("20 Nov 2026");
    expect(first).toHaveTextContent("Zed");
    expect(first).toHaveTextContent(/Logged/);
  });

  it("searches the log by text or by person", () => {
    openAda();
    const search = screen.getByPlaceholderText("Search text, person or date");

    fireEvent.change(search, { target: { value: "proposal" } });
    expect(summaries()).toEqual(["Sent the proposal"]);
    expect(screen.getByTestId("log-count")).toHaveTextContent("1 of 3");

    fireEvent.change(search, { target: { value: "amy" } });
    expect(summaries()).toEqual(["Sent the proposal"]);

    fireEvent.change(search, { target: { value: "zzz" } });
    expect(screen.getByText("No conversations match that search.")).toBeInTheDocument();
  });
});

describe("formatDay", () => {
  it("keeps the calendar day whatever the timezone", () => {
    expect(formatDay("2026-11-26")).toBe("26 Nov 2026");
  });
});

describe("diffFormValues", () => {
  const base = {
    fullName: "Ada",
    organization: "",
    jobTitle: "",
    notes: "",
    managerId: "7",
  };

  it("sends only what changed", () => {
    expect(diffFormValues({ ...base, notes: "hi" }, base)).toEqual({ notes: "hi" });
  });

  it("clears the manager with null", () => {
    expect(diffFormValues({ ...base, managerId: "" }, base)).toEqual({
      relationshipManagerId: null,
    });
  });
});

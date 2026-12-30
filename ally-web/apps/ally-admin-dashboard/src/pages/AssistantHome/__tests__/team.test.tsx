import React from "react";

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The team (Stage 1b; UX2): one role each (radio buttons), refusals are explained from
 * their error codes, the creator can hand over, anyone can leave, owners invite by email and
 * revoke what is waiting.
 */
let members: unknown[] = [];
let invites: unknown[] = [];
const setMembers = vi.fn();
const removeMember = vi.fn();
const leave = vi.fn();
const transfer = vi.fn();
const createInvite = vi.fn();
const revokeInvite = vi.fn();
vi.mock("@api", () => ({
  useGetChatbotMembersQuery: () => ({
    data: members,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useGetChatbotInvitesQuery: () => ({ data: invites }),
  useSetChatbotMembersMutation: () => [setMembers, { isLoading: false }],
  useRemoveChatbotMemberMutation: () => [removeMember, { isLoading: false }],
  useLeaveChatbotMutation: () => [leave, { isLoading: false }],
  useTransferChatbotMutation: () => [transfer, { isLoading: false }],
  useCreateChatbotInviteMutation: () => [createInvite, { isLoading: false }],
  useRevokeChatbotInviteMutation: () => [revokeInvite, { isLoading: false }],
}));
vi.mock("../sections/AccessLists", () => ({ LoadFailed: () => <p>failed</p> }));

const { TeamList } = await import("../sections/Team");

const ok = (value: unknown = {}) => ({ unwrap: () => Promise.resolve(value) });
const refused = (errorCode: string, status = 409) => ({
  unwrap: () => Promise.reject({ status, data: { errorCode, message: "server words" } }),
});

beforeEach(() => {
  [setMembers, removeMember, leave, transfer, createInvite, revokeInvite].forEach(fn =>
    fn.mockReset(),
  );
  members = [
    {
      userId: 7,
      name: "Shehbaz",
      email: "s@clinic.test",
      role: "owner",
      roles: ["owner"],
      isCreator: true,
    },
    {
      userId: 8,
      name: "Meera",
      email: "m@clinic.test",
      role: "editor",
      roles: ["editor", "responder"],
      isCreator: false,
    },
  ];
  invites = [
    {
      id: "inv-1",
      email: "ravi@clinic.test",
      roles: ["viewer"],
      invitedBy: 7,
      expiresAt: new Date(Date.now() + 5 * 86_400_000).toISOString(),
      createdAt: new Date().toISOString(),
    },
  ];
});

describe("one role each (UX2, P17)", () => {
  it("shows each person at their highest role, and saves a choice as that one role", async () => {
    setMembers.mockReturnValue(ok());
    render(<TeamList botId="bot-1" canManage myUserId={7} />);
    const meera = screen.getByRole("radiogroup", { name: "Roles for Meera" });
    const radios = within(meera)
      .getAllByRole("radio")
      .map(box => box.getAttribute("aria-checked") === "true");
    // Author, Editor, Responder, Viewer: Editor already includes Responder.
    expect(radios).toEqual([false, true, false, false]);
    // The chosen one's description is shown under it.
    expect(meera).toHaveTextContent("Changes what it knows and how it answers.");

    await act(async () => fireEvent.click(within(meera).getByRole("radio", { name: /Viewer/ })));
    expect(setMembers).toHaveBeenCalledWith({
      id: "bot-1",
      members: [
        { userId: 7, roles: ["owner"] },
        { userId: 8, roles: ["viewer"] },
      ],
    });
  });

  it("explains a refused change as the last author", async () => {
    setMembers.mockReturnValue(refused("last_owner"));
    render(<TeamList botId="bot-1" canManage myUserId={8} />);
    const owner = screen.getByRole("radiogroup", { name: "Roles for Shehbaz" });
    await act(async () => fireEvent.click(within(owner).getByRole("radio", { name: /Editor/ })));
    expect(setMembers).toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "This is the only author. Make someone else the author first.",
    );
  });

  it("is read-only for someone who can't manage", () => {
    render(<TeamList botId="bot-1" canManage={false} myUserId={8} />);
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByText("Only an author can change the team.")).toBeInTheDocument();
    expect(screen.queryByTestId("team-invites")).toBeNull();
  });
});

describe("remove, leave and make someone else the author", () => {
  it("your own row has no ×, and the only author is told why they can't leave", () => {
    render(<TeamList botId="bot-1" canManage myUserId={7} />);
    expect(screen.queryByRole("button", { name: "Remove Shehbaz" })).toBeNull();
    expect(screen.getByRole("button", { name: "Remove Meera" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Leave this good bot" })).toBeNull();
    expect(screen.getByTestId("team-only-author")).toHaveTextContent(
      "You're the only author. Make someone else the author before you leave.",
    );
  });

  it("explains a creator who tries to leave", async () => {
    members = [members[0], { ...(members[1] as object), role: "owner", roles: ["owner"] }];
    leave.mockReturnValue(refused("creator_must_transfer"));
    render(<TeamList botId="bot-1" canManage myUserId={7} />);
    fireEvent.click(screen.getByRole("button", { name: "Leave this good bot" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Leave" })));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "You made this good bot. Make someone else the author before you leave.",
    );
  });

  it("leaves and tells the page", async () => {
    leave.mockReturnValue(ok());
    const onLeft = vi.fn();
    render(<TeamList botId="bot-1" canManage={false} myUserId={8} onLeft={onLeft} />);
    fireEvent.click(screen.getByRole("button", { name: "Leave this good bot" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Leave" })));
    expect(leave).toHaveBeenCalledWith({ id: "bot-1" });
    expect(onLeft).toHaveBeenCalled();
  });

  it("explains removing the creator", async () => {
    removeMember.mockReturnValue(refused("creator_must_transfer"));
    render(<TeamList botId="bot-1" canManage myUserId={8} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove Shehbaz" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Remove" })));
    expect(removeMember).toHaveBeenCalledWith({ id: "bot-1", userId: 7 });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "This person made the good bot. They need to make someone else the author first.",
    );
  });

  it("offers it to the creator only, says what it means, and sends the chosen member", async () => {
    transfer.mockReturnValue(ok());
    const { unmount } = render(<TeamList botId="bot-1" canManage myUserId={8} />);
    expect(screen.queryByTestId("team-transfer")).toBeNull();
    unmount();
    render(<TeamList botId="bot-1" canManage myUserId={7} />);
    expect(screen.getByTestId("team-transfer")).toHaveTextContent(
      "They'll be able to change everything, including removing you.",
    );
    fireEvent.click(screen.getByRole("button", { name: /^Who becomes the author/ }));
    fireEvent.click(screen.getByRole("option", { name: "Meera" }));
    fireEvent.click(screen.getByRole("button", { name: "Make someone else the author" }));
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Make them the author" })),
    );
    expect(transfer).toHaveBeenCalledWith({ id: "bot-1", userId: 8 });
    expect(screen.getByText("Meera is now the author.")).toBeInTheDocument();
  });
});

describe("invites", () => {
  it("invites by email with the one role chosen; none is chosen for them", async () => {
    createInvite.mockReturnValue(ok({ emailSent: true }));
    render(<TeamList botId="bot-1" canManage myUserId={7} />);
    const form = screen.getByTestId("team-invites");
    fireEvent.change(screen.getByLabelText("Their email address"), {
      target: { value: "new@clinic.test" },
    });
    expect(
      within(form)
        .getAllByRole("radio")
        .some(r => r.getAttribute("aria-checked") === "true"),
    ).toBe(false);
    expect(screen.getByRole("button", { name: "Send invite" })).toBeDisabled();
    fireEvent.click(within(form).getByRole("radio", { name: /Responder/ }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send invite" })));
    expect(createInvite).toHaveBeenCalledWith({
      id: "bot-1",
      email: "new@clinic.test",
      roles: ["responder"],
    });
    expect(screen.getByRole("status")).toHaveTextContent("Invite sent to new@clinic.test.");
  });

  it("says why an invite is refused", async () => {
    createInvite.mockReturnValue(refused("already_member"));
    render(<TeamList botId="bot-1" canManage myUserId={7} />);
    fireEvent.change(screen.getByLabelText("Their email address"), {
      target: { value: "m@clinic.test" },
    });
    fireEvent.click(
      within(screen.getByTestId("team-invites")).getByRole("radio", { name: /Editor/ }),
    );
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send invite" })));
    expect(screen.getByRole("alert")).toHaveTextContent("They already help run this good bot.");
  });

  it("an email with no Ally login is refused, and says what to do (UX2 stop 3)", async () => {
    createInvite.mockReturnValue(refused("invite_no_account", 400));
    render(<TeamList botId="bot-1" canManage myUserId={7} />);
    fireEvent.change(screen.getByLabelText("Their email address"), {
      target: { value: "new@clinic.test" },
    });
    fireEvent.click(
      within(screen.getByTestId("team-invites")).getByRole("radio", { name: /Viewer/ }),
    );
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send invite" })));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "There's no Ally login for this email yet. Ask your Ally contact to add them",
    );
  });

  it("lists what is waiting and revokes one", async () => {
    revokeInvite.mockReturnValue(ok());
    render(<TeamList botId="bot-1" canManage myUserId={7} />);
    expect(screen.getByTestId("pending-invites")).toHaveTextContent("ravi@clinic.test");
    fireEvent.click(screen.getByRole("button", { name: "Revoke invite for ravi@clinic.test" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Remove" })));
    expect(revokeInvite).toHaveBeenCalledWith({ id: "bot-1", inviteId: "inv-1" });
  });
});

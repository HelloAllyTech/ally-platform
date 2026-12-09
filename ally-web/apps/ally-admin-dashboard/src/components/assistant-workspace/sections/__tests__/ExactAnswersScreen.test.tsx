import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ExactAnswersScreen, itemFromDraft, itemsOf } from "../ExactAnswersScreen";

const api = vi.hoisted(() => ({
  value: [] as unknown[],
  staged: false,
  saves: [] as unknown[],
  saveError: null as unknown,
  drafts: [] as unknown[],
  draft: {
    wordings: ["Is insurance accepted?"],
    answers: { hi: "हाँ", "hi-latn": "Haan" },
    dropped: 0,
  },
}));

vi.mock("@assets", () => ({ TooltipIcon: () => <svg />, Close: () => <svg /> }));
// The confirm dialog's popup imports the whole components barrel; only its Button is needed.
vi.mock("@components", () => ({
  Button: ({ children, onClick, disabled }: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button type="button" onClick={onClick} disabled={disabled}>
      {children}
    </button>
  ),
}));
vi.mock("@api", () => ({
  useGetAssistantConfigQuery: () => ({
    isLoading: false,
    refetch: vi.fn(),
    data: {
      chatbotId: "bot",
      live: false,
      costLocked: false,
      isAuthor: true,
      fields: [
        {
          name: "exactAnswers",
          label: "Exact answers",
          group: "knowledge",
          value: api.value,
          version: "v1",
          staged: api.staged,
          confirm: false,
          role: "build",
          readOnly: null,
          costRaising: false,
          affectsAnswers: true,
          hint: null,
        },
      ],
    },
  }),
  useSaveAssistantConfigFieldMutation: () => [
    (args: unknown) => ({
      unwrap: async () => {
        api.saves.push(args);
        if (api.saveError) throw api.saveError;
        return { version: "v2" };
      },
    }),
    { isLoading: false },
  ],
}));
vi.mock("@api/assistantGaps", () => ({
  useDraftExactAnswerMutation: () => [
    (args: unknown) => ({
      unwrap: async () => {
        api.drafts.push(args);
        return api.draft;
      },
    }),
    { isLoading: false },
  ],
}));

const insurance = {
  id: "ea_1",
  question: "Do you accept insurance?",
  wordings: ["Do you take insurance?"],
  answers: { en: "Yes, most plans.", hi: "हाँ, ज़्यादातर प्लान।" },
  on: true,
  origin: "owner",
};

beforeEach(() => {
  api.value = [];
  api.staged = false;
  api.saves = [];
  api.saveError = null;
  api.drafts = [];
});

describe("[OX1] ExactAnswersScreen", () => {
  it("shows E14 when there are none", () => {
    render(<ExactAnswersScreen chatbotId="bot" canEdit />);
    expect(screen.getByText(/No exact answers yet/)).toBeTruthy();
  });

  it("lists each answer with its other wordings and language tags", () => {
    api.value = [insurance];
    render(<ExactAnswersScreen chatbotId="bot" canEdit />);
    expect(screen.getByText("Do you accept insurance?")).toBeTruthy();
    expect(screen.getByText("Also: Do you take insurance?")).toBeTruthy();
    expect(screen.getByText("English")).toBeTruthy();
    expect(screen.getByText("हिंदी")).toBeTruthy();
    expect(screen.queryByText("Hinglish")).toBeNull();
    expect(screen.getByRole("switch", { name: "Use this answer" })).toBeTruthy();
  });

  it("adds one by hand through the registry field, with the version it read", async () => {
    render(<ExactAnswersScreen chatbotId="bot" canEdit />);
    fireEvent.click(screen.getByRole("button", { name: "Add an exact answer" }));
    // Drafting is only for a saved answer.
    expect(screen.queryByRole("button", { name: "Write the other two for me" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Question"), { target: { value: "Where do I park?" } });
    fireEvent.change(screen.getByLabelText("Other ways people ask it"), {
      target: { value: "Is there parking?\n\nIs there parking?" },
    });
    fireEvent.change(screen.getByLabelText("Answer (English)"), {
      target: { value: "Behind the clinic." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.saves).toHaveLength(1));
    const save = api.saves[0] as {
      field: string;
      version: string;
      value: Record<string, unknown>[];
    };
    expect(save.field).toBe("exactAnswers");
    expect(save.version).toBe("v1");
    expect(save.value[0]).toMatchObject({
      question: "Where do I park?",
      wordings: ["Is there parking?"],
      answers: { en: "Behind the clinic." },
      on: true,
      origin: "owner",
    });
    expect(await screen.findByText("Saved.")).toBeTruthy();
  });

  it("says a change waits for Publish when the field is staged", async () => {
    api.value = [insurance];
    api.staged = true;
    render(<ExactAnswersScreen chatbotId="bot" canEdit />);
    fireEvent.click(screen.getByRole("switch", { name: "Use this answer" }));
    await waitFor(() => expect(api.saves).toHaveLength(1));
    expect((api.saves[0] as { value: { on: boolean }[] }).value[0].on).toBe(false);
    expect(await screen.findByText(/needs to publish it before people see it/)).toBeTruthy();
  });

  it("shows the server's refusal (E15 / E16) as it said it", async () => {
    api.saveError = {
      status: 400,
      data: { message: 'That question is already an exact answer: "Do you accept insurance?".' },
    };
    api.value = [insurance];
    render(<ExactAnswersScreen chatbotId="bot" canEdit />);
    fireEvent.click(screen.getByRole("switch", { name: "Use this answer" }));
    expect((await screen.findByRole("alert")).textContent).toContain("already an exact answer");
  });

  it("drafts other wordings and the other two languages only after save, and never saves them itself", async () => {
    api.value = [{ ...insurance, answers: { en: "Yes, most plans." } }];
    render(<ExactAnswersScreen chatbotId="bot" canEdit />);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Write the other two for me" }));
    await waitFor(() => expect(api.drafts).toHaveLength(1));
    expect(api.drafts[0]).toMatchObject({ chatbotId: "bot", need: ["hi", "hinglish"] });
    expect(await screen.findByText(/Written for you/)).toBeTruthy();
    expect((screen.getByLabelText("Hinglish") as HTMLTextAreaElement).value).toBe("Haan");
    expect(api.saves).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Suggest more" }));
    await waitFor(() => expect(api.drafts).toHaveLength(2));
    expect(
      (screen.getByLabelText("Other ways people ask it") as HTMLTextAreaElement).value,
    ).toContain("Is insurance accepted?");
  });

  it("deletes only after the E13 confirm", async () => {
    api.value = [insurance];
    render(<ExactAnswersScreen chatbotId="bot" canEdit />);
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByText(/answer from your website and documents instead/)).toBeTruthy();
    expect(api.saves).toHaveLength(0);
    const deletes = screen.getAllByRole("button", { name: "Delete" });
    fireEvent.click(deletes[deletes.length - 1]);
    await waitFor(() => expect(api.saves).toHaveLength(1));
    expect((api.saves[0] as { value: unknown[] }).value).toEqual([]);
  });

  it("is read-only for Viewers", () => {
    api.value = [insurance];
    render(<ExactAnswersScreen chatbotId="bot" canEdit={false} />);
    expect(screen.getByText(/Only Authors and Editors can approve/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add an exact answer" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
    expect(
      (screen.getByRole("switch", { name: "Use this answer" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});

describe("[OX1] exact answer list helpers", () => {
  it("leaves out malformed items", () => {
    expect(itemsOf([insurance, { question: "x" }, null, "y"])).toHaveLength(1);
    expect(itemsOf("nope")).toEqual([]);
  });

  it("keeps an edited item's on/off and origin, and drops empty languages", () => {
    const item = itemFromDraft(
      {
        id: "ea_1",
        question: " Q ",
        wordings: "a\n a \nb",
        answers: { en: " A ", hi: "", "hi-latn": " h " },
        drafted: true,
      },
      { ...insurance, on: false, origin: "gap" },
    );
    expect(item).toEqual({
      id: "ea_1",
      question: "Q",
      wordings: ["a", "b"],
      answers: { en: "A", "hi-latn": "h" },
      on: false,
      origin: "gap",
    });
  });
});

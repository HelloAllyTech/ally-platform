import { fireEvent, render, screen } from "@testing-library/react";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";

import {
  Badge,
  BarChart,
  CallRoom,
  Callout,
  ChatMessage,
  ChatThread,
  CodeBlock,
  DateField,
  Field,
  LiveBadge,
  MediaCard,
  Prose,
  Streak,
} from "../index";

const violations = async (el: Element) => {
  const r = await axe.run(el, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  return r.violations.map(v => `${v.id}: ${v.help}`);
};

describe("batch 4", () => {
  it("chat: log region, citations as a numbered list, accessible", async () => {
    const { container } = render(
      <ChatThread label="Conversation">
        <ChatMessage role="user">Hi</ChatMessage>
        <ChatMessage role="assistant" citations={[{ id: "1", label: "Guide", href: "/g" }]}>
          Hello
        </ChatMessage>
      </ChatThread>,
    );
    expect(screen.getByRole("log", { name: "Conversation" })).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Sources" })).toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
  });
  it("rich text renders and is accessible", async () => {
    const { container } = render(
      <Prose>
        <h2>Title</h2>
        <p>
          Body <code>id</code>
        </p>
        <Callout title="Tip">Note</Callout>
        <CodeBlock label="Example">x = 1</CodeBlock>
      </Prose>,
    );
    expect(screen.getByLabelText("Example")).toHaveTextContent("x = 1");
    expect(await violations(container)).toEqual([]);
  });
  it("call room labels its region and keeps controls reachable", async () => {
    const { container } = render(
      <CallRoom title="Session" status={<LiveBadge />} controls={<button>Mute</button>}>
        stage
      </CallRoom>,
    );
    expect(screen.getByRole("region", { name: "Session" })).toBeInTheDocument();
    expect(screen.getByText("Live")).toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
  });
  it("chart exposes its numbers as a table", async () => {
    const { container } = render(
      <BarChart
        title="Chats per day"
        unit=" chats"
        data={[
          { label: "Mon", value: 3 },
          { label: "Tue", value: 5 },
        ]}
      />,
    );
    expect(screen.getByRole("cell", { name: "5 chats" })).toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
  });
  it("date field opens a calendar popover and reports the picked day", async () => {
    const fn = vi.fn();
    const { container } = render(
      <Field label="Start">
        <DateField defaultValue="2026-03-10" onValueChange={fn} locale="en" />
      </Field>,
    );
    const trigger = screen.getByLabelText("Start");
    expect(trigger).toHaveTextContent("Mar 10, 2026");
    fireEvent.click(trigger);
    expect(screen.getByText("March 2026")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(screen.getByText("April 2026")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /April 15, 2026/ }));
    expect(fn).toHaveBeenCalledWith("2026-04-15");
    expect(screen.getByLabelText("Start")).toHaveTextContent("Apr 15, 2026");
    expect(await violations(container)).toEqual([]);
  });
  it("date field clears, respects min and max, and keeps native time entry", () => {
    const fn = vi.fn();
    render(
      <>
        <Field label="Due">
          <DateField
            defaultValue="2026-03-10"
            min="2026-03-05"
            max="2026-03-20"
            onValueChange={fn}
            locale="en"
          />
        </Field>
        <Field label="At">
          <DateField kind="time" />
        </Field>
      </>,
    );
    expect(screen.getByLabelText("At")).toHaveAttribute("type", "time");
    fireEvent.click(screen.getByLabelText("Due"));
    expect(screen.getByRole("button", { name: /March 4, 2026/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /March 21, 2026/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(fn).toHaveBeenCalledWith("");
  });
  it("gamification and media card say their state in text", async () => {
    const click = vi.fn();
    const { container } = render(
      <>
        <Streak days={1} />
        <Badge name="First chat" earned={false} />
        <MediaCard title="Track" alt="" onClick={click} />
      </>,
    );
    expect(screen.getByText("1 day")).toBeInTheDocument();
    expect(screen.getByText("Locked")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Track" }));
    expect(click).toHaveBeenCalled();
    expect(await violations(container)).toEqual([]);
  });
});

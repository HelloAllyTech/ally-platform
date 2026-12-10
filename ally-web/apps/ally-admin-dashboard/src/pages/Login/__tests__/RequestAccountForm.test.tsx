import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { RequestAccountForm } from "../RequestAccountForm";

const mockRequest = vi.fn();
const mockMutation = vi.fn();

vi.mock("@api", () => ({
  useRequestAccountMutation: () => mockMutation(),
}));

// A stand-in that gives each field the id its label points at, as the real TextField does.
vi.mock("@components", () => ({
  Button: ({ children, ...props }: any) => <button {...props}>{children}</button>,
  TextField: ({ name, errorMessage, multiline, rows, hideError, fieldSize, ...props }: any) => {
    const Tag: any = multiline ? "textarea" : "input";
    return (
      <div>
        <Tag id={name} rows={multiline ? rows : undefined} {...props} />
        {errorMessage && <span data-testid={`error-${name}`}>{errorMessage}</span>}
      </div>
    );
  },
}));

vi.mock("@constants", () => ({
  en: { auth: { invalidEmailError: "Please enter a valid email address" } },
}));

vi.mock("@utils", () => ({
  validateEmail: (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
}));

vi.mock("framer-motion", () => ({
  motion: { div: ({ children, ...props }: any) => <div {...props}>{children}</div> },
}));

const idle = { isLoading: false };
const succeeds = () => ({ unwrap: () => Promise.resolve({ received: true }) });
const fails = (error: unknown) => ({ unwrap: () => Promise.reject(error) });

const type = (label: RegExp | string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const fillRequired = () => {
  type(/^Your name/, "  Asha Rao  ");
  type(/^Job title/, "Programme manager");
  type(/^Organisation$/, "Sunrise Parents Circle");
  type(/^Work email/, "asha@example.org");
};

const submit = () => fireEvent.click(screen.getByTestId("request-account-submit"));

describe("RequestAccountForm", () => {
  const onBack = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    mockRequest.mockReturnValue(succeeds());
    mockMutation.mockReturnValue([mockRequest, idle]);
  });

  const renderForm = (initialEmail = "") =>
    render(<RequestAccountForm initialEmail={initialEmail} onBack={onBack} />);

  it("asks for name, job title, organisation and a work email, and marks the rest optional", () => {
    renderForm();

    for (const label of [/^Your name/, /^Job title/, /^Organisation$/, /^Work email/]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
      expect(screen.getByText(label).textContent).not.toMatch(/optional/);
    }
    for (const label of [/^Organisation website/, /^WhatsApp or phone/, /^What would you like/]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
      expect(screen.getByText(label).textContent).toMatch(/\(optional\)/);
    }
  });

  it("carries over the email typed in the sign-in box", () => {
    renderForm("asha@example.org");
    expect(screen.getByLabelText(/^Work email/)).toHaveValue("asha@example.org");
  });

  it("says what is missing, focuses the first gap, and sends nothing", () => {
    renderForm();

    submit();

    expect(screen.getByTestId("error-request-name")).toHaveTextContent("Enter your name");
    expect(screen.getByTestId("error-request-jobTitle")).toHaveTextContent("Enter your job title");
    expect(screen.getByTestId("error-request-organisation")).toHaveTextContent(
      "Enter your organisation",
    );
    expect(screen.getByTestId("error-request-email")).toHaveTextContent("valid email");
    expect(screen.getByLabelText(/^Your name/)).toHaveFocus();
    expect(mockRequest).not.toHaveBeenCalled();
  });

  it("does not take blank spaces for an answer, or a made-up email", () => {
    renderForm();
    fillRequired();
    type(/^Job title/, "   ");
    type(/^Work email/, "not-an-email");

    submit();

    expect(screen.getByTestId("error-request-jobTitle")).toBeInTheDocument();
    expect(screen.getByTestId("error-request-email")).toBeInTheDocument();
    expect(screen.queryByTestId("error-request-name")).toBeNull();
    expect(mockRequest).not.toHaveBeenCalled();
  });

  it("clears a message as soon as that field is edited", () => {
    renderForm();
    submit();
    expect(screen.getByTestId("error-request-name")).toBeInTheDocument();

    type(/^Your name/, "A");

    expect(screen.queryByTestId("error-request-name")).toBeNull();
    expect(screen.getByTestId("error-request-jobTitle")).toBeInTheDocument();
  });

  it("sends the trimmed answers, leaving out optional ones left blank", async () => {
    renderForm();
    fillRequired();

    submit();

    await waitFor(() => expect(mockRequest).toHaveBeenCalledTimes(1));
    expect(mockRequest).toHaveBeenCalledWith({
      name: "Asha Rao",
      email: "asha@example.org",
      organisation: "Sunrise Parents Circle",
      jobTitle: "Programme manager",
      website: undefined,
      phone: undefined,
      about: undefined,
      interest: undefined,
      nickname: undefined,
    });
  });

  it("sends the optional answers when given", async () => {
    renderForm();
    fillRequired();
    type(/^Organisation website/, " sunriseparents.org ");
    type(/^WhatsApp or phone/, "+91 98200 00000");
    type(/^What would you like/, "Answer parents on WhatsApp");

    submit();

    await waitFor(() => expect(mockRequest).toHaveBeenCalled());
    expect(mockRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        website: "sunriseparents.org",
        phone: "+91 98200 00000",
        about: "Answer parents on WhatsApp",
      }),
    );
  });

  it.each([
    ["helpline", "Helpline and crisis support"],
    ["scratch", "Start from scratch"],
  ])("tells Ally which card they were looking at (%s)", async (choice, interest) => {
    sessionStorage.setItem("ally.assistants.pendingStart", choice);
    renderForm();
    fillRequired();

    submit();

    await waitFor(() => expect(mockRequest).toHaveBeenCalled());
    expect(mockRequest).toHaveBeenCalledWith(expect.objectContaining({ interest }));
  });

  it("ignores a card it does not know", async () => {
    sessionStorage.setItem("ally.assistants.pendingStart", "not-a-template");
    renderForm();
    fillRequired();

    submit();

    await waitFor(() => expect(mockRequest).toHaveBeenCalled());
    expect(mockRequest).toHaveBeenCalledWith(expect.objectContaining({ interest: undefined }));
  });

  it("has a honeypot a person never sees, and passes on what a bot puts in it", async () => {
    renderForm();
    const trap = screen.getByTestId("request-account-nickname");
    expect(trap.closest("[aria-hidden='true']")).not.toBeNull();
    expect(trap).toHaveAttribute("tabindex", "-1");
    fillRequired();
    fireEvent.change(trap, { target: { value: "bot" } });

    submit();

    await waitFor(() => expect(mockRequest).toHaveBeenCalled());
    expect(mockRequest).toHaveBeenCalledWith(expect.objectContaining({ nickname: "bot" }));
  });

  it("thanks them and says where the reply will go, with a way back to log in", async () => {
    renderForm();
    fillRequired();

    submit();

    expect(await screen.findByTestId("request-account-sent")).toHaveTextContent("Request sent");
    expect(screen.getByTestId("request-account-sent")).toHaveTextContent(
      "We’ll reply to asha@example.org.",
    );
    expect(screen.queryByTestId("request-account-form")).toBeNull();
    fireEvent.click(screen.getByTestId("request-account-back"));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("keeps what they typed, and says so, when sending fails", async () => {
    mockRequest.mockReturnValue(fails({ status: 503, data: { message: "Server detail" } }));
    renderForm();
    fillRequired();

    submit();

    const alert = await screen.findByTestId("request-account-error");
    expect(alert).toHaveTextContent("We couldn’t send your request. Please try again");
    expect(alert).not.toHaveTextContent("Server detail");
    expect(screen.getByLabelText(/^Your name/)).toHaveValue("  Asha Rao  ");
    expect(screen.queryByTestId("request-account-sent")).toBeNull();
  });

  it("passes on the server's words when there have been too many requests", async () => {
    mockRequest.mockReturnValue(
      fails({ status: 429, data: { message: "Too many requests from this network." } }),
    );
    renderForm();
    fillRequired();

    submit();

    expect(await screen.findByTestId("request-account-error")).toHaveTextContent(
      "Too many requests from this network.",
    );
  });

  it("does not send twice while the first is on its way", () => {
    mockMutation.mockReturnValue([mockRequest, { isLoading: true }]);
    renderForm();
    fillRequired();

    expect(screen.getByTestId("request-account-submit")).toBeDisabled();
    expect(screen.getByTestId("request-account-submit")).toHaveTextContent("Sending…");
    fireEvent.submit(screen.getByTestId("request-account-form"));
    expect(mockRequest).not.toHaveBeenCalled();
  });

  it("goes back to log in from the link under the button", () => {
    renderForm();
    fireEvent.click(screen.getByTestId("request-account-cancel"));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

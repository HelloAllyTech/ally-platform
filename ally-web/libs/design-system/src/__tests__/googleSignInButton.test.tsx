import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const login = vi.hoisted(() => ({ useGoogleLogin: vi.fn() }));
vi.mock("@react-oauth/google", () => login);

import { GoogleSignInButton } from "../index";

afterEach(() => vi.clearAllMocks());

describe("GoogleSignInButton", () => {
  it("opens Google's sign-in on click and returns the access token", () => {
    const onSuccess = vi.fn();
    login.useGoogleLogin.mockImplementation(
      (opts: any) => () => opts.onSuccess({ access_token: "token-123" }),
    );
    render(<GoogleSignInButton onSuccess={onSuccess} />);
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    expect(onSuccess).toHaveBeenCalledWith({ accessToken: "token-123" });
  });

  it("reports a failed sign-in", () => {
    const onError = vi.fn();
    login.useGoogleLogin.mockImplementation((opts: any) => () => opts.onError());
    render(<GoogleSignInButton onSuccess={vi.fn()} onError={onError} />);
    fireEvent.click(screen.getByRole("button"));
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("uses the given label, and does nothing when disabled", () => {
    const start = vi.fn();
    login.useGoogleLogin.mockReturnValue(start);
    render(<GoogleSignInButton onSuccess={vi.fn()} text="Sign in" disabled />);
    const button = screen.getByRole("button", { name: "Sign in" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(start).not.toHaveBeenCalled();
  });
});

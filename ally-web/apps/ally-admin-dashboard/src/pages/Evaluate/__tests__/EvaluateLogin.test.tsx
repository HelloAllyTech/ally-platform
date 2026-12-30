import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { EvaluateLogin } from "../EvaluateLogin";

vi.mock("@api", () => ({
  evaluatorAPI: { util: { resetApiState: vi.fn() } },
  useEvaluatorLoginMutation: () => [vi.fn(), { isLoading: false }],
}));
vi.mock("@store", () => ({ store: { dispatch: vi.fn() } }));
vi.mock("@components", () => ({
  Button: ({ children, fullWidth: _fullWidth, variant: _variant, ...rest }: any) => (
    <button {...rest}>{children}</button>
  ),
}));
vi.mock("@components/types", () => ({ ButtonVariant: { PRIMARY: "primary" } }));
vi.mock("@constants", () => ({
  en: {
    evaluate: {
      title: "Evaluate",
      loginHeading: "Sign in",
      loginSubtitle: "Use the details you were given",
      emailLabel: "Email",
      passwordLabel: "Password",
      signIn: "Sign in",
      signingIn: "Signing in...",
      loginFailed: "Sign-in failed",
    },
  },
  LOCAL_STORAGE_KEYS: {
    EVALUATOR_ACCESS_TOKEN: "evaluatorToken",
    EVALUATOR_EMAIL: "evaluatorEmail",
    EVALUATOR_ID: "evaluatorId",
  },
  ROUTES: { EVALUATE: "/evaluate", EVALUATE_RECORDS: "/evaluate/records" },
}));

describe("EvaluateLogin landmark", () => {
  it("has exactly one main, holding the sign-in form", () => {
    localStorage.clear();
    render(
      <MemoryRouter>
        <EvaluateLogin />
      </MemoryRouter>,
    );
    const mains = screen.getAllByRole("main");
    expect(mains).toHaveLength(1);
    expect(within(mains[0]).getByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(within(mains[0]).getByRole("button")).toBeInTheDocument();
  });
});

import React, { useState } from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

const check = vi.fn();
const connect = vi.fn();
const remove = vi.fn();
const refetchWebhooks = vi.fn();
let others: { id: string; place: string }[] | null = [];

const ok = <T,>(value: T) => ({ unwrap: () => Promise.resolve(value) });
const fails = (errorCode: string) => ({
  unwrap: () => Promise.reject({ status: 400, data: { errorCode } }),
});

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<typeof import("@api")>()),
  useCheckGupshupOwnMutation: () => [check, { isLoading: false }],
  useConnectGupshupOwnMutation: () => [connect, { isLoading: false }],
  useRemoveGupshupOwnWebhookMutation: () => [remove, { isLoading: false }],
  useReplaceGupshupKeyMutation: () => [vi.fn(), { isLoading: false }],
  useGetGupshupOwnWebhooksQuery: () => ({
    data: { others },
    isLoading: false,
    isError: false,
    refetch: refetchWebhooks,
  }),
}));

const { GupshupOwnSetupScreen, emptyGupshupOwnDraft, gupshupSecretWarning } =
  await import("../GupshupOwnSetup");
type Screen = Parameters<typeof GupshupOwnSetupScreen>[0]["screen"];
type Draft = ReturnType<typeof emptyGupshupOwnDraft>;
const { resumeScreen } = await import("../WhatsAppSetup");
const { WA_G2 } = await import("../../../copy/waG2");

const go = vi.fn();
const setError = vi.fn();
let errorShown: string | null = null;

/** The screen inside the bits of the setup frame it uses. */
const Harness: React.FC<{ screen: Screen; initial?: Partial<Draft> }> = ({
  screen: s,
  initial,
}) => {
  const [draft, setDraft] = useState<Draft>({ ...emptyGupshupOwnDraft(), ...initial });
  const [error, setErr] = useState<string | null>(null);
  errorShown = error;
  return (
    <>
      <GupshupOwnSetupScreen
        screen={s}
        draft={draft}
        setDraft={setDraft}
        frame={{
          botId: "bot-1",
          go,
          heading: text => <h1>{text}</h1>,
          actions: primary => <div>{primary}</div>,
          primary: (label, onClick, disabled = false) => (
            <button type="button" onClick={onClick} disabled={disabled}>
              {label}
            </button>
          ),
          setError: m => {
            setError(m);
            setErr(m);
          },
          copy: vi.fn(),
          copied: null,
          eyebrow: t => t,
        }}
      />
      {error && <p role="alert">{error}</p>}
      <output data-testid="draft">{JSON.stringify(draft)}</output>
    </>
  );
};
const draftNow = () => JSON.parse(screen.getByTestId("draft").textContent ?? "{}") as Draft;
const flush = () => new Promise(r => setTimeout(r, 0));

describe('WA-G2 "I already use Gupshup"', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    others = [];
    errorShown = null;
  });

  it("asks for the App ID first, with where to find it", () => {
    render(<Harness screen="gs-app" />);
    expect(screen.getByRole("heading", { name: WA_G2.app.title })).toBeTruthy();
    expect(screen.getByText(WA_G2.app.where)).toBeTruthy();
    const next = screen.getByRole("button", { name: "Next" }) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(WA_G2.app.label), {
      target: { value: "1a2b3c4d-5e6f-4a1b-9c8d-7e6f5a4b3c2d" },
    });
    fireEvent.click(next);
    expect(go).toHaveBeenCalledWith("gs-key");
  });

  // The v2 DatePicker opens on today's month: page forward until the day shows, then click it.
  const pickDate = (label: string, ymd: string) => {
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${label}`) }));
    const [y, m, d] = ymd.split("-").map(Number);
    const day = new Intl.DateTimeFormat("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date(y, m - 1, d));
    for (let i = 0; i < 60 && !screen.queryByRole("button", { name: day }); i++) {
      fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    }
    fireEvent.click(screen.getByRole("button", { name: day }));
  };

  it("a Customer Secret needs its expiry date; checking sends it once and forgets it", async () => {
    check.mockReturnValueOnce(
      ok({
        setup: {},
        found: { number: "917835039205", name: "Sukoon Clinic", business: "Sukoon Health" },
      }),
    );
    render(<Harness screen="gs-key" initial={{ appId: " app-1234567 " }} />);
    const button = screen.getByRole("button", { name: WA_G2.key.check }) as HTMLButtonElement;
    fireEvent.change(screen.getByLabelText(WA_G2.key.secretLabel), {
      target: { value: "fake-customer-secret-001" },
    });
    expect(button.disabled).toBe(true);
    pickDate(WA_G2.key.expiresLabel, "2027-02-28");
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    await flush();
    expect(check).toHaveBeenCalledWith({
      id: "bot-1",
      appId: "app-1234567",
      kind: "customer_secret",
      value: "fake-customer-secret-001",
      expiresOn: "2027-02-28",
    });
    expect(draftNow().value).toBe("");
    expect(draftNow().found?.name).toBe("Sukoon Clinic");
    expect(go).toHaveBeenCalledWith("gs-found");
  });

  it("a Customer Secret: one secret per account is said before the field", () => {
    render(<Harness screen="gs-key" initial={{ appId: "app-1234567" }} />);
    const note = screen.getByText(WA_G2.key.secretShared);
    const field = screen.getByLabelText(WA_G2.key.secretLabel);
    expect(note.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText(WA_G2.key.safe)).toBeTruthy();
    // One step counter: the eyebrow's, none of its own.
    expect(screen.queryByText("2 / 2")).toBeNull();
    fireEvent.click(screen.getByTestId("wa-setup-gs-kind-api_key"));
    expect(screen.queryByText(WA_G2.key.secretShared)).toBeNull();
  });

  it("an API key needs no date, and is a password field", () => {
    render(<Harness screen="gs-key" initial={{ appId: "app-1234567" }} />);
    fireEvent.click(screen.getByTestId("wa-setup-gs-kind-api_key"));
    const field = screen.getByLabelText(WA_G2.key.apiKeyLabel) as HTMLInputElement;
    expect(field.type).toBe("password");
    expect(screen.queryByLabelText(WA_G2.key.expiresLabel)).toBeNull();
    fireEvent.change(field, { target: { value: "fakeapikey000000" } });
    expect(
      (screen.getByRole("button", { name: WA_G2.key.check }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it.each([
    ["gupshup_own_wrong_key", WA_G2.errors.gupshup_own_wrong_key],
    ["gupshup_own_wrong_app", WA_G2.errors.gupshup_own_wrong_app],
    ["gupshup_own_taken", WA_G2.errors.gupshup_own_taken],
  ])("Gupshup refusing (%s) shows the plain reason and stays", async (code, text) => {
    check.mockReturnValueOnce(fails(code));
    render(<Harness screen="gs-key" initial={{ appId: "app-1234567", kind: "api_key" }} />);
    fireEvent.change(screen.getByLabelText(WA_G2.key.apiKeyLabel), {
      target: { value: "fakeapikey000000" },
    });
    fireEvent.click(screen.getByRole("button", { name: WA_G2.key.check }));
    await flush();
    expect(errorShown).toBe(text);
    expect(go).not.toHaveBeenCalled();
  });

  it("shows what Gupshup says the app is, and lets the owner pick another app", () => {
    render(
      <Harness
        screen="gs-found"
        initial={{
          appId: "app-1234567",
          found: { number: "917835039205", name: null, business: "Sukoon Health" },
        }}
      />,
    );
    expect(screen.getByText("917835039205")).toBeTruthy();
    expect(screen.getByText(WA_G2.found.unknown)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: WA_G2.found.no }));
    expect(go).toHaveBeenCalledWith("gs-app");
    expect(draftNow().appId).toBe("");
  });

  describe("what happens to the current setup", () => {
    it("lists the other webhooks; removing one needs a yes, by its id", async () => {
      others = [{ id: "77", place: "crm.example-clinic.in" }];
      remove.mockReturnValueOnce(ok({ others: [] }));
      render(<Harness screen="gs-current" />);
      expect(screen.getByText(WA_G2.current.listTitle)).toBeTruthy();
      expect(screen.getByText("crm.example-clinic.in")).toBeTruthy();
      // A plain mark beside each, not a box: the only checkbox is the owner's confirmation.
      expect(screen.getAllByRole("checkbox")).toHaveLength(1);
      fireEvent.click(screen.getByRole("button", { name: WA_G2.current.remove }));
      expect(remove).not.toHaveBeenCalled();
      expect(
        screen.getByText(WA_G2.current.removeConfirm.replace("{place}", "crm.example-clinic.in")),
      ).toBeTruthy();
      const buttons = screen.getAllByRole("button", { name: WA_G2.current.remove });
      fireEvent.click(buttons[buttons.length - 1]);
      await flush();
      expect(remove).toHaveBeenCalledWith({ id: "bot-1", subscriptionId: "77", confirm: true });
    });

    it("Connect waits for the owner's tick", () => {
      render(<Harness screen="gs-current" />);
      expect(screen.getByText(WA_G2.current.none)).toBeTruthy();
      const connectButton = screen.getByRole("button", {
        name: WA_G2.current.action,
      }) as HTMLButtonElement;
      expect(connectButton.disabled).toBe(true);
      fireEvent.click(screen.getByTestId("wa-setup-gs-confirm"));
      expect(connectButton.disabled).toBe(false);
    });

    it("says so when Gupshup won't list them", () => {
      others = null;
      render(<Harness screen="gs-current" />);
      expect(screen.getByText(WA_G2.current.unknown)).toBeTruthy();
      expect(screen.getByText(WA_G2.current.blockedUnknown)).toBeTruthy();
    });

    it("Ally's webhook added: on to the checklist", async () => {
      connect.mockReturnValueOnce(ok({ setup: {}, mode: "api", callbackUrl: null }));
      render(<Harness screen="gs-current" initial={{ confirmed: true }} />);
      fireEvent.click(screen.getByRole("button", { name: WA_G2.current.action }));
      await flush();
      expect(connect).toHaveBeenCalledWith({ id: "bot-1", otherSystemOff: true });
      expect(go).toHaveBeenCalledWith("checklist");
    });

    it("Gupshup won't take it: the address to paste, with its warning", async () => {
      connect.mockReturnValueOnce(
        ok({ setup: {}, mode: "manual", callbackUrl: "https://api.example.test/hook/KEY" }),
      );
      render(<Harness screen="gs-current" initial={{ confirmed: true }} />);
      fireEvent.click(screen.getByRole("button", { name: WA_G2.current.action }));
      await flush();
      expect(go).toHaveBeenCalledWith("gs-paste");
      expect(draftNow().callbackUrl).toBe("https://api.example.test/hook/KEY");
    });
  });

  it("the paste screen shows the address and that it's private", () => {
    render(
      <Harness screen="gs-paste" initial={{ callbackUrl: "https://api.example.test/hook/KEY" }} />,
    );
    expect(screen.getByText("https://api.example.test/hook/KEY")).toBeTruthy();
    expect(screen.getByText(WA_G2.paste.private)).toBeTruthy();
  });
});

describe("resuming an own-Gupshup setup", () => {
  const base = { status: "waiting", route: "gupshup_own", screen: "gs-key" };
  it("starts its questions again until checked, then carries on", () => {
    expect(resumeScreen({ ...base, gupshupOwn: { checked: false } } as never)).toBe("gs-app");
    expect(
      resumeScreen({ ...base, gupshupOwn: { checked: true, subscribeMode: null } } as never),
    ).toBe("gs-current");
    expect(
      resumeScreen({ ...base, gupshupOwn: { checked: true, subscribeMode: "manual" } } as never),
    ).toBe("gs-current");
    expect(
      resumeScreen({ ...base, gupshupOwn: { checked: true, subscribeMode: "api" } } as never),
    ).toBe("checklist");
  });
});

describe("the Customer Secret warning", () => {
  const now = new Date("2026-12-04T10:00:00Z");
  it("says nothing until 14 days before, then the date, then that it has expired", () => {
    expect(gupshupSecretWarning(null, now)).toBeNull();
    expect(gupshupSecretWarning("2027-01-30T23:59:59Z", now)).toBeNull();
    expect(gupshupSecretWarning("2026-12-14T23:59:59Z", now)).toMatch(/expires on 14 Dec 2026/);
    expect(gupshupSecretWarning("2026-12-01T23:59:59Z", now)).toBe(WA_G2.replace.expired);
  });
});

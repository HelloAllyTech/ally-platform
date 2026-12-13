import React from "react";

import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@constants";

import { SAFETY_PRIVACY_COPY as C } from "../copy/safetyPrivacy";
import { HumanContactField } from "../safety/SafetyFields";

/**
 * RX1 H3 / E1 (te1 N9 "the phone is asked for twice"): the helpline number from setup and the
 * "How people reach a person" phone are one field. It opens on the helpline's number, and saving
 * it is what crisis replies give (ally-be writes both).
 */
describe("How people reach a person: one phone", () => {
  it("opens on the helpline number setup saved", () => {
    render(
      <HumanContactField
        value={{}}
        helpline="+91 20 4860 2525, iCall 9152987821"
        disabled={false}
        save={vi.fn()}
      />,
    );
    expect((screen.getByLabelText(C.contact.phone) as HTMLInputElement).value).toBe(
      "+91 20 4860 2525",
    );
    expect(screen.getByText(C.contact.phoneHint)).toBeInTheDocument();
  });

  it("saving it sends the phone, so the server writes the helpline too", async () => {
    const save = vi.fn().mockResolvedValue(null);
    render(
      <HumanContactField value={{}} helpline="+91 20 4860 2525" disabled={false} save={save} />,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: C.contact.save }));
    });
    expect(save).toHaveBeenCalledWith({ humanContact: { phone: "+91 20 4860 2525" } });
  });

  it("the contact's own phone wins over the helpline's", () => {
    render(
      <HumanContactField
        value={{ phone: "0731-4091122" }}
        helpline="+91 20 4860 2525"
        disabled={false}
        save={vi.fn()}
      />,
    );
    expect((screen.getByLabelText(C.contact.phone) as HTMLInputElement).value).toBe("0731-4091122");
  });
});

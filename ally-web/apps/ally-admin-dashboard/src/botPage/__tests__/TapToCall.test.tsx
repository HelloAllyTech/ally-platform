import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { en } from "../copy/en";
import { hi } from "../copy/hi";
import { CrisisInfo } from "../screens/Access";

/** FIX-14DEC 3 (UI6): every number in the crisis box dials on a phone; the words don't change. */
describe("crisis numbers are tap-to-call", () => {
  it("links each number in the bot's own line, keeping the sentence word for word", () => {
    render(
      <CrisisInfo
        copy={en}
        crisis={{ numbers: "112, Tele-MANAS 14416, +91 731 409 3300" } as never}
        invited={false}
      />,
    );
    const line = screen.getByTestId("bp-crisis-numbers");
    expect(line.textContent).toBe("You can call 112, Tele-MANAS 14416, +91 731 409 3300.");
    const hrefs = [...line.querySelectorAll("a")].map(a => a.getAttribute("href"));
    expect(hrefs).toEqual(["tel:112", "tel:14416", "tel:+917314093300"]);
  });

  it("links 112 in the general line too, in Hindi as in English", () => {
    for (const copy of [en, hi]) {
      const { unmount } = render(<CrisisInfo copy={copy} invited={false} full />);
      const line = screen.getByTestId("bp-crisis-emergency");
      expect(line.textContent).toBe(copy.crisis.emergency);
      expect(line.querySelector("a")?.getAttribute("href")).toBe("tel:112");
      unmount();
    }
  });
});

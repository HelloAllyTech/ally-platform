import { describe, expect, it } from "vitest";

import { en } from "@constants";
import type { TemplateCard } from "@types";

import { welcomeSetUp } from "../TemplateWelcome";

const card = (pack: string | null): TemplateCard => ({
  id: "helpline",
  group: "support" as TemplateCard["group"],
  name: "Helpline",
  one_liner: "",
  for: "",
  icon: "",
  purpose: "",
  pack,
  hand_over: false,
  memory: false,
  lists: [{ key: "callback_requests", name: "Callback requests", optional: false, has: true }],
  setup: [],
  checkups: 8,
  suggested: false,
});

/** FX15 B-C14: "the Mental health safety safety pack", and "try it on the right" beside a left Preview. */
describe("The template welcome", () => {
  it.each(["Mental health safety", "Facts only", "Care for young people"])(
    "names the %s pack once",
    pack => {
      const words = welcomeSetUp(card(pack));
      expect(words).toContain(pack);
      expect(words).not.toMatch(/safety safety|safety pack$/i);
    },
  );

  it("names no side of the screen: the layout differs at each width", () => {
    expect(en.assistantCopilot.welcome.ask).not.toMatch(/on the (right|left)|above|below/);
  });
});

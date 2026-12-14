import { describe, expect, it } from "vitest";

import { ROUTES } from "@constants";

import { getRouteMetaPaths, resolveRouteMeta } from "../routeMeta";

describe("resolveRouteMeta", () => {
  it("titles a list page and puts it under its section", () => {
    const meta = resolveRouteMeta(ROUTES.MANAGE_PROMPTS);
    expect(meta.title).toBe("Prompts");
    expect(meta.crumbs).toEqual([{ label: "AI & Languages" }, { label: "Prompts" }]);
    expect(meta.known).toBe(true);
  });

  it("links a detail page back to its list", () => {
    const meta = resolveRouteMeta(ROUTES.EDIT_SIMULATION(42));
    expect(meta.title).toBe("Edit roleplay");
    expect(meta.crumbs).toEqual([
      { label: "Create" },
      { label: "Roleplays", to: ROUTES.SIMULATION_STUDIO },
      { label: "Edit roleplay" },
    ]);
  });

  it("links a To-do task back to the list", () => {
    expect(resolveRouteMeta(ROUTES.STAFF_TODO_TASK("3f1c")).crumbs).toEqual([
      { label: "Product" },
      { label: "To-do", to: ROUTES.STAFF_TODO },
      { label: "Task" },
    ]);
  });

  it("matches static paths before :param ones", () => {
    expect(resolveRouteMeta(ROUTES.BUILDER_SETTINGS).title).toBe("Settings");
    expect(resolveRouteMeta(ROUTES.BUILDER_SESSION("abc")).title).toBe("Session");
    expect(resolveRouteMeta(ROUTES.CHATBOT_NEW).title).toBe("Make a bot");
    expect(resolveRouteMeta("/assistants/bot-1").title).toBe("Good bot");
  });

  it("titles Good Bots admin and each of its sections", () => {
    expect(resolveRouteMeta(ROUTES.ASSISTANTS_ADMIN).title).toBe("Good Bots admin");
    expect(resolveRouteMeta(`${ROUTES.ASSISTANTS_ADMIN}/pricing`).title).toBe("Good Bots admin");
    expect(resolveRouteMeta(`${ROUTES.ASSISTANTS_ADMIN}/pricing`).known).toBe(true);
  });

  it("titles the Handbook and puts it under Product", () => {
    const meta = resolveRouteMeta(ROUTES.HANDBOOK);
    expect(meta.title).toBe("Handbook");
    expect(meta.crumbs).toEqual([{ label: "Product" }, { label: "Handbook" }]);
    expect(meta.known).toBe(true);
  });

  it("tolerates a trailing slash", () => {
    expect(resolveRouteMeta("/analytics/").title).toBe("Analytics");
  });

  it("titles the Analytics page's drift tab as Conversation Drift", () => {
    expect(resolveRouteMeta(ROUTES.ANALYTICS, "?tab=priority").title).toBe("Analytics");
    const drift = resolveRouteMeta(ROUTES.ANALYTICS, "?tab=drift");
    expect(drift.title).toBe("Conversation Drift");
    expect(drift.crumbs[0].label).toBe("Insights");
  });

  it("marks the good bot pages full-bleed, and nothing else", () => {
    expect(resolveRouteMeta(ROUTES.WHATSAPP_BOT).fullBleed).toBe(true);
    expect(resolveRouteMeta(ROUTES.CHATBOT_NEW_SESSION("d1")).fullBleed).toBe(true);
    expect(resolveRouteMeta(ROUTES.BLOG).fullBleed).toBe(false);
  });

  // Every page drawn inside the RoadmapFrame must be known and full-bleed here, or the shell pads it
  // and the Roadmap's top menu jumps when you switch tabs. The route's own `fullBleed` prop is not
  // what the shell reads.
  it.each([
    ROUTES.ROADMAP,
    ROUTES.ROADMAP_DRAFTS,
    ROUTES.ROADMAP_VOTING,
    ROUTES.ROADMAP_NEW_IDEA,
    ROUTES.ROADMAP_IDEA("OPP-1"),
    ROUTES.ROADMAP_BUGS,
    ROUTES.ROADMAP_SETTINGS,
    ROUTES.ROADMAP_AGENT,
    ROUTES.ROADMAP_MEASURES,
    ROUTES.PRODUCT_UPDATES,
  ])("draws the Roadmap page %s edge to edge, with no breadcrumb", path => {
    const meta = resolveRouteMeta(path);
    expect(meta.known).toBe(true);
    expect(meta.fullBleed).toBe(true);
  });

  it.each([
    `${ROUTES.PRODUCT_HUB}/roadmap/OPP-0999`,
    `${ROUTES.PRODUCT_HUB}/roadmap/OPP-0999/prd`,
    `${ROUTES.PRODUCT_HUB}/roadmap/OPP-0999/documents/problem_evidence`,
  ])("draws the Product Hub page %s edge to edge, titled Product Hub", path => {
    const meta = resolveRouteMeta(path);
    expect(meta.known).toBe(true);
    expect(meta.fullBleed).toBe(true);
    expect(meta.title).toBe("Product Hub");
  });

  it("reports an unknown URL as not known, with a 404 title", () => {
    const meta = resolveRouteMeta("/nope/never");
    expect(meta.known).toBe(false);
    expect(meta.title).toBe("Page not found");
  });

  it("has no duplicate paths", () => {
    const paths = getRouteMetaPaths();
    expect(new Set(paths).size).toBe(paths.length);
  });
});

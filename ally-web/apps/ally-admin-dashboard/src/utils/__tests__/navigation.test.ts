import { describe, it, expect } from "vitest";

import { NavigationItem } from "@components/types";
import { ROUTES, SIDEBAR_ITEMS, Permissions, FeatureToggleKey, OrgToggle } from "@constants";

import {
  NAV_SECTION_IDS,
  applySavedOrder,
  deriveNavigationItems,
  flattenNavSections,
  groupNavigationItems,
  isNavItemActive,
  sidebarItemsToShow,
} from "../navigation";

describe("applySavedOrder", () => {
  const items: NavigationItem[] = [
    { id: "a", label: "A", path: "/a" },
    { id: "b", label: "B", path: "/b" },
    { id: "c", label: "C", path: "/c" },
  ];

  it("returns items unchanged when there is no saved order", () => {
    expect(applySavedOrder(items)).toEqual(items);
    expect(applySavedOrder(items, [])).toEqual(items);
  });

  it("reorders items to follow the saved order", () => {
    expect(applySavedOrder(items, ["c", "a", "b"]).map(i => i.id)).toEqual(["c", "a", "b"]);
  });

  it("appends visible items missing from the saved order, in original relative order", () => {
    expect(applySavedOrder(items, ["c"]).map(i => i.id)).toEqual(["c", "a", "b"]);
  });

  it("ignores stale/unknown ids in the saved order without hiding any tab", () => {
    expect(applySavedOrder(items, ["zzz", "b", "ghost"]).map(i => i.id)).toEqual(["b", "a", "c"]);
  });

  it("reads the retired product-roadmap id as Roadmap, in the slot the old board held", () => {
    const withRoadmap: NavigationItem[] = [
      { id: "analytics", label: "Analytics", path: "/analytics" },
      { id: SIDEBAR_ITEMS.ROADMAP_V2, label: "Roadmap", path: "/roadmap" },
      { id: "settings", label: "Settings", path: "/settings" },
    ];
    // Saved before Roadmap v2: the old id first. Roadmap must lead, not fall to the bottom.
    expect(
      applySavedOrder(withRoadmap, ["product-roadmap", "analytics", "settings"]).map(i => i.id),
    ).toEqual([SIDEBAR_ITEMS.ROADMAP_V2, "analytics", "settings"]);
  });

  it("puts Learning first when an order was saved before it existed", () => {
    const withLearning: NavigationItem[] = [
      { id: "analytics", label: "Analytics", path: "/analytics" },
      { id: SIDEBAR_ITEMS.LEARNING, label: "Learning", path: "/learning" },
      { id: "settings", label: "Settings", path: "/settings" },
    ];
    expect(applySavedOrder(withLearning, ["settings", "analytics"]).map(i => i.id)).toEqual([
      SIDEBAR_ITEMS.LEARNING,
      "settings",
      "analytics",
    ]);
    // Once the person has placed it, their order stands.
    expect(
      applySavedOrder(withLearning, ["settings", SIDEBAR_ITEMS.LEARNING, "analytics"]).map(
        i => i.id,
      ),
    ).toEqual(["settings", SIDEBAR_ITEMS.LEARNING, "analytics"]);
  });

  it("puts Roadmap first when the saved order has neither the old id nor the new one", () => {
    const withRoadmap: NavigationItem[] = [
      { id: "analytics", label: "Analytics", path: "/analytics" },
      { id: "settings", label: "Settings", path: "/settings" },
      { id: SIDEBAR_ITEMS.ROADMAP_V2, label: "Roadmap", path: "/roadmap" },
    ];
    expect(applySavedOrder(withRoadmap, ["settings", "analytics"]).map(i => i.id)).toEqual([
      SIDEBAR_ITEMS.ROADMAP_V2,
      "settings",
      "analytics",
    ]);
  });

  it("does not repeat Roadmap when both the legacy and the current id are saved", () => {
    const withRoadmap: NavigationItem[] = [
      { id: "analytics", label: "Analytics", path: "/analytics" },
      { id: SIDEBAR_ITEMS.ROADMAP_V2, label: "Roadmap", path: "/roadmap" },
    ];
    expect(
      applySavedOrder(withRoadmap, ["product-roadmap", "analytics", SIDEBAR_ITEMS.ROADMAP_V2]).map(
        i => i.id,
      ),
    ).toEqual([SIDEBAR_ITEMS.ROADMAP_V2, "analytics"]);
  });
});

// Every key the feature-toggle-gated tier maps to (see buildSidebarItemFeatureKeyMap).
const ALL_FEATURE_GATED_KEYS = [
  FeatureToggleKey.CHARACTER_LIBRARY,
  FeatureToggleKey.MANAGE_STT_CONFIGS,
  FeatureToggleKey.MANAGE_LLM_MODEL_CATALOG,
  FeatureToggleKey.MANAGE_COSTS,
  FeatureToggleKey.MANAGE_GUARDRAILS,
  FeatureToggleKey.MANAGE_TOOLTIPS,
  FeatureToggleKey.USER_BADGES,
  FeatureToggleKey.AGENT_TEST_CASES,
  FeatureToggleKey.SETTINGS,
  FeatureToggleKey.LOGS,
  FeatureToggleKey.EMAIL_LOGS,
  FeatureToggleKey.WHATSAPP_BOT,
  FeatureToggleKey.BUG_HUNTER_V2_VERDICTS,
  FeatureToggleKey.ANALYTICS,
  FeatureToggleKey.COMPETENCIES,
  FeatureToggleKey.AI_LAB,
  FeatureToggleKey.ROLEPLAY_SESSION_LOGS,
  FeatureToggleKey.MANAGE_SCENARIO_LANGUAGES,
];

// The per-tab toggles ally-be grants every platform admin by default
// (`defaultEnabled`), as `/users/me/feature-toggles` returns them.
const DEFAULT_TAB_KEYS = [
  FeatureToggleKey.EVENTS,
  FeatureToggleKey.SCENARIO_VOICES,
  FeatureToggleKey.PROMPTS,
  FeatureToggleKey.TRANSLATIONS,
  FeatureToggleKey.BLOG,
  FeatureToggleKey.PRODUCT_UPDATES,
  FeatureToggleKey.PRODUCT_ROADMAP,
  FeatureToggleKey.USERS,
];

describe("deriveNavigationItems", () => {
  it("returns no items when permissions/features are missing/empty", () => {
    expect(
      deriveNavigationItems({ permissions: undefined, features: undefined, savedOrder: undefined }),
    ).toEqual([]);
    expect(deriveNavigationItems({ permissions: [], features: [], savedOrder: undefined })).toEqual(
      [],
    );
  });

  it("shows Roadmap for a user holding only VIEW_PRODUCT_ROADMAP once the Roadmap role resolves", () => {
    // Deliberately permission-gated rather than feature-toggle-gated, because viewing and
    // voting are meant to reach a wider group than the manage surface. If someone moves the
    // tab into buildSidebarItemFeatureKeyMap, this fails.
    const result = deriveNavigationItems({
      permissions: [Permissions.VIEW_PRODUCT_ROADMAP],
      features: DEFAULT_TAB_KEYS,
      savedOrder: undefined,
      roadmapV2: true,
    });
    expect(result.map(i => i.id)).toEqual([
      SIDEBAR_ITEMS.ROADMAP_V2,
      SIDEBAR_ITEMS.USER_INTERVIEWS,
    ]);
    expect(result[0].path).toBe(ROUTES.ROADMAP);
  });

  it("hides Roadmap from a holder of every feature toggle who lacks the permission", () => {
    // Feature toggles alone must not unlock it — the permission grant is what does.
    const result = deriveNavigationItems({
      permissions: [],
      features: ALL_FEATURE_GATED_KEYS,
      savedOrder: undefined,
      roadmapV2: true,
    });
    expect(result.map(i => i.id)).not.toContain(SIDEBAR_ITEMS.ROADMAP_V2);
  });

  it("no longer lists Product updates in the sidebar: it is a tab of the Roadmap's top menu", () => {
    const result = deriveNavigationItems({
      permissions: [Permissions.EDIT_BLOG, Permissions.VIEW_BLOGS],
      features: DEFAULT_TAB_KEYS,
      savedOrder: undefined,
    });
    expect(result.map(i => i.id)).toEqual([SIDEBAR_ITEMS.BLOG]);
  });

  it("keeps Product updates out of the sidebar whatever the permissions or toggles", () => {
    expect(
      deriveNavigationItems({
        permissions: [Permissions.VIEW_BLOGS],
        features: ALL_FEATURE_GATED_KEYS,
        savedOrder: undefined,
      }).map(i => i.id),
    ).not.toContain(SIDEBAR_ITEMS.PRODUCT_UPDATES);
    expect(
      deriveNavigationItems({ permissions: [], features: [], savedOrder: undefined }).map(
        i => i.id,
      ),
    ).not.toContain(SIDEBAR_ITEMS.PRODUCT_UPDATES);
  });

  it("filters permission-gated items to those the user can access", () => {
    const result = deriveNavigationItems({
      permissions: [Permissions.EDIT_EVENT],
      features: DEFAULT_TAB_KEYS,
      savedOrder: undefined,
    });
    expect(result.map(i => i.id)).toEqual([SIDEBAR_ITEMS.EVENTS]);
    expect(result[0].path).toBe(ROUTES.MANAGE_EVENTS);
  });

  it("resolves Simulation Studio as the first tab for a user with EDIT_SCENARIO and the content toggle", () => {
    const result = deriveNavigationItems({
      permissions: [Permissions.EDIT_SCENARIO],
      features: [FeatureToggleKey.CONTENT_MANAGEMENT],
      savedOrder: undefined,
    });
    expect(result[0].id).toBe(SIDEBAR_ITEMS.SIMULATION_STUDIO);
    expect(result[0].path).toBe(ROUTES.SIMULATION_STUDIO);
  });

  // Both halves are required: the tab is not in buildSidebarItemFeatureKeyMap
  // (which would make it feature-ONLY and drop the permission), so a missing
  // toggle and a missing permission each hide it on their own.
  it("hides Simulation Studio when EDIT_SCENARIO is held but the content toggle is off", () => {
    const result = deriveNavigationItems({
      permissions: [Permissions.EDIT_SCENARIO],
      features: [],
      savedOrder: undefined,
    });
    expect(result.map(i => i.id)).not.toContain(SIDEBAR_ITEMS.SIMULATION_STUDIO);
  });

  it("hides Simulation Studio when the content toggle is on but EDIT_SCENARIO is missing", () => {
    const result = deriveNavigationItems({
      permissions: [Permissions.VIEW_USERS],
      features: [FeatureToggleKey.CONTENT_MANAGEMENT],
      savedOrder: undefined,
    });
    expect(result.map(i => i.id)).not.toContain(SIDEBAR_ITEMS.SIMULATION_STUDIO);
  });

  it("treats USERS as accessible with either EDIT_USER or VIEW_USERS", () => {
    expect(
      deriveNavigationItems({
        permissions: [Permissions.VIEW_USERS],
        features: DEFAULT_TAB_KEYS,
        savedOrder: undefined,
      }).map(i => i.id),
    ).toContain(SIDEBAR_ITEMS.USERS);
  });

  it("shows only the tabs whose feature toggle is held, independent of permissions", () => {
    const result = deriveNavigationItems({
      permissions: [],
      features: [FeatureToggleKey.ANALYTICS, FeatureToggleKey.COMPETENCIES],
      savedOrder: undefined,
    });
    const ids = result.map(i => i.id);
    expect(ids).toContain(SIDEBAR_ITEMS.ANALYTICS);
    expect(ids).toContain(SIDEBAR_ITEMS.COMPETENCIES);
    // Every other feature-gated tab stays hidden — only the two held keys unlock.
    expect(ids).not.toContain(SIDEBAR_ITEMS.AI_LAB);
    expect(ids).not.toContain(SIDEBAR_ITEMS.SETTINGS);
    expect(ids).not.toContain(SIDEBAR_ITEMS.CHARACTER_LIBRARY);
  });

  it("shows every feature-gated tab to a holder of every key", () => {
    const result = deriveNavigationItems({
      permissions: [Permissions.EDIT_SCENARIO],
      features: ALL_FEATURE_GATED_KEYS,
      savedOrder: undefined,
    });
    const ids = result.map(i => i.id);
    expect(ids).toContain(SIDEBAR_ITEMS.SETTINGS);
    expect(ids).toContain(SIDEBAR_ITEMS.LOGS);
    expect(ids).toContain(SIDEBAR_ITEMS.AGENT_TEST_CASES);
    expect(ids).toContain(SIDEBAR_ITEMS.CHARACTER_LIBRARY);
    expect(ids).toContain(SIDEBAR_ITEMS.MANAGE_GUARDRAILS);
    expect(ids).toContain(SIDEBAR_ITEMS.TOOLTIPS);
    expect(ids).toContain(SIDEBAR_ITEMS.USER_BADGES);
    expect(ids).toContain(SIDEBAR_ITEMS.ANALYTICS);
    expect(ids).toContain(SIDEBAR_ITEMS.SCENARIO_LANGUAGES);
    expect(ids).toContain(SIDEBAR_ITEMS.WHATSAPP_BOT);
    expect(ids).toContain(SIDEBAR_ITEMS.BUG_HUNTER_V2);
  });

  // The cost screens (Models, Costs, Plans, Credits) are sections of Assistants admin now: the
  // costs toggle alone opens the tab, and without any grant the tab is gone.
  it("shows one Good Bots admin item, not the old Models, Costs, Plans and Credits items", () => {
    // Permission-gated items need a loaded permission list, so give the staff member one.
    const withCosts = deriveNavigationItems({
      permissions: [Permissions.VIEW_USERS],
      features: [FeatureToggleKey.MANAGE_LLM_MODEL_CATALOG, FeatureToggleKey.MANAGE_COSTS],
      savedOrder: undefined,
    });
    const costIds = withCosts.map(i => i.id);
    expect(costIds).toContain(SIDEBAR_ITEMS.ASSISTANTS_ADMIN);
    expect(costIds.filter(id => id.startsWith("billing-"))).toEqual([]);
    expect(withCosts.find(i => i.id === SIDEBAR_ITEMS.ASSISTANTS_ADMIN)?.path).toBe(
      ROUTES.ASSISTANTS_ADMIN,
    );

    const ids = deriveNavigationItems({
      permissions: [Permissions.EDIT_SCENARIO, Permissions.VIEW_USERS],
      features: ALL_FEATURE_GATED_KEYS.filter(key => key !== FeatureToggleKey.MANAGE_COSTS),
      savedOrder: undefined,
    }).map(i => i.id);
    expect(ids).not.toContain(SIDEBAR_ITEMS.ASSISTANTS_ADMIN);
  });

  describe("Learning", () => {
    const ids = (features: string[], permissions: string[] = [Permissions.VIEW_USERS]) =>
      deriveNavigationItems({ permissions, features, savedOrder: undefined }).map(i => i.id);

    it("shows with the learning_hub switch and at least one of its screens", () => {
      expect(ids([FeatureToggleKey.LEARNING_HUB, FeatureToggleKey.COMPETENCIES])).toContain(
        SIDEBAR_ITEMS.LEARNING,
      );
    });

    it("stays hidden without the switch, leaving the sidebar as it was", () => {
      const without = ids([FeatureToggleKey.COMPETENCIES]);
      expect(without).not.toContain(SIDEBAR_ITEMS.LEARNING);
      expect(without).toContain(SIDEBAR_ITEMS.COMPETENCIES);
    });

    it("stays hidden when none of its screens is visible, since it would open on nothing", () => {
      expect(ids([FeatureToggleKey.LEARNING_HUB, FeatureToggleKey.SETTINGS])).not.toContain(
        SIDEBAR_ITEMS.LEARNING,
      );
    });

    it("keeps every learning screen's own item in the list Ally Learning reads its access from", () => {
      const on = ids([FeatureToggleKey.LEARNING_HUB, FeatureToggleKey.COMPETENCIES]);
      expect(on).toEqual(
        expect.arrayContaining([SIDEBAR_ITEMS.LEARNING, SIDEBAR_ITEMS.COMPETENCIES]),
      );
    });
  });

  describe("sidebarItemsToShow", () => {
    const items = (features: string[]) =>
      deriveNavigationItems({
        permissions: [Permissions.VIEW_USERS],
        features,
        savedOrder: undefined,
      });

    it("draws Ally Learning in place of the screens it holds", () => {
      const shown = sidebarItemsToShow(
        items([
          FeatureToggleKey.LEARNING_HUB,
          FeatureToggleKey.COMPETENCIES,
          FeatureToggleKey.ROLEPLAY_SESSION_LOGS,
          FeatureToggleKey.SETTINGS,
        ]),
      ).map(i => i.id);
      expect(shown).toContain(SIDEBAR_ITEMS.LEARNING);
      expect(shown).not.toContain(SIDEBAR_ITEMS.COMPETENCIES);
      expect(shown).not.toContain(SIDEBAR_ITEMS.ROLEPLAY_SESSION_LOGS);
      expect(shown).toContain(SIDEBAR_ITEMS.SETTINGS);
    });

    it("leaves the sidebar untouched for someone without Ally Learning", () => {
      const all = items([FeatureToggleKey.COMPETENCIES, FeatureToggleKey.ROLEPLAY_SESSION_LOGS]);
      expect(sidebarItemsToShow(all)).toEqual(all);
    });

    it("never draws Good Bots, though the item is still derived for routing", () => {
      const all = items([FeatureToggleKey.WHATSAPP_BOT, FeatureToggleKey.SETTINGS]);
      expect(all.map(i => i.id)).toContain(SIDEBAR_ITEMS.WHATSAPP_BOT);
      expect(sidebarItemsToShow(all).map(i => i.id)).not.toContain(SIDEBAR_ITEMS.WHATSAPP_BOT);
    });
  });

  describe("org-toggle tier (a tenant's own admins)", () => {
    it("shows Characters when the org has it on and the user holds the view permission", () => {
      const result = deriveNavigationItems({
        permissions: [Permissions.EDIT_SCENARIO, Permissions.VIEW_CHARACTER_LIBRARY],
        features: [],
        savedOrder: undefined,
        orgToggles: { [OrgToggle.CHARACTER_LIBRARY]: true },
      });
      expect(result.map(i => i.id)).toContain(SIDEBAR_ITEMS.CHARACTER_LIBRARY);
    });

    it("hides Characters when the org has it on but the user lacks the permission", () => {
      const result = deriveNavigationItems({
        permissions: [Permissions.EDIT_SCENARIO],
        features: [],
        savedOrder: undefined,
        orgToggles: { [OrgToggle.CHARACTER_LIBRARY]: true },
      });
      expect(result.map(i => i.id)).not.toContain(SIDEBAR_ITEMS.CHARACTER_LIBRARY);
    });

    it("hides Characters when the user holds the permission but the org toggle is off", () => {
      const result = deriveNavigationItems({
        permissions: [Permissions.EDIT_SCENARIO, Permissions.VIEW_CHARACTER_LIBRARY],
        features: [],
        savedOrder: undefined,
        orgToggles: { [OrgToggle.CHARACTER_LIBRARY]: false },
      });
      expect(result.map(i => i.id)).not.toContain(SIDEBAR_ITEMS.CHARACTER_LIBRARY);
    });

    it("does not leak the org toggle to other feature-gated tabs", () => {
      const result = deriveNavigationItems({
        permissions: [Permissions.EDIT_SCENARIO, Permissions.VIEW_CHARACTER_LIBRARY],
        features: [],
        savedOrder: undefined,
        orgToggles: { [OrgToggle.CHARACTER_LIBRARY]: true },
      });
      const ids = result.map(i => i.id);
      expect(ids).not.toContain(SIDEBAR_ITEMS.SETTINGS);
      expect(ids).not.toContain(SIDEBAR_ITEMS.USER_BADGES);
      expect(ids).not.toContain(SIDEBAR_ITEMS.AI_LAB);
    });
  });

  it("hides every feature-gated tab from a regular admin even when they hold every permission", () => {
    const result = deriveNavigationItems({
      permissions: [
        Permissions.EDIT_CHARACTER_LIBRARY,
        Permissions.EDIT_SCENARIO_LANGUAGE,
        Permissions.EDIT_GUARDRAIL,
        Permissions.VIEW_TOOLTIPS,
        Permissions.VIEW_ADMIN_BADGE,
      ],
      features: [],
      savedOrder: undefined,
    });
    const ids = result.map(i => i.id);
    expect(ids).not.toContain(SIDEBAR_ITEMS.CHARACTER_LIBRARY);
    expect(ids).not.toContain(SIDEBAR_ITEMS.SCENARIO_LANGUAGES);
    expect(ids).not.toContain(SIDEBAR_ITEMS.MANAGE_GUARDRAILS);
    expect(ids).not.toContain(SIDEBAR_ITEMS.TOOLTIPS);
    expect(ids).not.toContain(SIDEBAR_ITEMS.USER_BADGES);
    expect(ids).not.toContain(SIDEBAR_ITEMS.WHATSAPP_BOT);
  });

  it("applies the user's saved order so their chosen tab is first", () => {
    const result = deriveNavigationItems({
      permissions: [Permissions.EDIT_SCENARIO, Permissions.EDIT_EVENT],
      features: DEFAULT_TAB_KEYS,
      savedOrder: [SIDEBAR_ITEMS.EVENTS],
    });
    expect(result[0].id).toBe(SIDEBAR_ITEMS.EVENTS);
  });

  it("never surfaces feature-gated items for a non-holder, even via a stale saved order", () => {
    const result = deriveNavigationItems({
      permissions: [Permissions.EDIT_EVENT],
      features: DEFAULT_TAB_KEYS,
      savedOrder: [SIDEBAR_ITEMS.ANALYTICS, SIDEBAR_ITEMS.SETTINGS, SIDEBAR_ITEMS.EVENTS],
    });
    expect(result.map(i => i.id)).toEqual([SIDEBAR_ITEMS.EVENTS]);
  });

  it("shows Debriefs to a clinical advisor with only review:admin:debriefs and the advisor's toggle", () => {
    const ids = deriveNavigationItems({
      permissions: [Permissions.REVIEW_DEBRIEFS],
      features: [FeatureToggleKey.DEBRIEF_CLINICAL_SIGN_OFF],
      savedOrder: undefined,
    }).map(item => item.id);
    expect(ids).toEqual([SIDEBAR_ITEMS.DEBRIEFS]);
  });

  it("shows Debriefs to the Ally team and the owner with the Analytics toggle, never without a console permission", () => {
    for (const perm of [Permissions.SYSTEM_ACCESS, Permissions.MANAGE_DEBRIEF_SETTINGS]) {
      const ids = deriveNavigationItems({
        permissions: [perm],
        features: [FeatureToggleKey.ANALYTICS],
        savedOrder: undefined,
      }).map(item => item.id);
      expect(ids).toContain(SIDEBAR_ITEMS.DEBRIEFS);
    }
    const ids = deriveNavigationItems({
      permissions: ["view:admin:analytics"],
      features: [FeatureToggleKey.ANALYTICS, FeatureToggleKey.DEBRIEF_CLINICAL_SIGN_OFF],
      savedOrder: undefined,
    }).map(item => item.id);
    expect(ids).not.toContain(SIDEBAR_ITEMS.DEBRIEFS);
  });

  it("shows Bug Hunter only to a holder of the bug_hunter_v2_verdicts toggle", () => {
    const withToggle = deriveNavigationItems({
      permissions: [],
      features: [FeatureToggleKey.BUG_HUNTER_V2_VERDICTS],
      savedOrder: undefined,
    });
    expect(withToggle.find(i => i.id === SIDEBAR_ITEMS.BUG_HUNTER_V2)?.path).toBe(
      ROUTES.BUG_HUNTER_V2,
    );
    // the old Bug Hunter's toggle no longer opens anything
    const oldToggle = deriveNavigationItems({
      permissions: [],
      features: [FeatureToggleKey.BUG_HUNTER],
      savedOrder: undefined,
    }).map(i => i.id);
    expect(oldToggle).not.toContain(SIDEBAR_ITEMS.BUG_HUNTER_V2);
  });

  // US-41: one Roadmap in the nav. The PM Agent is Suggested drafts and Builder is the Builder
  // agent tab, both inside Roadmap, so neither has a sidebar entry of its own, whatever the toggles.
  it("has no PM Agent or Builder entry of its own, for anyone", () => {
    const everything = deriveNavigationItems({
      permissions: Object.values(Permissions),
      features: Object.values(FeatureToggleKey),
      savedOrder: undefined,
      roadmapV2: true,
    }).map(i => i.id);
    expect(everything).not.toContain(SIDEBAR_ITEMS.PM_AGENT);
    expect(everything).not.toContain(SIDEBAR_ITEMS.BUILDER);
    // Every toggle includes the Product Hub's, which takes Roadmap's place (chunk 10a).
    expect(everything).toContain(SIDEBAR_ITEMS.PRODUCT_HUB);
  });

  describe("Product Hub menu switch (chunk 10a)", () => {
    const roadmapReader = {
      permissions: [Permissions.VIEW_PRODUCT_ROADMAP],
      roadmapV2: true,
    };
    const ids = (features: string[], savedOrder?: string[]) =>
      deriveNavigationItems({ ...roadmapReader, features, savedOrder }).map(i => i.id);

    it("leaves the menu exactly as it was without the Product Hub toggle", () => {
      const features = [...DEFAULT_TAB_KEYS, FeatureToggleKey.PRODUCT_ROADMAP];
      expect(ids(features)).toEqual([SIDEBAR_ITEMS.ROADMAP_V2, SIDEBAR_ITEMS.USER_INTERVIEWS]);
      const saved = [SIDEBAR_ITEMS.USER_INTERVIEWS, SIDEBAR_ITEMS.ROADMAP_V2];
      expect(ids(features, saved)).toEqual(saved);
    });

    it("shows the Hub in Roadmap's place to a holder of the toggle", () => {
      const features = [
        ...DEFAULT_TAB_KEYS,
        FeatureToggleKey.PRODUCT_ROADMAP,
        FeatureToggleKey.PRODUCT_HUB,
      ];
      // User Interviews is inside the Hub for its holders (chunk 10e), so it leaves the menu too.
      expect(ids(features)).toEqual([SIDEBAR_ITEMS.PRODUCT_HUB]);
      expect(
        ids(features, [
          SIDEBAR_ITEMS.USER_INTERVIEWS,
          SIDEBAR_ITEMS.ROADMAP_V2,
          SIDEBAR_ITEMS.PRODUCT_HUB,
        ]),
      ).toEqual([SIDEBAR_ITEMS.PRODUCT_HUB]);
      // An order saved under the retired Roadmap id, or without Roadmap at all, puts the Hub first.
      expect(ids(features, [SIDEBAR_ITEMS.USER_INTERVIEWS, "product-roadmap"])).toEqual([
        SIDEBAR_ITEMS.PRODUCT_HUB,
      ]);
      expect(ids(features, [SIDEBAR_ITEMS.USER_INTERVIEWS])[0]).toBe(SIDEBAR_ITEMS.PRODUCT_HUB);
    });

    it("keeps Roadmap where the Hub's holder could not open the Roadmap anyway", () => {
      // No Roadmap entry to replace: the Hub just shows where it always has.
      expect(
        deriveNavigationItems({
          permissions: [Permissions.VIEW_PRODUCT_ROADMAP],
          features: [FeatureToggleKey.PRODUCT_HUB],
          savedOrder: undefined,
        }).map(i => i.id),
      ).toEqual([SIDEBAR_ITEMS.PRODUCT_HUB]);
    });
  });

  it("shows Contacts only to a holder of the crm_contacts toggle", () => {
    const withToggle = deriveNavigationItems({
      permissions: [],
      features: [FeatureToggleKey.CRM_CONTACTS],
      savedOrder: undefined,
    });
    expect(withToggle.find(i => i.id === SIDEBAR_ITEMS.CRM_CONTACTS)?.path).toBe(
      ROUTES.CRM_CONTACTS,
    );
    const without = deriveNavigationItems({ permissions: [], features: [], savedOrder: undefined });
    expect(without.map(i => i.id)).not.toContain(SIDEBAR_ITEMS.CRM_CONTACTS);
  });

  it("shows To-do only to a holder of the staff_todo toggle, under Product", () => {
    const withToggle = deriveNavigationItems({
      permissions: [],
      features: [FeatureToggleKey.STAFF_TODO],
      savedOrder: undefined,
    });
    const item = withToggle.find(i => i.id === SIDEBAR_ITEMS.STAFF_TODO);
    expect(item?.path).toBe(ROUTES.STAFF_TODO);
    expect(item?.section).toBe("product");
    const without = deriveNavigationItems({ permissions: [], features: [], savedOrder: undefined });
    expect(without.map(i => i.id)).not.toContain(SIDEBAR_ITEMS.STAFF_TODO);
  });

  it("shows Handbook to a holder of the handbook toggle alone, and to no one else", () => {
    // The feature-key map is exclusive: the toggle is the whole rule, so no permission is needed.
    const withToggle = deriveNavigationItems({
      permissions: [],
      features: [FeatureToggleKey.HANDBOOK],
      savedOrder: undefined,
    });
    const item = withToggle.find(i => i.id === SIDEBAR_ITEMS.HANDBOOK);
    expect(item?.path).toBe(ROUTES.HANDBOOK);
    expect(item?.label).toBe("Handbook");
    expect(item?.section).toBe("product");

    // Every permission and every OTHER toggle still leaves it out: dark by default.
    const everythingElse = deriveNavigationItems({
      permissions: Object.values(Permissions),
      features: Object.values(FeatureToggleKey).filter(k => k !== FeatureToggleKey.HANDBOOK),
      savedOrder: undefined,
      roadmapV2: true,
    });
    expect(everythingElse.map(i => i.id)).not.toContain(SIDEBAR_ITEMS.HANDBOOK);
    const none = deriveNavigationItems({ permissions: [], features: [], savedOrder: undefined });
    expect(none.map(i => i.id)).not.toContain(SIDEBAR_ITEMS.HANDBOOK);
  });

  it("shows a Chatbots-only login (a custom login) just the Good Bots item", () => {
    // It holds the platform-admin role's permissions, which would otherwise surface every
    // permission-gated tab.
    const result = deriveNavigationItems({
      permissions: Object.values(Permissions),
      features: [FeatureToggleKey.WHATSAPP_BOT],
      savedOrder: undefined,
    });
    expect(result.map(i => [i.id, i.path, i.label])).toEqual([
      [SIDEBAR_ITEMS.WHATSAPP_BOT, ROUTES.WHATSAPP_BOT, "Good Bots"],
    ]);
  });

  it("adds Good Bots to everything else for a holder of Chatbots and other features", () => {
    const ids = deriveNavigationItems({
      permissions: Object.values(Permissions),
      features: [FeatureToggleKey.WHATSAPP_BOT, FeatureToggleKey.ANALYTICS],
      savedOrder: undefined,
    }).map(i => i.id);
    expect(ids).toContain(SIDEBAR_ITEMS.WHATSAPP_BOT);
    expect(ids).toContain(SIDEBAR_ITEMS.ANALYTICS);
  });

  // Assistants admin is Ally staff's one home for the Good Bots product. Any one of its sections'
  // grants opens the tab (costs toggle, safety-pack curator grant, system access); each section
  // re-checks its own grant inside the page. A tenant's own admin never sees it.
  describe("Good Bots admin (staff only)", () => {
    const ids = (permissions: Permissions[], features: string[]) =>
      deriveNavigationItems({ permissions, features, savedOrder: undefined }).map(i => i.id);

    it("links the staff route", () => {
      const result = deriveNavigationItems({
        permissions: [Permissions.SYSTEM_ACCESS],
        features: [FeatureToggleKey.WHATSAPP_BOT, FeatureToggleKey.ANALYTICS],
        savedOrder: undefined,
      });
      expect(result.find(i => i.id === SIDEBAR_ITEMS.ASSISTANTS_ADMIN)?.path).toBe(
        ROUTES.ASSISTANTS_ADMIN,
      );
    });

    it.each([
      ["the system grant", [Permissions.SYSTEM_ACCESS], [FeatureToggleKey.ANALYTICS]],
      ["the curator grant", [Permissions.MANAGE_SAFETY_PACKS], [FeatureToggleKey.ANALYTICS]],
      ["the costs toggle", [Permissions.VIEW_USERS], [FeatureToggleKey.MANAGE_COSTS]],
    ])("shows on %s alone, without the Chatbots toggle", (_label, permissions, features) => {
      expect(ids(permissions, features)).toContain(SIDEBAR_ITEMS.ASSISTANTS_ADMIN);
    });

    it("shows on the costs toggle before any permission has loaded", () => {
      expect(ids([], [FeatureToggleKey.MANAGE_COSTS])).toContain(SIDEBAR_ITEMS.ASSISTANTS_ADMIN);
    });

    it("is hidden without any of those grants, even for a Chatbots builder", () => {
      expect(ids([Permissions.EDIT_WHATSAPP_BOT], [FeatureToggleKey.WHATSAPP_BOT])).not.toContain(
        SIDEBAR_ITEMS.ASSISTANTS_ADMIN,
      );
    });

    it("never shows to a Chatbots-only login, even one holding every permission", () => {
      expect(ids(Object.values(Permissions), [FeatureToggleKey.WHATSAPP_BOT])).not.toContain(
        SIDEBAR_ITEMS.ASSISTANTS_ADMIN,
      );
    });
  });

  // Both halves are required, like Simulation Studio: Course Copilot is deliberately not in
  // buildSidebarItemFeatureKeyMap (which would make it feature-ONLY and drop the grant), so a
  // missing toggle and a missing permission each hide it on their own.
  describe("Course Copilot (toggle AND edit grant)", () => {
    it("shows Course Copilot, in the Create section, to a holder of both", () => {
      const result = deriveNavigationItems({
        permissions: [Permissions.EDIT_COURSE_COPILOT],
        features: [
          FeatureToggleKey.BUILDER,
          FeatureToggleKey.COURSE_COPILOT,
          FeatureToggleKey.CREATE_COURSES,
        ],
        savedOrder: undefined,
      });
      const ids = result.map(i => i.id);
      expect(ids).toContain(SIDEBAR_ITEMS.COURSE_COPILOT);
      expect(result.find(i => i.id === SIDEBAR_ITEMS.COURSE_COPILOT)?.section).toBe("create");
      expect(result.find(i => i.id === SIDEBAR_ITEMS.COURSE_COPILOT)?.path).toBe(
        ROUTES.COURSE_COPILOT,
      );
    });

    it("hides it when the toggle is on but the edit grant is missing", () => {
      const result = deriveNavigationItems({
        permissions: [Permissions.VIEW_COURSE_COPILOT],
        features: [FeatureToggleKey.COURSE_COPILOT],
        savedOrder: undefined,
      });
      expect(result.map(i => i.id)).not.toContain(SIDEBAR_ITEMS.COURSE_COPILOT);
    });

    it("hides it when courses are view-only for the admin (Create Courses off)", () => {
      const result = deriveNavigationItems({
        permissions: [Permissions.EDIT_COURSE_COPILOT],
        features: [FeatureToggleKey.COURSE_COPILOT],
        savedOrder: undefined,
      });
      expect(result.map(i => i.id)).not.toContain(SIDEBAR_ITEMS.COURSE_COPILOT);
    });

    it("hides it when the edit grant is held but the toggle is off", () => {
      const result = deriveNavigationItems({
        permissions: [Permissions.EDIT_COURSE_COPILOT],
        features: [],
        savedOrder: undefined,
      });
      expect(result.map(i => i.id)).not.toContain(SIDEBAR_ITEMS.COURSE_COPILOT);
    });
  });

  // The ally_guide toggle AND the view grant, as ally-be checks them. Deliberately not in
  // buildSidebarItemFeatureKeyMap, which would make the tab toggle-only and drop the permission.
  describe("Ally Console (toggle AND view grant)", () => {
    it("shows the Ally tab, pointing at the console, to a holder of both", () => {
      const result = deriveNavigationItems({
        permissions: [Permissions.VIEW_ALLY_GUIDE],
        features: [FeatureToggleKey.ALLY_GUIDE],
        savedOrder: undefined,
      });
      expect(result.find(i => i.id === SIDEBAR_ITEMS.ALLY_GUIDE)).toMatchObject({
        label: "Ally Console",
        path: ROUTES.ALLY_CONSOLE,
      });
    });

    it("hides it from an admin who holds the permission but not the toggle", () => {
      // Every platform admin carries the permission since the role collapse, so this is the case
      // that separates the Ally team from everyone else.
      const result = deriveNavigationItems({
        permissions: [Permissions.VIEW_ALLY_GUIDE, Permissions.EDIT_ALLY_GUIDE],
        features: [],
        savedOrder: undefined,
      });
      expect(result.map(i => i.id)).not.toContain(SIDEBAR_ITEMS.ALLY_GUIDE);
    });

    it("hides it from an admin who holds the toggle but not the view permission", () => {
      const result = deriveNavigationItems({
        permissions: [Permissions.EDIT_SCENARIO],
        features: [FeatureToggleKey.ALLY_GUIDE],
        savedOrder: undefined,
      });
      expect(result.map(i => i.id)).not.toContain(SIDEBAR_ITEMS.ALLY_GUIDE);
    });

    it("does not let the org-tab or transcripts toggles stand in for the console's", () => {
      const result = deriveNavigationItems({
        permissions: [Permissions.VIEW_ALLY_GUIDE, Permissions.REVIEW_ALLY_GUIDE_TRANSCRIPTS],
        features: [FeatureToggleKey.ALLY_GUIDE_ORG, FeatureToggleKey.ALLY_GUIDE_TRANSCRIPTS],
        savedOrder: undefined,
      });
      expect(result.map(i => i.id)).not.toContain(SIDEBAR_ITEMS.ALLY_GUIDE);
    });

    it("follows the admin's saved order like any other tab", () => {
      const result = deriveNavigationItems({
        permissions: [Permissions.VIEW_ALLY_GUIDE],
        features: [FeatureToggleKey.ALLY_GUIDE],
        savedOrder: [SIDEBAR_ITEMS.ALLY_GUIDE],
      });
      expect(result[0].id).toBe(SIDEBAR_ITEMS.ALLY_GUIDE);
    });
  });

  it("hides WhatsApp Bot from a user holding every permission but not the toggle", () => {
    // The corpus is what the bot tells mental healthcare workers, and the conversation log
    // holds their clinical questions beside their phone numbers — so a permission grant must
    // not be able to unlock it on its own.
    const result = deriveNavigationItems({
      permissions: Object.values(Permissions),
      features: [],
      savedOrder: undefined,
    });
    expect(result.map(i => i.id)).not.toContain(SIDEBAR_ITEMS.WHATSAPP_BOT);
  });

  // Tabs that used to be permission-only now also have a per-admin toggle: both
  // halves are required, like Simulation Studio.
  describe("per-tab toggles", () => {
    const TAB_CASES = [
      [SIDEBAR_ITEMS.EVENTS, Permissions.EDIT_EVENT, FeatureToggleKey.EVENTS],
      [
        SIDEBAR_ITEMS.SCENARIO_VOICES,
        Permissions.EDIT_SCENARIO_VOICE,
        FeatureToggleKey.SCENARIO_VOICES,
      ],
      [SIDEBAR_ITEMS.PROMPTS, Permissions.EDIT_PROMPT, FeatureToggleKey.PROMPTS],
      [
        SIDEBAR_ITEMS.TRANSLATIONS,
        Permissions.VIEW_I18N_TRANSLATIONS,
        FeatureToggleKey.TRANSLATIONS,
      ],
      [SIDEBAR_ITEMS.BLOG, Permissions.VIEW_BLOGS, FeatureToggleKey.BLOG],
      [SIDEBAR_ITEMS.USERS, Permissions.VIEW_USERS, FeatureToggleKey.USERS],
    ] as const;

    it.each(TAB_CASES)("%s needs its toggle as well as its permission", (tab, permission, key) => {
      const ids = (features: string[]) =>
        deriveNavigationItems({ permissions: [permission], features, savedOrder: undefined }).map(
          i => i.id,
        );
      expect(ids([key])).toContain(tab);
      expect(ids(DEFAULT_TAB_KEYS.filter(k => k !== key))).not.toContain(tab);
    });

    it("keeps Users for an Admin User Management holder with the Users toggle off", () => {
      // Every toggle, the Users one included, is edited from the Ally admins list inside it.
      const ids = deriveNavigationItems({
        permissions: [Permissions.VIEW_USERS],
        features: [FeatureToggleKey.ADMIN_USER_MANAGEMENT],
        savedOrder: undefined,
      }).map(i => i.id);
      expect(ids).toContain(SIDEBAR_ITEMS.USERS);
    });
  });
});

describe("sections", () => {
  const everything = () =>
    deriveNavigationItems({
      permissions: Object.values(Permissions),
      features: Object.values(FeatureToggleKey),
      savedOrder: undefined,
      orgToggles: {},
      roadmapV2: true,
    });

  it("gives every item a known section and lists sections in the agreed order", () => {
    const items = everything();
    items.forEach(item => expect(NAV_SECTION_IDS).toContain(item.section));
    const sections = groupNavigationItems(items);
    expect(sections.map(s => s.label)).toEqual([
      "Create",
      "People",
      "Insights",
      "AI & Languages",
      "Product",
      "Settings & Logs",
    ]);
  });

  it("puts each tab in the section the plan names", () => {
    const labelsOf = (id: string) =>
      groupNavigationItems(everything())
        .find(s => s.id === id)!
        .items.map(i => i.label);
    expect(labelsOf("create")).toEqual(
      expect.arrayContaining(["Roleplays", "Events", "Characters", "Blog"]),
    );
    expect(labelsOf("people")).toEqual([
      "Users",
      "Badges",
      "Debriefs",
      "Roleplay Logs",
      "Contacts",
    ]);
    expect(labelsOf("insights")).toEqual(["Analytics", "Conversation Drift"]);
    expect(labelsOf("ai-languages")).toEqual(
      expect.arrayContaining([
        "Prompts",
        "Speech Recognition",
        "Language Models",
        "Voices",
        "AI Tasks",
        "AI Lab",
      ]),
    );
    expect(labelsOf("product")).toEqual(
      expect.arrayContaining(["Product Hub", "Bug Hunter", "Ally Console"]),
    );
    expect(labelsOf("settings-logs")).toEqual(["Settings", "Logs", "Email logs"]);
  });

  it("lands a default user on Roleplays: the first section's first tab", () => {
    const items = deriveNavigationItems({
      permissions: Object.values(Permissions),
      features: Object.values(FeatureToggleKey).filter(k => k !== FeatureToggleKey.LEARNING_HUB),
      savedOrder: undefined,
      orgToggles: {},
      roadmapV2: true,
    });
    expect(items[0].id).toBe(SIDEBAR_ITEMS.SIMULATION_STUDIO);
  });

  it("lands someone with the learning_hub switch on Learning, the first tab of Create", () => {
    expect(everything()[0].id).toBe(SIDEBAR_ITEMS.LEARNING);
  });

  it("drops empty sections", () => {
    const items = deriveNavigationItems({
      permissions: [],
      features: [FeatureToggleKey.SETTINGS],
      savedOrder: undefined,
    });
    expect(groupNavigationItems(items).map(s => s.id)).toEqual(["settings-logs"]);
  });

  it("keeps a saved order inside each section and never hides a tab", () => {
    const base = everything();
    // Saved order interleaves sections and holds a stale id.
    const saved = [SIDEBAR_ITEMS.LOGS, "ghost", SIDEBAR_ITEMS.USER_BADGES, SIDEBAR_ITEMS.USERS];
    const items = deriveNavigationItems({
      permissions: Object.values(Permissions),
      features: Object.values(FeatureToggleKey),
      savedOrder: saved,
      orgToggles: {},
      roadmapV2: true,
    });
    const sections = groupNavigationItems(items);
    expect(flattenNavSections(sections)).toHaveLength(base.length);
    expect(new Set(flattenNavSections(sections).map(i => i.id))).toEqual(
      new Set(base.map(i => i.id)),
    );
    const people = sections.find(s => s.id === "people")!.items.map(i => i.id);
    expect(people.slice(0, 2)).toEqual([SIDEBAR_ITEMS.USER_BADGES, SIDEBAR_ITEMS.USERS]);
  });

  it("puts a tab with no section in the last one rather than hiding it", () => {
    const sections = groupNavigationItems([
      { id: "x", label: "X", path: "/x" },
      { id: "y", label: "Y", path: "/y", section: "nonsense" },
    ]);
    expect(sections).toHaveLength(1);
    expect(sections[0].id).toBe("settings-logs");
    expect(sections[0].items).toHaveLength(2);
  });

  it("shows Conversation Drift exactly when Analytics is on", () => {
    const withIt = deriveNavigationItems({
      permissions: [],
      features: [FeatureToggleKey.ANALYTICS],
      savedOrder: undefined,
    });
    expect(withIt.map(i => i.id)).toContain(SIDEBAR_ITEMS.CONVERSATION_DRIFT);
    const without = deriveNavigationItems({
      permissions: Object.values(Permissions),
      features: [],
      savedOrder: undefined,
    });
    expect(without.map(i => i.id)).not.toContain(SIDEBAR_ITEMS.CONVERSATION_DRIFT);
  });
});

describe("isNavItemActive", () => {
  const find = (id: string) => everythingItems().find(i => i.id === id)!;
  const everythingItems = () =>
    deriveNavigationItems({
      permissions: Object.values(Permissions),
      features: Object.values(FeatureToggleKey),
      savedOrder: undefined,
    });

  it("splits /analytics between Analytics and Conversation Drift by tab", () => {
    expect(isNavItemActive(find(SIDEBAR_ITEMS.ANALYTICS), "/analytics", "?tab=priority")).toBe(
      true,
    );
    expect(isNavItemActive(find(SIDEBAR_ITEMS.ANALYTICS), "/analytics", "?tab=drift")).toBe(false);
    expect(
      isNavItemActive(find(SIDEBAR_ITEMS.CONVERSATION_DRIFT), "/analytics", "?tab=drift"),
    ).toBe(true);
    expect(isNavItemActive(find(SIDEBAR_ITEMS.CONVERSATION_DRIFT), "/analytics", "")).toBe(false);
  });

  it("stays lit on a tab's detail routes, and only on its own segments", () => {
    expect(isNavItemActive(find(SIDEBAR_ITEMS.ALLY_GUIDE), "/ally")).toBe(true);
    expect(isNavItemActive(find(SIDEBAR_ITEMS.ALLY_GUIDE), "/allyfoo")).toBe(false);
    expect(
      isNavItemActive(find(SIDEBAR_ITEMS.SIMULATION_STUDIO), "/create-simulation/edit/3"),
    ).toBe(true);
    expect(isNavItemActive(find(SIDEBAR_ITEMS.WHATSAPP_BOT), "/assistants/42")).toBe(true);
  });

  it("lights Ally Learning on its own pages and on its screens' detail pages", () => {
    const learning = find(SIDEBAR_ITEMS.LEARNING);
    expect(isNavItemActive(learning, "/learning/library", "?view=competencies")).toBe(true);
    expect(isNavItemActive(learning, "/create-simulation/edit/3")).toBe(true);
    expect(isNavItemActive(learning, "/debriefs/run-1")).toBe(true);
    expect(isNavItemActive(learning, "/course-copilot/abc")).toBe(true);
    expect(isNavItemActive(learning, "/learningfoo")).toBe(false);
    expect(isNavItemActive(learning, "/settings")).toBe(false);
  });
});

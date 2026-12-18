import { lazy } from "react";

import { hubPath, type HubSection } from "@components/admin-hub/AdminHub";
import { FeatureToggleKey, Permissions } from "@constants";

import { ASSISTANTS_ADMIN_COPY as COPY } from "./copy";
import { DESIGN_SYSTEM_COPY as DS } from "./designSystem/copy";

/** What the signed-in staff member holds. Each section needs exactly one of these. */
export interface AdminAccess {
  costs: boolean;
  safety: boolean;
  system: boolean;
}

export type SectionId =
  | "overview"
  | "credits"
  | "pricing"
  | "models"
  | "safety"
  | "content"
  | "support"
  | "launch"
  | "design";

export type AdminSection = HubSection<SectionId, AdminAccess>;

// One explicit `import().then(m => m.X)` per panel, not a lookup by name: the dead-code scan
// follows named property access on a dynamic import, and a string key would hide every panel.
const Overview = lazy(() => import("./OverviewPanel").then(m => ({ default: m.OverviewPanel })));
const StaffCredits = lazy(() =>
  import("./panels/embedded").then(m => ({ default: m.CreditsPanel })),
);
const Costs = lazy(() => import("./panels/embedded").then(m => ({ default: m.CostsPanel })));
const ModelPrices = lazy(() =>
  import("./panels/embedded").then(m => ({ default: m.ModelPricesPanel })),
);
const WhatsAppRates = lazy(() =>
  import("./panels/embedded").then(m => ({ default: m.WhatsAppRatesPanel })),
);
const ModelsLive = lazy(() =>
  import("./panels/ModelsRouting").then(m => ({ default: m.ModelsLivePanel })),
);
const ModelMap = lazy(() =>
  import("./panels/ModelsRouting").then(m => ({ default: m.ModelMapPanel })),
);
const ModelList = lazy(() =>
  import("./panels/ModelsRouting").then(m => ({ default: m.ModelListPanel })),
);
const ModelKey = lazy(() =>
  import("./panels/ModelsRouting").then(m => ({ default: m.ModelKeyPanel })),
);
const ModelBench = lazy(() =>
  import("./panels/ModelBench").then(m => ({ default: m.ModelBenchPanel })),
);
const Wisdom = lazy(() => import("./panels/WisdomAdmin").then(m => ({ default: m.WisdomPanel })));
const ModelEmergency = lazy(() =>
  import("./panels/ModelsRouting").then(m => ({ default: m.ModelEmergencyPanel })),
);
const SafetyModels = lazy(() =>
  import("./panels/RecipeAdmin").then(m => ({ default: m.SafetyModelsPanel })),
);
const Rehearsal = lazy(() =>
  import("./panels/RecipeAdmin").then(m => ({ default: m.RehearsalPanel })),
);
const Packs = lazy(() => import("./panels/embedded").then(m => ({ default: m.SafetyPacksPanel })));
const StartingSettings = lazy(() =>
  import("./panels/embedded").then(m => ({ default: m.StartingSettingsView })),
);
const QuickReplies = lazy(() =>
  import("./panels/embedded").then(m => ({ default: m.QuickRepliesView })),
);
const Library = lazy(() =>
  import("./panels/embedded").then(m => ({ default: m.KnowledgeLibraryView })),
);
const Templates = lazy(() => import("./panels/embedded").then(m => ({ default: m.TemplatesView })));
const ShelfParts = lazy(() =>
  import("./panels/ShelfAdmin").then(m => ({ default: m.ShelfPartsPanel })),
);
const ShelfSuggestions = lazy(() =>
  import("./panels/ShelfAdmin").then(m => ({ default: m.ShelfSuggestionsPanel })),
);
const Channels = lazy(() => import("./panels/embedded").then(m => ({ default: m.ChannelsView })));
const Support = lazy(() => import("./panels/embedded").then(m => ({ default: m.SupportPanel })));
const Switches = lazy(() => import("./LaunchPanels").then(m => ({ default: m.SwitchesPanel })));
const Checklist = lazy(() => import("./LaunchPanels").then(m => ({ default: m.ChecklistPanel })));
const DataCleanup = lazy(() => import("./LaunchPanels").then(m => ({ default: m.DataPanel })));
const OnboardingMetrics = lazy(() =>
  import("./panels/OnboardingMetrics").then(m => ({ default: m.OnboardingMetricsPanel })),
);

const DesignRules = lazy(() =>
  import("./designSystem/DesignSystemPanel").then(m => ({ default: m.PrinciplesPanel })),
);
const DesignTokens = lazy(() =>
  import("./designSystem/DesignSystemPanel").then(m => ({ default: m.TokensPanel })),
);
const DesignComponents = lazy(() =>
  import("./designSystem/DesignSystemPanel").then(m => ({ default: m.ComponentsPanel })),
);

const S = COPY.sections;

/** Built lazily so nothing reads `@constants` while this module loads (circular imports). */
/**
 * MESH3-FX D (M3-6): the platform switches the server reports. A view whose switch is off isn't
 * listed (no nav entry, no route), so it never draws and never asks.
 */
export interface SectionSwitches {
  recipe: boolean;
  /** MESH5: the shelf's staff views. */
  shelf?: boolean;
  /** MESH5 §2e: Models & routing → Proposals. */
  wisdom?: boolean;
}

export const buildSections = (switches: SectionSwitches = { recipe: false }): AdminSection[] => [
  {
    id: "overview",
    label: S.overview.label,
    purpose: S.overview.purpose,
    allowed: () => true,
    views: [{ id: "main", label: S.overview.label, Panel: Overview }],
  },
  {
    id: "credits",
    label: S.credits.label,
    purpose: S.credits.purpose,
    tasks: S.credits.tasks,
    allowed: a => a.costs,
    views: [{ id: "accounts", label: S.credits.label, Panel: StaffCredits }],
  },
  {
    id: "pricing",
    label: S.pricing.label,
    purpose: S.pricing.purpose,
    allowed: a => a.costs,
    views: [
      { id: "costs", ...S.pricing.views.costs, Panel: Costs },
      { id: "models", ...S.pricing.views.models, Panel: ModelPrices },
      { id: "whatsapp", ...S.pricing.views.whatsapp, Panel: WhatsAppRates },
    ],
  },
  {
    // MESH1: the model router for Assistants. Costs toggle and system access, as its API needs.
    id: "models",
    label: S.models.label,
    purpose: S.models.purpose,
    tasks: S.models.tasks,
    allowed: a => a.costs && a.system,
    views: [
      { id: "live", ...S.models.views.live, Panel: ModelsLive },
      { id: "map", ...S.models.views.map, Panel: ModelMap },
      { id: "list", ...S.models.views.list, Panel: ModelList },
      { id: "key", ...S.models.views.key, Panel: ModelKey },
      { id: "bench", ...S.models.views.bench, Panel: ModelBench },
      ...(switches.wisdom ? [{ id: "proposals", ...S.models.views.proposals, Panel: Wisdom }] : []),
      ...(switches.recipe
        ? [
            { id: "safety-models", ...S.models.views.safetyModels, Panel: SafetyModels },
            { id: "rehearsal", ...S.models.views.rehearsal, Panel: Rehearsal },
          ]
        : []),
      { id: "emergency", ...S.models.views.emergency, Panel: ModelEmergency },
    ],
  },
  {
    id: "safety",
    label: S.safety.label,
    purpose: S.safety.purpose,
    tasks: S.safety.tasks,
    allowed: a => a.safety,
    views: [{ id: "packs", label: S.safety.label, Panel: Packs }],
    note: {
      text: S.safety.note.text,
      linkLabel: S.safety.note.linkLabel,
      to: { section: "content", view: "replies" },
    },
  },
  {
    id: "content",
    label: S.content.label,
    purpose: S.content.purpose,
    allowed: a => a.system,
    views: [
      { id: "settings", ...S.content.views.settings, Panel: StartingSettings },
      { id: "replies", ...S.content.views.replies, Panel: QuickReplies },
      { id: "library", ...S.content.views.library, Panel: Library },
      { id: "templates", ...S.content.views.templates, Panel: Templates },
      ...(switches.shelf
        ? [
            { id: "shelf", ...S.content.views.shelf, Panel: ShelfParts },
            {
              id: "shelf-suggestions",
              ...S.content.views.shelfSuggestions,
              Panel: ShelfSuggestions,
            },
          ]
        : []),
      { id: "channels", ...S.content.views.channels, Panel: Channels },
    ],
  },
  {
    id: "support",
    label: S.support.label,
    purpose: S.support.purpose,
    tasks: S.support.tasks,
    allowed: a => a.system,
    views: [{ id: "search", label: S.support.label, Panel: Support }],
  },
  {
    id: "launch",
    label: S.launch.label,
    purpose: S.launch.purpose,
    allowed: a => a.system,
    views: [
      { id: "switches", ...S.launch.views.switches, Panel: Switches },
      { id: "checklist", ...S.launch.views.checklist, Panel: Checklist },
      { id: "data", ...S.launch.views.data, Panel: DataCleanup },
      // UX3 Part 2: how the new onboarding goes.
      { id: "onboarding", ...S.launch.views.onboarding, Panel: OnboardingMetrics },
    ],
  },
  {
    id: "design",
    label: DS.label,
    purpose: DS.purpose,
    allowed: a => a.system,
    views: [
      { id: "components", ...DS.views.components, Panel: DesignComponents },
      { id: "tokens", ...DS.views.tokens, Panel: DesignTokens },
      { id: "rules", ...DS.views.principles, Panel: DesignRules },
    ],
  },
];

export const accessFrom = (permissions: string[] = [], features: string[] = []): AdminAccess => ({
  costs: features.includes(FeatureToggleKey.MANAGE_COSTS),
  safety: permissions.includes(Permissions.MANAGE_SAFETY_PACKS),
  system: permissions.includes(Permissions.SYSTEM_ACCESS),
});

export const assistantsAdminPath = (base: string, section: SectionId, view?: string): string =>
  hubPath(base, section, view);

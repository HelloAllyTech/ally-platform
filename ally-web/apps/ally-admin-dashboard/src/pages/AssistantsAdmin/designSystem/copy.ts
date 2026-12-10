/** Wording for the Design system tab. New strings only. // COPY: needs approval */
export const DESIGN_SYSTEM_COPY = {
  label: "Design system",
  purpose:
    "The one set of tokens and components every Good Bots screen is built from. Change one here and it changes everywhere in the product.",
  views: {
    principles: {
      label: "Rules",
      hint: "How Good Bots screens are built, and how that is enforced.",
    },
    tokens: {
      label: "Tokens",
      hint: "Colours, type and shape of the Good Bots look, read live from the stylesheet. Edit tokens.css and this page follows.",
    },
    components: {
      label: "Components",
      hint: "Every component Good Bots screens use: the v2 set, then what screens still take from Carbon and Tailwind and the pieces they define for themselves. A test keeps this list complete.",
    },
  },
  groupNotes: {
    "Carbon & Tailwind":
      "Not part of components/v2. Listed because Good Bots screens still use them. Use the v2 component for anything new.",
    "Home blocks": "Defined in the builder home and reused across its sections.",
    "Lists, panels & help": "Rows, sheets, menus and help marks the builder screens share.",
    "Visitor page":
      "The bot page a visitor sees. Drawn on the owner's brand colours, not the Good Bots look.",
    "Screen parts":
      "One job each, used by two or more Good Bots files. Listed so nothing on a screen is missing from this tab. Most need the store or the server, so they show where to find them instead of a sample.",
  },
  rules: {
    oneButton: "One primary button per screen.",
    noNative: "Never a native form control: use this one.",
  },
  principles: [
    {
      title: "Tokens, not values",
      body: "Colours, radii, shadows and fonts come from components/v2/core/tokens.css as --ally-* variables. A hex code, a pixel radius or a font stack in a screen's own CSS is a bug. Every screen is set in the one serif, --ally-font-serif; only code and URLs use --ally-font-mono.",
    },
    {
      title: "Components, not look-alikes",
      body: "Buttons, fields, chips, pills, switches and pickers come from components/v2. If a screen needs one that is missing, add it there, with a sample on this tab, then use it. Never restyle a copy in place.",
    },
    {
      title: "One change, everywhere",
      body: "Because screens only reference tokens and components, editing one file changes every screen. That only holds while nobody bypasses them.",
    },
    {
      title: "Who it is for",
      body: "Every screen a good bot's builder sees and every screen a bot's users see. The Good Bots admin that hosts this tab is Ally staff tooling and keeps the Ally console's Carbon look; it is outside this system. The visitor's bot page uses the same tokens, mapped onto the owner's brand colours.",
    },
  ],
  enforcement: {
    title: "How this is enforced",
    items: [
      "A test counts raw colours, radii, shadows, font stacks and inline colour styles in every Good Bots surface. It fails if any file has more than its recorded count, so the debt can only shrink.",
      "A test fails if a component is exported from components/v2 without an entry on this tab.",
      "New surfaces are added to scope.ts so the guard covers them from the first commit.",
      "The full guide is docs/good-bots-design/design-system.md.",
    ],
  },
  tokenColumns: { token: "Token", value: "Value now", use: "Used for" },
  typeface: {
    title: "Typeface",
    lead: "One serif for every Good Bots screen. Change --ally-font-serif in tokens.css and every screen, and this page, follows.",
    sample: "The quick brown fox jumps over the lazy dog",
    figures: "0123456789  Aa Bb Cc  & ? ! ( )",
    stack: "Stack",
  },
  roles: {
    title: "Type roles",
    columns: { role: "Class", sample: "Sample", now: "Now", use: "Used for" },
    sample: "Good bots, in your words",
  },
  usedIn: "See it in",
  from: "Import",
  coverage: "components, with a live sample for",
} as const;

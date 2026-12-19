/**
 * The one Ally design system. Public surface of `@ally-ui-mono/design-system`: screens import
 * components from here and nothing else. Import `@ally-ui-mono/design-system/tokens.css` and
 * `/fonts.css` once at the app root, and add `/tailwind-preset` to the app's Tailwind presets.
 */
export { useReducedMotion } from "./motion/useReducedMotion";
export * from "./generated/tokens";

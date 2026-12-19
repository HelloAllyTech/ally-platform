import type { HTMLAttributes } from "react";

/** Props every component takes from the DOM except styling hooks: screens cannot restyle a component. */
export type NoStyle<T> = Omit<T, "className" | "style">;
export type DivProps = NoStyle<HTMLAttributes<HTMLDivElement>>;

/** Runtime twin of NoStyle: drops `className`/`style` even if an untyped caller passes them. */
export const stripStyle = <T extends object>(props: T): Omit<T, "className" | "style"> => {
  const rest = { ...props } as Record<string, unknown>;
  delete rest.className;
  delete rest.style;
  return rest as Omit<T, "className" | "style">;
};

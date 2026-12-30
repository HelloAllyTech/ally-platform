import { Children, cloneElement, isValidElement, ReactNode, useId } from "react";

/**
 * For a field wrapper that draws a label above whatever control it is given: returns the id the
 * label should point at (`htmlFor`) and the children with that id put on the control, so a screen
 * reader announces the label. Only a single element child is wired, and only when it has no id of
 * its own (then its id is used); anything else is returned unchanged and the label is left alone.
 */
export const useLabelledControl = (
  children: ReactNode,
): { htmlFor: string | undefined; control: ReactNode } => {
  const generated = useId();
  const only = Children.count(children) === 1 ? Children.toArray(children)[0] : null;
  if (!isValidElement<{ id?: string }>(only) || typeof only.type === "symbol") {
    return { htmlFor: undefined, control: children };
  }
  const existing = only.props.id;
  if (existing) return { htmlFor: existing, control: children };
  return { htmlFor: generated, control: cloneElement(only, { id: generated }) };
};

import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/**
 * Chooses an option in a design-system (Radix) select, the way a person does: open the combobox,
 * then click the option by its visible name. `trigger` is the combobox element (or its id).
 */
export const pickOption = async (trigger: HTMLElement | string, name: string | RegExp) => {
  const box =
    typeof trigger === "string" ? (document.getElementById(trigger) as HTMLElement) : trigger;
  if (!box) throw new Error(`No select to open: ${String(trigger)}`);
  const user = userEvent.setup();
  await user.click(box);
  await user.click(await screen.findByRole("option", { name }));
  // Let the list close and the change settle, so a test reads the result of the pick, not the
  // render before it.
  await waitFor(() => {
    if (screen.queryByRole("listbox")) throw new Error("The select is still open");
  });
};

import { FC, ReactNode } from "react";

/** Button row for a dialog footer slot: the actions share the row's width. */
export const ActionDialogFooter: FC<{ children: ReactNode }> = ({ children }) => {
  return <div className="flex w-full items-center gap-ds-4">{children}</div>;
};

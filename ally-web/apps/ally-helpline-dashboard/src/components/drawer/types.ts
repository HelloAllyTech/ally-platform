import { ReactNode } from "react";

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  /** Plain text: it is the dialog's accessible name. Controls go in `toolbar`. */
  title?: string;
  /** Controls for the whole panel, in a row above the body. */
  toolbar?: ReactNode;
  drawerClassName?: string;
  bodyClassName?: string;
  headerButtons?: {
    alt: string;
    icon: ReactNode;
    onClick: () => void;
    show?: boolean;
    text?: string;
  }[];
}

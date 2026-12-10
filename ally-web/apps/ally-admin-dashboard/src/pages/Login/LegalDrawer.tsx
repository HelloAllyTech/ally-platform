import React from "react";

import { LegalContent } from "@components/legal-page";
import type { LegalKind } from "@components/legal-page";

import { Drawer } from "./Drawer";

export type { LegalKind };

const TITLES: Record<LegalKind, string> = {
  terms: "Terms of Service",
  privacy: "Privacy Policy",
};

interface LegalDrawerProps {
  /** Which document is open; `null` keeps the drawer closed. */
  kind: LegalKind | null;
  onClose: () => void;
}

/**
 * The Terms and the Privacy Policy as a side drawer on the page that links to them, so reading
 * either never leaves the login. Same content as the public `/terms` and `/privacy` pages: the
 * same queries, the same sanitiser (see `LegalContent`). Each document is fetched only once it is
 * opened.
 */
export const LegalDrawer: React.FC<LegalDrawerProps> = ({ kind, onClose }) => (
  <Drawer
    open={kind !== null}
    title={kind ? TITLES[kind] : ""}
    onClose={onClose}
    testId="legal-drawer"
  >
    <div className="px-6 py-6">{kind && <LegalContent kind={kind} />}</div>
  </Drawer>
);

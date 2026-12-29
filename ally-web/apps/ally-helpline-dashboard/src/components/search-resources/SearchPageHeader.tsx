import { FC } from "react";

import allyIcon from "./ally.svg?url";

/** The logo and the one-line promise above the search box. */
const SearchPageHeader: FC<{
  showDescriptionInMobile?: boolean;
  description?: string;
  logoAlt?: string;
}> = ({ showDescriptionInMobile = true, description, logoAlt }) => (
  <div
    className="mb-4 mt-10 flex w-full flex-col items-center justify-center gap-2"
    data-testid="search-header"
  >
    <img
      src={allyIcon}
      alt={logoAlt || "Ally Logo"}
      className="h-16 w-24 [html.dark_&]:brightness-[2.2]"
      data-testid="search-header-logo"
    />
    <span
      data-testid="search-header-description"
      className={`${showDescriptionInMobile ? "block" : "hidden"} px-[10%] text-center text-ds-ink sm:block`}
    >
      {description || "Guidance, safety, and support — whenever you need it."}
    </span>
  </div>
);

export default SearchPageHeader;

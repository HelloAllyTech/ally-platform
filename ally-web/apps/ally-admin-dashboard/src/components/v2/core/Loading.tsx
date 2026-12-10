import React from "react";

/** A spinner with its words: "Writing...". Announced politely to screen readers. */
export const Loading: React.FC<{ label: string }> = ({ label }) => (
  <span className="ally-loading" role="status">
    <span className="ally-spinner" aria-hidden="true" />
    {label}
  </span>
);

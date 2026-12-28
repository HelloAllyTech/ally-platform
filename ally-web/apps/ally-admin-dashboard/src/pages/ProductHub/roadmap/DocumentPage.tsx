import React from "react";

import { Navigate, useParams } from "react-router-dom";

import { hubPath } from "../hubRoutes";

/**
 * 12-24 (owner): an Opportunity has one page, its PRD with the chat beside it. The PRD's own page
 * (`/roadmap/:code/prd`, and the older `/documents/:pieceKey`) opens that; its check-by-check list
 * is folded under the PRD, in "How it was decided".
 */
export const DocumentPage: React.FC = () => {
  const { code = "" } = useParams();
  return <Navigate to={hubPath.opportunityPrd(code)} replace />;
};

import { detectDeviceOs } from "@ally-ui-mono/ui-shared";
import type { RoadmapBugReportContext } from "@types";

/**
 * Everything the app can work out for itself about where a report was filed: the screen (with its
 * query string), the browser and OS, and the time. The sidebar's "Report a bug" form and the
 * Product Hub's Home (chunk 10l: "something's broken" typed into the composer) both send exactly
 * this. Kept apart from the form so Home can use it without loading the form's API slice.
 */
export const collectBugReportContext = (location: {
  pathname: string;
  search: string;
}): RoadmapBugReportContext => ({
  // The query string too: on the roadmap the open tab and drawer live in ?view= and
  // friends, so a bare path would not say which of its screens broke.
  screen: `${location.pathname}${location.search}`,
  ...detectDeviceOs(),
  clientTimestamp: new Date().toISOString(),
});

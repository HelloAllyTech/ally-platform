import ButtonGroup from "./lib/button-group";
import { RichTextRenderer } from "./lib/rich-text-renderer";
import { SimulationPage } from "./lib/simulation";
import { SimulationDetailsModal } from "./lib/simulation-details-modal";

export type { SimulationDetailsModalProps } from "./types";
export type {
  SimulationTranslations,
  TurnIndicatorTranslations,
  TextChatTranslations,
} from "./lib/simulation";
export type {
  ArtifactUnit,
  ArtifactLabel,
  ArtifactMark,
  ArtifactVerdict,
  ArtifactMarkerProps,
} from "./lib/artifact-marker/ArtifactMarker";
export type { ArtifactLabelPaletteProps } from "./lib/artifact-marker/ArtifactLabelPalette";
export type { ArtifactSwatch, SwatchTokens } from "./lib/artifact-marker/artifactSwatches";
export { ArtifactMarker, markKey } from "./lib/artifact-marker/ArtifactMarker";
export { ArtifactLabelPalette } from "./lib/artifact-marker/ArtifactLabelPalette";
export {
  ARTIFACT_SWATCHES,
  ARTIFACT_SWATCH_ORDER,
  ARTIFACT_VERDICT_TOKENS,
} from "./lib/artifact-marker/artifactSwatches";

export { ButtonGroup, SimulationPage, SimulationDetailsModal, RichTextRenderer };

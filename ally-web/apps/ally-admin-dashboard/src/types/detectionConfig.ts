/**
 * Type definitions for Event Detection Config
 */

import { DETECTION_CONFIG_FIELDS } from "@constants";

/**
 * Detection config with proper typing
 */
export interface EventDetectionConfig {
  [DETECTION_CONFIG_FIELDS.START_TIME]?: string | number | null;
  [DETECTION_CONFIG_FIELDS.END_TIME]?: string | number | null;
  [DETECTION_CONFIG_FIELDS.MAX_OCCURRENCES]?: number;
  [DETECTION_CONFIG_FIELDS.MIN_GAP_TIME]?: string | number | null;
  [DETECTION_CONFIG_FIELDS.MIN_SCORE]?: number | null;
  [DETECTION_CONFIG_FIELDS.MAX_SCORE]?: number | null;
  [DETECTION_CONFIG_FIELDS.MIN_TRIGGER_COUNT]?: number;
}

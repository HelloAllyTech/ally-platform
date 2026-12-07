import { ProductHubAssessmentItem } from './product-hub-assessment-item.entity';
import { ProductHubAssessmentRun } from './product-hub-assessment-run.entity';
import { ProductHubCriteriaSet } from './product-hub-criteria-set.entity';
import { ProductHubCriterion } from './product-hub-criterion.entity';
import { ProductHubDecisionRow } from './product-hub-decision.entity';
import { ProductHubIdeaLink } from './product-hub-idea-link.entity';
import { ProductHubIdea } from './product-hub-idea.entity';
import { ProductHubExpertiseTag } from './product-hub-expertise-tag.entity';
import { ProductHubMatrixCell } from './product-hub-matrix-cell.entity';
import { ProductHubMatrixVersion } from './product-hub-matrix-version.entity';
import { ProductHubPersonExpertise } from './product-hub-person-expertise.entity';
import { ProductHubPieceExpertise } from './product-hub-piece-expertise.entity';
import { ProductHubPiece } from './product-hub-piece.entity';
import { ProductHubSettingsAudit } from './product-hub-settings-audit.entity';
import { ProductHubSettings } from './product-hub-settings.entity';
import { ProductHubType } from './product-hub-type.entity';

export {
  ProductHubAssessmentItem,
  ProductHubAssessmentRun,
  ProductHubCriteriaSet,
  ProductHubCriterion,
  ProductHubDecisionRow,
  ProductHubExpertiseTag,
  ProductHubIdea,
  ProductHubIdeaLink,
  ProductHubMatrixCell,
  ProductHubMatrixVersion,
  ProductHubPersonExpertise,
  ProductHubPiece,
  ProductHubPieceExpertise,
  ProductHubSettings,
  ProductHubSettingsAudit,
  ProductHubType,
};

export const PRODUCT_HUB_ENTITIES = [
  ProductHubSettings,
  ProductHubExpertiseTag,
  ProductHubPersonExpertise,
  ProductHubPiece,
  ProductHubPieceExpertise,
  ProductHubCriteriaSet,
  ProductHubCriterion,
  ProductHubType,
  ProductHubMatrixVersion,
  ProductHubMatrixCell,
  ProductHubDecisionRow,
  ProductHubSettingsAudit,
  ProductHubAssessmentRun,
  ProductHubAssessmentItem,
  ProductHubIdea,
  ProductHubIdeaLink,
];

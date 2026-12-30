import {
  applyDecorators,
  CanActivate,
  GoneException,
  Injectable,
  UseGuards,
} from '@nestjs/common';
import { ApiGoneResponse } from '@nestjs/swagger';

export const OLD_ROADMAP_CLOSED_MESSAGE =
  'The old Roadmap is closed. Add ideas in the Product Hub. Nothing saved here was removed.';

@Injectable()
export class OldRoadmapClosedGuard implements CanActivate {
  canActivate(): never {
    throw new GoneException(OLD_ROADMAP_CLOSED_MESSAGE);
  }
}

/**
 * Closes a route of the old Roadmap that nothing uses any more: new ideas, drafts and votes
 * (12-30). It answers 410 and writes nothing. Put it ABOVE the route's `@RequireFeatureToggle`, whose
 * guards then run first, so someone with no access still gets 401 or 403.
 *
 * Not for routes the Product Hub still calls: bug reports, an item's fields and stage, goals,
 * interview notes and dictation.
 */
export const OldRoadmapClosed = () =>
  applyDecorators(
    UseGuards(OldRoadmapClosedGuard),
    ApiGoneResponse({ description: OLD_ROADMAP_CLOSED_MESSAGE }),
  );

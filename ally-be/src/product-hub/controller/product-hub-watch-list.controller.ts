import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import {
  ProductHubWatchItemDto,
  ProductHubWatchLookDto,
} from '../dto/product-hub-watch-list.dto';
import { HubWatchListService } from '../watch-list/watch.service';

type AuthedRequest = { user: { id: number } };

/**
 * 12-30: the organisations and places the Hub agent follows. Everyone in the Hub reads it; whoever
 * looks after Settings changes it, checked in the service.
 */
@ApiTags('Product Hub')
@Controller('v1/product-hub/watch-list')
@ApiBearerAuth()
@ApiSecurity('access-token')
@RequireFeatureToggle(FeatureToggleKey.PRODUCT_HUB)
export class ProductHubWatchListController {
  constructor(private readonly watch: HubWatchListService) {}

  @Get()
  @ApiOperation({ summary: 'The watch list, with what changed at each' })
  list(@Req() req: AuthedRequest) {
    return this.watch.list(req.user.id);
  }

  @Post()
  @ApiOperation({ summary: 'Follow an organisation or a place' })
  add(@Body() dto: ProductHubWatchItemDto, @Req() req: AuthedRequest) {
    return this.watch.add(req.user.id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Stop following one' })
  remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.watch.remove(req.user.id, id);
  }

  @Post(':id/look')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Look closer at one; the answer comes in a minute' })
  look(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductHubWatchLookDto,
    @Req() req: AuthedRequest,
  ) {
    return this.watch.look(req.user.id, id, dto.question);
  }
}

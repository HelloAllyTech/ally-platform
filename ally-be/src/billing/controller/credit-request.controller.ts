import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { RateLimit } from 'src/rate-limit/decorator/rate-limit.decorator';
import {
  CREDIT_REQUEST,
  CREDIT_REQUEST_MESSAGES,
} from '../constants/credit-request.constants';
import {
  CreditRequestDto,
  CreditRequestReceivedDto,
} from '../dto/credit-request.dto';
import { CreditRequestService } from '../service/credit-request.service';

@ApiTags('Credits')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/me/credits/requests')
export class CreditRequestController {
  constructor(private readonly requests: CreditRequestService) {}

  /** The Credits tab's "Request credits": one email to Ally, nothing stored. */
  @RateLimit({
    key: 'userId',
    limit: CREDIT_REQUEST.PER_USER.LIMIT,
    ttl: CREDIT_REQUEST.PER_USER.TTL_MS,
    errorMessage: CREDIT_REQUEST_MESSAGES.RATE_LIMITED,
  })
  @UseGuards(AuthGuard('jwt'))
  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Ask Ally for credits (emails Ally; nothing is stored)',
  })
  request(
    @CurrentUser() user: TokenUser,
    @Body() dto: CreditRequestDto,
  ): Promise<CreditRequestReceivedDto> {
    return this.requests.submit(user, dto);
  }
}

import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RateLimit } from 'src/rate-limit/decorator/rate-limit.decorator';
import {
  ACCOUNT_REQUEST,
  ACCOUNT_REQUEST_MESSAGES,
} from '../constants/account-request.constants';
import { Public } from '../decorators/auth.metadata';
import {
  AccountRequestDto,
  AccountRequestReceivedDto,
} from '../dto/account-request.dto';
import { AccountRequestService } from '../service/account-request.service';

@Controller({
  path: 'account-requests',
  version: '1',
})
@ApiTags('Auth')
export class AccountRequestController {
  constructor(private readonly requests: AccountRequestService) {}

  /**
   * Signed-out. The Good Bots sign-in card's "Request an account": one email to Ally, nothing
   * stored. Limited per client address here and per email address in the service.
   */
  @Public()
  @RateLimit({
    key: 'ip',
    limit: ACCOUNT_REQUEST.PER_IP.LIMIT,
    ttl: ACCOUNT_REQUEST.PER_IP.TTL_MS,
    errorMessage: ACCOUNT_REQUEST_MESSAGES.RATE_LIMITED,
  })
  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Ask for a Good Bots account (emails Ally; nothing is stored)',
  })
  request(@Body() dto: AccountRequestDto): Promise<AccountRequestReceivedDto> {
    return this.requests.submit(dto);
  }
}

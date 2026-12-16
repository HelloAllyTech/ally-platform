import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { MONEY_COPY } from 'src/billing/constants/money.copy';
import { LedgerService } from 'src/billing/service/ledger.service';
import { FundingMode, OwnKeyService } from './own-key.service';

export class SaveOwnKeyDto {
  @IsString()
  @MaxLength(400)
  apiKey!: string;
}

export class SetFundingDto {
  @IsIn(['ally_credits', 'own_key'])
  mode!: FundingMode;
}

export class SetOwnModelsDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  models!: string[] | null;
}

/**
 * MESH2: the builder's own OpenRouter key, on their Credits page. Only the account that pays
 * (FX2 D2, as `GET v1/me/credits`): a creator, or someone Ally gave an account. The key goes in
 * once and never comes back out: every answer carries its last 4 only. Paying with it is its
 * own request (the screen confirms it on its own, never batched).
 */
@ApiTags('Credits')
@ApiBearerAuth()
@ApiSecurity('access-token')
@UseGuards(AuthGuard('jwt'))
@Controller('v1/me/credits/own-key')
export class OwnKeyController {
  constructor(
    private readonly ownKeys: OwnKeyService,
    private readonly ledger: LedgerService,
  ) {}

  /** The caller's own billing account; 403 for anyone who doesn't pay. */
  private async account(userId: number): Promise<string> {
    const existing = await this.ledger.findAccount(userId);
    if (existing) return existing;
    if (await this.ledger.isCreator(userId)) {
      return this.ledger.accountFor(userId);
    }
    throw new ForbiddenException({
      errorCode: 'not_a_payer',
      message: MONEY_COPY.notAPayer,
    });
  }

  @ApiOperation({
    summary:
      'Own key status: last 4, tested, failing, pay-with mode, model list (the account that pays only)',
  })
  @Get()
  async status(@CurrentUser() user: TokenUser) {
    return this.ownKeys.status(await this.account(user.id));
  }

  @ApiOperation({
    summary:
      'Test a pasted OpenRouter key and save it (encrypted) only if OpenRouter accepts it',
  })
  @Put()
  async save(@Body() body: SaveOwnKeyDto, @CurrentUser() user: TokenUser) {
    return this.ownKeys.save(await this.account(user.id), body.apiKey, user.id);
  }

  @ApiOperation({ summary: 'Test the saved key; a pass clears a failing mark' })
  @Post('test')
  async test(@CurrentUser() user: TokenUser) {
    return this.ownKeys.test(await this.account(user.id));
  }

  @ApiOperation({
    summary: 'Remove the saved key (refused while paying with it)',
  })
  @Delete()
  async remove(@CurrentUser() user: TokenUser) {
    return this.ownKeys.remove(await this.account(user.id), user.id);
  }

  @ApiOperation({ summary: 'Pay for model calls with Ally credits or own key' })
  @Put('funding')
  async funding(@Body() body: SetFundingDto, @CurrentUser() user: TokenUser) {
    return this.ownKeys.setFunding(
      await this.account(user.id),
      body.mode,
      user.id,
    );
  }

  @ApiOperation({
    summary:
      "Models the account's bots may use on its own key (narrows Ally's list; empty = all)",
  })
  @Put('models')
  async models(@Body() body: SetOwnModelsDto, @CurrentUser() user: TokenUser) {
    return this.ownKeys.setAllowlist(
      await this.account(user.id),
      body.models ?? null,
    );
  }
}

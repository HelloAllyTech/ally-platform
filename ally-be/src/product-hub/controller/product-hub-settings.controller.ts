import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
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
  ProductHubCreatePieceDto,
  ProductHubCreateTagDto,
  ProductHubCreateTypeDto,
  ProductHubCriteriaDto,
  ProductHubDecisionDto,
  ProductHubGeneralDto,
  ProductHubModelsDto,
  ProductHubMatrixDto,
  ProductHubTagPeopleDto,
  ProductHubUpdateNamedDto,
  ProductHubUpdatePieceDto,
} from '../dto/product-hub-settings.dto';
import { ProductHubHubAgentSettingsDto } from '../dto/product-hub-generator.dto';
import { ProductHubDecisionRulesDto } from '../dto/product-hub-decision-rules.dto';
import { DecisionRulesService } from '../decision-rules/decision-rules.service';
import { ProductHubSettingsService } from '../service/product-hub-settings.service';

type AuthedRequest = { user: { id: number } };

/**
 * Product Hub Settings (chunk 01). Every route needs the platform-only PRODUCT_HUB toggle; edits
 * also need PRODUCT_HUB_SETTINGS, checked in the service so the refusal can say what to ask for.
 * docs/product-hub/notes/CHUNK-01-NOTES.md is the contract the Settings screens code against.
 */
@ApiTags('Product Hub')
@Controller('v1/product-hub/settings')
@ApiBearerAuth()
@ApiSecurity('access-token')
@RequireFeatureToggle(FeatureToggleKey.PRODUCT_HUB)
export class ProductHubSettingsController {
  constructor(
    private readonly settings: ProductHubSettingsService,
    private readonly decisionRules: DecisionRulesService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Every part of Settings, plus whether you can edit',
  })
  getAll(@Req() req: AuthedRequest) {
    return this.settings.getAll(req.user.id);
  }

  @Get('decision-rules')
  @ApiOperation({
    summary:
      'How things get decided: the manual checks, the notes checks and when the Hub agent may propose',
  })
  currentDecisionRules(@Req() req: AuthedRequest) {
    return this.decisionRules.current(req.user.id);
  }

  @Get('decision-rules/versions')
  @ApiOperation({ summary: 'Every saved version, newest first' })
  decisionRulesVersions() {
    return this.decisionRules.versions();
  }

  @Get('decision-rules/versions/:version')
  @ApiOperation({ summary: 'One saved version, to put back on the page' })
  decisionRulesVersion(@Param('version', ParseIntPipe) version: number) {
    return this.decisionRules.version(version);
  }

  @Put('decision-rules')
  @ApiOperation({ summary: 'Save the whole page as a new version' })
  saveDecisionRules(
    @Body() dto: ProductHubDecisionRulesDto,
    @Req() req: AuthedRequest,
  ) {
    return this.decisionRules.save(dto, req.user.id);
  }

  @Get('people-options')
  @ApiOperation({
    summary:
      'Who can be named in Settings: platform admins, by name (an email only for an account with no name)',
  })
  peopleOptions() {
    return this.settings.peopleOptions();
  }

  @Get('audit')
  @ApiOperation({ summary: 'Recent Settings edits, newest first' })
  audit(@Query('limit') limit?: string) {
    return this.settings.audit(limit ? Number(limit) : undefined);
  }

  @Get('pieces/:id/criteria/versions')
  @ApiOperation({ summary: "A piece's criteria versions, newest first" })
  criteriaVersions(@Param('id', ParseUUIDPipe) id: string) {
    return this.settings.criteriaVersions(id);
  }

  @Get('pieces/:id/criteria/versions/:version')
  @ApiOperation({ summary: "One of a piece's criteria versions" })
  criteriaVersion(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('version', ParseIntPipe) version: number,
  ) {
    return this.settings.criteriaVersion(id, version);
  }

  @Get('matrix/versions/:version')
  @ApiOperation({ summary: 'One version of the types × pieces matrix' })
  matrixVersion(@Param('version', ParseIntPipe) version: number) {
    return this.settings.matrixVersion(version);
  }

  @Patch('general')
  @ApiOperation({
    summary: 'Product owner, "product owner assigns leaders", reminder delay',
  })
  updateGeneral(@Body() dto: ProductHubGeneralDto, @Req() req: AuthedRequest) {
    return this.settings.updateGeneral(dto, req.user.id);
  }

  @Patch('hub-agent')
  @ApiOperation({
    summary:
      'Settings › Hub agent: the weekly generator (on/off, schedule, N, budget, evidence bar, sources)',
  })
  updateHubAgent(
    @Body() dto: ProductHubHubAgentSettingsDto,
    @Req() req: AuthedRequest,
  ) {
    return this.settings.updateHubAgent(
      dto as unknown as Record<string, unknown>,
      req.user.id,
    );
  }

  @Patch('models')
  @ApiOperation({
    summary:
      'Settings › Models: the model for each Hub role (drafter, critic, backup), from the Language Models list',
  })
  updateModels(@Body() dto: ProductHubModelsDto, @Req() req: AuthedRequest) {
    return this.settings.updateModels(
      dto as unknown as Record<string, unknown>,
      req.user.id,
    );
  }

  @Put('decisions/:key')
  @ApiOperation({ summary: 'Who makes a decision, and the backup' })
  updateDecision(
    @Param('key') key: string,
    @Body() dto: ProductHubDecisionDto,
    @Req() req: AuthedRequest,
  ) {
    return this.settings.updateDecision(key, dto, req.user.id);
  }

  @Post('expertise')
  @ApiOperation({ summary: 'Add an expertise tag' })
  createTag(@Body() dto: ProductHubCreateTagDto, @Req() req: AuthedRequest) {
    return this.settings.createTag(dto, req.user.id);
  }

  @Patch('expertise/:id')
  @ApiOperation({ summary: 'Rename, reorder or archive an expertise tag' })
  updateTag(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductHubUpdateNamedDto,
    @Req() req: AuthedRequest,
  ) {
    return this.settings.updateTag(id, dto, req.user.id);
  }

  @Put('expertise/:id/people')
  @ApiOperation({
    summary: "Set a tag's people, in order (the first is the default)",
  })
  setTagPeople(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductHubTagPeopleDto,
    @Req() req: AuthedRequest,
  ) {
    return this.settings.setTagPeople(id, dto.people, req.user.id);
  }

  @Post('pieces')
  @ApiOperation({ summary: 'Add a piece with its first criteria version' })
  createPiece(
    @Body() dto: ProductHubCreatePieceDto,
    @Req() req: AuthedRequest,
  ) {
    return this.settings.createPiece(dto, req.user.id);
  }

  @Patch('pieces/:id')
  @ApiOperation({
    summary: "Edit a piece's name, agent, expertise, order or archive it",
  })
  updatePiece(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductHubUpdatePieceDto,
    @Req() req: AuthedRequest,
  ) {
    return this.settings.updatePiece(id, dto, req.user.id);
  }

  @Delete('pieces/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a piece no type has ever used' })
  async deletePiece(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthedRequest,
  ): Promise<void> {
    await this.settings.deletePiece(id, req.user.id);
  }

  @Put('pieces/:id/criteria')
  @ApiOperation({ summary: "Save a piece's criteria as a new version" })
  saveCriteria(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductHubCriteriaDto,
    @Req() req: AuthedRequest,
  ) {
    return this.settings.saveCriteria(id, dto, req.user.id);
  }

  @Post('types')
  @ApiOperation({ summary: 'Add a type, with a new matrix version' })
  createType(@Body() dto: ProductHubCreateTypeDto, @Req() req: AuthedRequest) {
    return this.settings.createType(dto, req.user.id);
  }

  @Patch('types/:id')
  @ApiOperation({ summary: 'Rename, reorder or archive a type' })
  updateType(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductHubUpdateNamedDto,
    @Req() req: AuthedRequest,
  ) {
    return this.settings.updateType(id, dto, req.user.id);
  }

  @Put('matrix')
  @ApiOperation({ summary: 'Save the types × pieces matrix as a new version' })
  saveMatrix(@Body() dto: ProductHubMatrixDto, @Req() req: AuthedRequest) {
    return this.settings.saveMatrix(dto, req.user.id);
  }
}

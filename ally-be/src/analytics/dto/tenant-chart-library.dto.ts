import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsInt,
  IsUUID,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ANALYTICS_RANGES, AnalyticsRange } from './platform-analytics.dto';
import {
  LEARNER_USAGE_SORT_FIELDS,
  LEARNER_USAGE_STATUSES,
  LearnerUsageSortField,
  LearnerUsageStatus,
} from './tenant-analytics.dto';
import {
  COURSE_STATES,
  CourseState,
} from '../repository/tenant-analytics.repository';
import {
  CHART_GROUPS,
  CHART_SHAPES,
  CHART_TYPES,
  ChartGroup,
  ChartScope,
  ChartShape,
  ChartSize,
  ChartType,
} from '../constants/tenant-chart-library.constants';
import {
  SCOPE_KINDS,
  ScopeKind,
} from '../repository/tenant-scope-options.repository';
import {
  BASIS_COUNTS,
  BASIS_PERIODS,
  BasisCounts,
  BasisPeriod,
  GLOSSARY_TERMS,
  GlossaryTerm,
} from '../constants/tenant-chart-basis.constants';
import { ChartAvailabilityState } from '../util/tenant-chart-library.util';

export class TenantChartFilterDto {
  @ApiProperty({ enum: ['course', 'simulation', 'learner'] })
  key!: 'course' | 'simulation' | 'learner';
  @ApiProperty() required!: boolean;
}

export class TenantChartBasisDto {
  @ApiProperty({ enum: BASIS_COUNTS }) counts!: BasisCounts;
  @ApiProperty({ enum: BASIS_PERIODS }) period!: BasisPeriod;
  @ApiProperty({ isArray: true, enum: GLOSSARY_TERMS })
  terms!: GlossaryTerm[];
}

export class TenantChartLibraryEntryDto {
  @ApiProperty({ description: 'Stable id, for example TSQ-001' }) id!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ description: 'The question the chart answers' })
  question!: string;
  @ApiProperty({ enum: CHART_GROUPS }) group!: ChartGroup;
  @ApiProperty({
    enum: ['organisation', 'course', 'learner'],
    description: 'The tab the chart belongs on',
  })
  home!: 'organisation' | 'course' | 'learner';
  @ApiProperty({ enum: CHART_SHAPES }) shape!: ChartShape;
  @ApiProperty({ enum: CHART_TYPES }) chart!: ChartType;
  @ApiProperty({ enum: ['s', 'm', 'wide'] }) size!: ChartSize;
  @ApiProperty({
    isArray: true,
    enum: ['organisation', 'course', 'simulation', 'learner'],
    description: 'What the chart can be drawn for',
  })
  scopes!: ChartScope[];
  @ApiProperty({
    type: () => [TenantChartFilterDto],
    description:
      'The filters the card offers. A required filter means the card has no unfiltered view.',
  })
  filters!: TenantChartFilterDto[];
  @ApiProperty({ enum: ['available', 'sparse', 'unavailable'] })
  state!: ChartAvailabilityState;
  @ApiProperty({
    nullable: true,
    description: 'Why the chart is sparse or unavailable; null when available',
  })
  reason!: string | null;
  @ApiProperty({
    required: false,
    type: () => TenantChartBasisDto,
    description:
      'How the chart is counted: what, over which period, and the defined words it uses. Keys into the web locale files.',
  })
  basis?: TenantChartBasisDto;
}

export class TenantStatisticsViewSectionDto {
  @ApiProperty({
    description: 'Translation key under statisticsLibrary.sections',
  })
  key!: string;
  @ApiProperty({
    description:
      'Drawn for the course or learner chosen on the view, not the whole organisation',
  })
  subject!: boolean;
  @ApiProperty({ isArray: true, type: String }) charts!: string[];
}

export class TenantStatisticsViewDto {
  @ApiProperty({ enum: ['organisation', 'course', 'learner'] })
  id!: 'organisation' | 'course' | 'learner';
  @ApiProperty({
    enum: ['course', 'learner'],
    nullable: true,
    description:
      'What the view asks you to choose; null for the whole organisation',
  })
  subject!: 'course' | 'learner' | null;
  @ApiProperty({ type: () => [TenantStatisticsViewSectionDto] })
  sections!: TenantStatisticsViewSectionDto[];
  @ApiProperty({
    isArray: true,
    type: String,
    description: 'The layout before a person customises, in section order',
  })
  defaultLayout!: string[];
}

export class TenantChartLibraryResponseDto {
  @ApiProperty({
    description:
      'Whether the new Statistics page is switched on for this tenant. When false the client keeps the existing page and `charts` is empty.',
  })
  enabled!: boolean;
  @ApiProperty({
    type: () => [TenantStatisticsViewDto],
    required: false,
    description:
      'The tabs that show charts, with their sections and default layouts',
  })
  views?: TenantStatisticsViewDto[];

  @ApiProperty({
    type: [String],
    required: false,
    description: 'Chart ids pinned to For you until the person pins their own',
  })
  defaultPins?: string[];

  @ApiProperty({ type: [TenantChartLibraryEntryDto] })
  charts!: TenantChartLibraryEntryDto[];
}

export class TenantCapabilitiesResponseDto {
  @ApiProperty({ description: 'Counts that decide which charts are available' })
  capabilities!: Record<string, number>;
}

/** A comma-separated or repeated query value as a list; empty means no filter. */
const splitList = (value: unknown): string[] | undefined => {
  if (value === undefined) return undefined;
  const parts = Array.isArray(value) ? value : String(value).split(',');
  return parts.map((v) => String(v).trim()).filter(Boolean);
};

export class TenantChartQueryDto {
  @ApiProperty({
    enum: ANALYTICS_RANGES,
    default: '90d',
    required: false,
  })
  @IsOptional()
  @IsIn(ANALYTICS_RANGES)
  range?: AnalyticsRange;

  @ApiProperty({
    required: false,
    description: 'Table charts only: case-insensitive name filter',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiProperty({
    required: false,
    description:
      'IANA time zone for charts that group by time of day, for example Asia/Kolkata. Defaults to UTC.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  @Matches(/^[A-Za-z0-9_+\-]+(\/[A-Za-z0-9_+\-]+){0,2}$/, {
    message: 'timezone must look like Asia/Kolkata',
  })
  timezone?: string;

  @ApiProperty({
    required: false,
    description:
      'Draw the chart for one simulation. Only for charts whose scopes include "simulation".',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  scenarioId?: number;

  @ApiProperty({
    required: false,
    description:
      'Draw the chart for one course. Only for charts whose scopes include "course".',
  })
  @IsOptional()
  @IsUUID()
  courseId?: string;

  @ApiProperty({
    required: false,
    description:
      'Draw the chart for one learner. Only for charts whose scopes include "learner".',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  learnerId?: number;

  @ApiProperty({ required: false, minimum: 1, maximum: 200 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;

  @ApiProperty({ required: false, minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;

  // ── Learner table (TSQ-009) only: the filters a person stacks on it ──

  @ApiProperty({
    required: false,
    enum: LEARNER_USAGE_STATUSES,
    isArray: true,
    description: 'Learner table: comma-separated statuses to keep',
  })
  @IsOptional()
  @Transform(({ value }) => splitList(value))
  @IsArray()
  @IsIn(LEARNER_USAGE_STATUSES, { each: true })
  status?: LearnerUsageStatus[];

  @ApiProperty({ required: false, enum: LEARNER_USAGE_SORT_FIELDS })
  @IsOptional()
  @IsIn(LEARNER_USAGE_SORT_FIELDS)
  sortBy?: LearnerUsageSortField;

  @ApiProperty({ required: false, enum: ['ASC', 'DESC'] })
  @IsOptional()
  @IsIn(['ASC', 'DESC'])
  order?: 'ASC' | 'DESC';

  @ApiProperty({
    required: false,
    description:
      'Learner table: only learners who can take this course (with courseState, only those in one of the states on it)',
  })
  @IsOptional()
  @IsUUID()
  filterCourseId?: string;

  @ApiProperty({
    required: false,
    enum: COURSE_STATES,
    isArray: true,
    description: 'Learner table: comma-separated states on filterCourseId',
  })
  @IsOptional()
  @Transform(({ value }) => splitList(value))
  @IsArray()
  @IsIn(COURSE_STATES, { each: true })
  courseState?: CourseState[];

  @ApiProperty({
    required: false,
    minimum: 0,
    description:
      'Learner table: last activity at least this many days ago (or never)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(3650)
  inactiveDays?: number;

  @ApiProperty({ required: false, minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sessionsMin?: number;

  @ApiProperty({ required: false, minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sessionsMax?: number;
}

export class TenantChartScopeDto {
  @ApiProperty({ enum: SCOPE_KINDS }) kind!: ScopeKind;
  @ApiProperty() id!: string;
  @ApiProperty({ description: 'The course, simulation or learner name' })
  label!: string;
}

export class TenantChartDataResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['available', 'sparse'] })
  state!: Exclude<ChartAvailabilityState, 'unavailable'>;
  @ApiProperty({
    description:
      'Chart data. Its shape depends on the chart: see the chart’s `shape` in the library.',
  })
  data!: unknown;

  @ApiProperty({
    required: false,
    type: TenantChartScopeDto,
    description:
      'What the chart was drawn for, when it was not the whole organisation',
  })
  scope?: TenantChartScopeDto;
  @ApiProperty({
    required: false,
    type: () => [TenantChartScopeDto],
    description: 'Every filter the chart was drawn with, with names',
  })
  filters?: TenantChartScopeDto[];
}

export class TenantScopeOptionsQueryDto {
  @ApiProperty({ enum: SCOPE_KINDS })
  @IsIn(SCOPE_KINDS)
  kind!: ScopeKind;

  @ApiProperty({ required: false, description: 'Case-insensitive name filter' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiProperty({
    required: false,
    description:
      'Describe this one course, simulation or learner instead of listing: the answer is empty when it is not in the organisation',
  })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9-]{1,64}$/)
  id?: string;
}

export class TenantScopeOptionDto {
  @ApiProperty() id!: string;
  @ApiProperty() label!: string;
}

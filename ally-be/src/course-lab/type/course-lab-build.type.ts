import { CourseCheckReport, CourseFile } from 'src/track/type/course-file.type';
import { CourseLabBuildStatus } from '../entity/course-lab-build.entity';

/** One line in the Build tab's conversation. */
export interface CourseLabTurn {
  who: 'person' | 'builder' | 'tool';
  text: string;
}

export interface CourseLabBuildSummary {
  id: string;
  title: string | null;
  brief: string;
  status: CourseLabBuildStatus;
  trackId: string | null;
  ready: boolean | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CourseLabBuildView {
  id: string;
  brief: string;
  status: CourseLabBuildStatus;
  title: string | null;
  trackId: string | null;
  error: string | null;
  report: CourseCheckReport | null;
  file: CourseFile | null;
  turns: CourseLabTurn[];
  model: string | null;
  inputTokens: number;
  outputTokens: number;
  passes: number;
  maxPasses: number;
  createdAt: Date;
  updatedAt: Date;
}

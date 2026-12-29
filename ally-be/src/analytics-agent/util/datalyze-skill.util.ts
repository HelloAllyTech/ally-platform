import { join } from 'node:path';
import {
  createFilesystemMiddleware,
  createSkillsMiddleware,
  FilesystemBackend,
  type FilesystemPermission,
} from 'deepagents';

/**
 * Gives the analytics agent Datalyze's analytics method as a skill: the markdown in
 * `src/analytics-agent/skills/datalyze-analytics`, shipped with the backend.
 *
 * `SKILL.md` (how to pick and run a workflow, the principles, the list of files) is
 * pinned, so it is in the conversation before the first model call and cannot be
 * skipped: pass `pinnedSkills: [DATALYZE_SKILL_NAME]` when invoking the agent. The
 * workflows, notes and chapters it points to are opened with `read_file` and `grep`.
 */

export const DATALYZE_SKILL_NAME = 'datalyze-analytics';

/** Read at run time, like `src/prompts`: `nest build` does not copy markdown into `dist`. */
const SKILLS_ROOT = join(process.cwd(), 'src/analytics-agent/skills');

/** The agent only ever reads these files. Its write tools are not registered either. */
const READ_ONLY: FilesystemPermission[] = [
  { operations: ['write'], paths: ['/**'], mode: 'deny' },
];

export function createDatalyzeSkillMiddleware(rootDir = SKILLS_ROOT) {
  // Virtual mode: `/` is the skills folder, and no path can lead out of it.
  const backend = new FilesystemBackend({ rootDir, virtualMode: true });

  return [
    createFilesystemMiddleware({
      backend,
      tools: ['read_file', 'grep'],
      permissions: READ_ONLY,
      // Off, or a large tool result (query rows, a dbt file) or question would be saved to disk.
      toolTokenLimitBeforeEvict: null,
      humanMessageTokenLimitBeforeEvict: null,
    }),
    createSkillsMiddleware({
      backend,
      sources: [`/${DATALYZE_SKILL_NAME}/`],
      permissions: READ_ONLY,
    }),
  ] as const;
}

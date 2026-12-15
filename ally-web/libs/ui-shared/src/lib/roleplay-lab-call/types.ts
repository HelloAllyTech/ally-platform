/**
 * What the shared Lab call screens need to know about a roleplay. The admin Lab's catalog entry
 * (`RoleplayLabRoleplay`) and a counselor's join brief both fit it: a counselor's has no
 * behaviours, cast or cases, and the screens never ask for them.
 */
export interface LabCallFocusSkill {
  code: string;
  name: string;
  definition: string;
  /** The helpful behaviours to aim for (staff's catalog has them; a counselor's brief may not). */
  behaviours?: { id?: string; kind: string; text: string }[];
}

export interface LabCallRoleplay {
  id: string;
  /** `LAB-001`. */
  code?: string | null;
  title: string;
  /** What the counselor knows before the call. */
  brief?: string;
  /** Whether a portrait exists to show. */
  portrait?: boolean;
  /** An older worker sends only codes. */
  focus?: { skill: string }[];
  focusSkills?: LabCallFocusSkill[];
}

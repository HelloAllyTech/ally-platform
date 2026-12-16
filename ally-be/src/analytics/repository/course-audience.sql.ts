/**
 * Who can take each course, and how far each of them has got: one definition
 * for every course number on the Statistics page, so "not started" on one card
 * is the same learners as on another.
 *
 * - **Learners** are the organisation's learners: in the LEARNER group, not
 *   suspended (the same people as "Registered learners").
 * - **Can take the course** follows the learner's own course list
 *   (`TrackRepository` with `applyCohortVisibilityFilter` and
 *   `TRACK_ENROLMENT_GRACE_SQL`): the course is live and shared with the
 *   organisation, and either it is not limited to cohorts or one of its cohort
 *   rows is the learner's cohort (none = the "Unassigned" row). A learner
 *   already enrolled can always take it, even if the course has since been
 *   archived or limited.
 * - **Begun** means the learner has opened an item or finished one. Enrolling
 *   alone sets `startedAt`, so it is not used: someone who pressed Start and did
 *   nothing has not started.
 *
 * Returns CTEs (no leading `WITH`) ending in `course_audience`, one row per
 * course and learner who can take it. `tenantParam` is the placeholder holding
 * the organisation's uuid as text; `courseWhere` narrows the courses (for
 * example `AND t.id = $3::uuid`).
 */
export const courseAudienceCtes = (
  tenantParam: string,
  courseWhere = '',
): string => `
  aud_learners AS (
    SELECT u.id AS uid,
           NULLIF(u.name, '') AS name,
           u.email,
           (SELECT m."cohortId" FROM tenant_cohort_members m
             WHERE m."userId" = u.id AND m."tenantId"::text = ${tenantParam}
               AND m."deletedAt" IS NULL
             ORDER BY m."createdAt" DESC LIMIT 1) AS cohort_id
      FROM users u
     WHERE u."tenant_id"::text = ${tenantParam}
       AND u.status != 'SUSPENDED'
       AND EXISTS (
             SELECT 1 FROM user_groups ug
             JOIN groups g ON g.id = ug."groupId"
             WHERE ug."userId" = u.id AND g.name = 'LEARNER'
           )
  ),
  aud_courses AS (
    SELECT t.id AS track_id, t.status AS track_status
      FROM tracks t
      JOIN track_tenants tt
        ON tt."trackId" = t.id AND tt."tenantId"::text = ${tenantParam}
       AND tt."deletedAt" IS NULL
     WHERE t."deletedAt" IS NULL AND t.status IN ('ACTIVE', 'ARCHIVED')
       ${courseWhere}
  ),
  aud_enrol AS (
    SELECT DISTINCT ON (e."trackId", e."userId")
           e."trackId" AS track_id, e."userId" AS uid, e.id AS enrollment_id,
           e."completedItems" AS completed_items, e."completedAt" AS completed_at,
           e."startedAt" AS started_at, e."lastActivityAt" AS last_at
      FROM track_enrollments e
      JOIN aud_learners l ON l.uid = e."userId"
      JOIN aud_courses c ON c.track_id = e."trackId"
     WHERE e."deletedAt" IS NULL
     ORDER BY e."trackId", e."userId", e."createdAt" DESC
  ),
  course_audience AS (
    SELECT c.track_id, c.track_status, l.uid, l.name, l.email,
           en.enrollment_id, en.completed_items, en.completed_at,
           en.started_at, en.last_at,
           (en.enrollment_id IS NOT NULL AND (
              en.completed_at IS NOT NULL
              OR COALESCE(en.completed_items, 0) > 0
              OR EXISTS (
                   SELECT 1 FROM track_item_progress p
                    WHERE p."trackEnrollmentId" = en.enrollment_id
                      AND p."deletedAt" IS NULL
                      AND (p."startedAt" IS NOT NULL OR p."completedAt" IS NOT NULL
                           OR p.status IN ('IN_PROGRESS', 'COMPLETED'))
                 )
           )) AS begun
      FROM aud_courses c
      CROSS JOIN aud_learners l
      LEFT JOIN aud_enrol en ON en.track_id = c.track_id AND en.uid = l.uid
     WHERE en.enrollment_id IS NOT NULL
        OR (c.track_status = 'ACTIVE' AND (
              NOT EXISTS (
                SELECT 1 FROM track_cohort_restrictions r
                 WHERE r."trackId" = c.track_id
                   AND r."tenantId"::text = ${tenantParam}
                   AND r."deletedAt" IS NULL)
              OR EXISTS (
                SELECT 1 FROM track_cohort_restrictions r
                 WHERE r."trackId" = c.track_id
                   AND r."tenantId"::text = ${tenantParam}
                   AND r."deletedAt" IS NULL
                   AND r."cohortId" IS NOT DISTINCT FROM l.cohort_id)
           ))
  )`;

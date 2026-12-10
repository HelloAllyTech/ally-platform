import type { GoalDef } from './blueprint.types';

/**
 * TE1 §3a Goals (`ENGINE-SPEC-ADDENDUM.md` §B.1): what each built-in template is there to reach.
 * Declared here in phase 1; nothing reads them until offers ship in phase 2.
 *
 * - `support`: the audience may be at risk (helpline, carers, guided sessions, mental-health
 *   packs). Offers are for support, never a sale, and never above Gentle.
 * - `gentle_only`: never above Gentle for another reason (children: the minors pack).
 *
 * A template not listed has no goal (answer-only). A staff version uses its key's declaration.
 */
export interface GoalDecl {
  outcome: GoalDef['outcome'];
  /** The list whose new row means the goal was reached. */
  table: string;
  support?: true;
  gentle_only?: true;
}

const callback: GoalDecl = {
  outcome: 'callback',
  table: 'callback_requests',
  support: true,
};

export const BUILT_IN_GOALS: Record<string, GoalDecl[]> = {
  helpline: [callback],
  services: [{ outcome: 'application', table: 'applications' }],
  supporters: [
    { outcome: 'registration', table: 'volunteer_signups' },
    { outcome: 'enquiry_left', table: 'donor_enquiries' },
  ],
  languages: [callback],
  mh_directory: [callback],
  support_groups: [
    { outcome: 'registration', table: 'group_signups', support: true },
  ],
  carers: [callback],
  waitlist: [
    { outcome: 'booking', table: 'appointment_requests', support: true },
  ],
  workshops: [{ outcome: 'registration', table: 'registrations' }],
  partners: [{ outcome: 'enquiry_left', table: 'partner_enquiries' }],
  // Without guided sessions on, a single-session template is an answer desk with a callback.
  ssi_small_steps: [callback],
  ssi_be_kind: [callback],
  ssi_worried_child: [callback],
  ssi_session_prep: [callback],
  ssi_reaching_out: [callback],
  clinic: [{ outcome: 'booking', table: 'appointments' }],
  salon: [{ outcome: 'booking', table: 'appointments' }],
  restaurant: [{ outcome: 'booking', table: 'reservations' }],
  real_estate: [
    { outcome: 'booking', table: 'site_visits' },
    { outcome: 'enquiry_left', table: 'leads' },
  ],
  coaching: [
    {
      outcome: 'enquiry_left',
      table: 'admissions_enquiries',
      gentle_only: true,
    },
  ],
  gym: [{ outcome: 'booking', table: 'bookings' }],
  practice: [callback],
  finance_legal: [{ outcome: 'enquiry_left', table: 'leads' }],
};

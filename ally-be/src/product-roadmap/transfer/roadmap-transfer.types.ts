/**
 * Handing over and claiming a Roadmap card or draft (2026-12-02): the wire shapes. A card's holder
 * is its builder (`builder_sessions.leadUserId`), a draft's its author (`builder_sessions.createdBy`).
 */

export type TransferSubject = 'card' | 'draft';
export type TransferKind = 'handover' | 'claim';
export type TransferStatus =
  | 'pending'
  | 'accepted'
  | 'declined'
  | 'cancelled'
  | 'superseded';

export const TRANSFER_SUBJECTS: readonly TransferSubject[] = ['card', 'draft'];
export const TRANSFER_KINDS: readonly TransferKind[] = ['handover', 'claim'];
export const TRANSFER_STATUSES: readonly TransferStatus[] = [
  'pending',
  'accepted',
  'declined',
  'cancelled',
  'superseded',
];

export interface TransferPerson {
  id: number;
  name: string;
}

export interface TransferView {
  id: string;
  subject: TransferSubject;
  /** The card's or draft's code as stored (`OPP-0206`), the same as other responses. */
  code: string;
  title: string;
  kind: TransferKind;
  /** The holder when asked; null when the card had no builder. */
  from: TransferPerson | null;
  /** Who would hold it after. */
  to: TransferPerson;
  requestedBy: TransferPerson;
  /** Who must accept; null when it applied at once. */
  recipient: TransferPerson | null;
  status: TransferStatus;
  createdAt: string;
  decidedAt: string | null;
}

export type TransferRequestBody =
  | { kind: 'handover'; toUserId: number }
  | { kind: 'claim' };

/** A `roadmap_transfers` row as raw SQL returns it. */
export interface TransferRow {
  id: string;
  subject: TransferSubject;
  opportunityId: string | null;
  sessionId: string | null;
  code: string;
  kind: TransferKind;
  fromUserId: number | null;
  toUserId: number;
  requestedBy: number;
  recipientId: number | null;
  status: TransferStatus;
  createdAt: Date | string;
  decidedAt: Date | string | null;
  decidedBy: number | null;
}

/** Someone on the Roadmap who can take a card or draft over (Idea role and up). */
export interface RoadmapPerson {
  id: number;
  name: string;
  role: 'idea' | 'builder' | 'owner';
}

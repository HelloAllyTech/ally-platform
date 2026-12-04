/**
 * MD1: the care-team assistant's screens on the assistant home.
 *
 * COPY: approved 4 Dec 2026 (TEXTS-MD1.md).
 */
export const MD1 = {
  /** Channels: in place of the public page, bubble, own address and WhatsApp. */
  internalOnly: {
    title: "Only your staff",
    body: "This is a care team assistant, so only the staff you invite from your organisation can use it. It has no public page, website bubble, web address of its own or WhatsApp number.",
  },
  /** Who can use it: the one choice, locked. */
  access: "Staff of your organisation you've invited. This can't be changed.",
  /** How it works: memory, locked. */
  memory: "A care team assistant never remembers people between chats.",
  /** Safety: the clinical lead's approval and the crisis procedure. */
  panel: {
    title: "Clinical lead",
    hint: "Your clinical lead approves the documents before staff are answered from them.",
    lead: "Clinical lead: {name}",
    noLead: "No clinical lead yet.",
    approved: "Approved by {name} on {date}.",
    notApproved:
      "Not approved yet. Staff aren't answered until your clinical lead approves the documents.",
    waiting: "{n} new or changed documents wait for approval. Staff aren't answered from them yet.",
    documentsLabel: "Documents",
    approvedBadge: "Approved",
    waitingBadge: "Waiting",
    nameLabel: "Clinical lead's name",
    tick: "I'm the clinical lead, or approve for them: these documents are right for our staff to use.",
    approve: "Approve the documents",
    approving: "Approving…",
    noDocuments: "Add your documents in What it knows first.",
    procedureLabel: "Supervisor and crisis procedure",
    procedureHint:
      'Shown to staff, after "Contact your supervisor and follow your crisis procedure now", when they describe a client at risk.',
    save: "Save",
    saved: "Saved.",
    failed: "That didn't save. Try again.",
  },
} as const;

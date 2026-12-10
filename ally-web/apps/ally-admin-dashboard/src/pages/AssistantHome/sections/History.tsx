import React from "react";

import { ChangeCentre } from "@components/assistant-workspace";
import { ChatbotStatus } from "@types";

import { STRUCTURE } from "../copy/structure";
import { SectionHead } from "../fields";

import type { SectionProps } from "./props";

/**
 * History: every change to this good bot, settings and knowledge, newest first, with who made it
 * and one button per row (Undo, or Restore this version). Once it is live it also holds "Waiting
 * to go live". It was a button and a drawer on the Edit screen; a tab of its own, it works from
 * anywhere in the home, for anyone who can see the good bot (viewers read it, editors undo).
 */
export const HistorySection: React.FC<SectionProps> = ({ bot, canEdit }) => (
  <div className="ally-home__stack" data-testid="history">
    <SectionHead title={STRUCTURE.sections.history} subtitle={STRUCTURE.subtitles.history} />
    <ChangeCentre chatbotId={bot.id} canEdit={canEdit} live={bot.status === ChatbotStatus.LIVE} />
  </div>
);

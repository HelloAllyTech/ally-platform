/**
 * The existing learning screens, re-exported as panels for the Learning hub. Each is the same screen
 * its sidebar item opens, shown without its own page title (the section header stands in for it).
 * Nothing here changes what a screen does.
 */
import React from "react";

import { CharacterLibrary } from "../../CharacterLibrary/CharacterLibrary";
import { Competencies } from "../../Competencies/Competencies";
import { ComponentLibrary } from "../../ComponentLibrary/ComponentLibrary";
import { CourseCopilotSessions } from "../../CourseCopilot/CourseCopilotSessions";
import { DebriefsHome } from "../../Debriefs/home/DebriefsHome";
import { EventManagement } from "../../EventManagement/EventManagement";
import { RoleplaySessionLogs } from "../../RoleplaySessionLogs/RoleplaySessionLogs";
import { SimulationStudio } from "../../SimulationStudio/SimulationStudio";
import { UserBadges } from "../../UserBadges/UserBadges";

export const CoursesPanel: React.FC = () => <SimulationStudio embedded tab="courses" />;
export const CopilotPanel: React.FC = () => <CourseCopilotSessions embedded />;
export const TracksPanel: React.FC = () => <SimulationStudio embedded tab="tracks" />;
export const RoleplaysPanel: React.FC = () => <SimulationStudio embedded tab="simulations" />;
export const CasesPanel: React.FC = () => <SimulationStudio embedded tab="cases" />;
export const EventsPanel: React.FC = () => <EventManagement embedded />;
export const CharactersPanel: React.FC = () => <CharacterLibrary embedded />;
export const CompetenciesPanel: React.FC = () => <Competencies embedded />;
export const ComponentsPanel: React.FC = () => <ComponentLibrary embedded />;
export const LogsPanel: React.FC = () => <RoleplaySessionLogs embedded />;
export const DebriefsPanel: React.FC = () => <DebriefsHome embedded />;
export const BadgesPanel: React.FC = () => <UserBadges embedded />;

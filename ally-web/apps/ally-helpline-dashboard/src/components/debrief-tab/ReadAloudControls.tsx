import { FC, createContext, useContext } from "react";

import { Pause, Play, Square, Volume2 } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Button, Select } from "@ally-ui-mono/design-system";

import { READ_ALOUD_SPEEDS, ReadAloud, ReadAloudSpeed } from "./useDebriefReadAloud";

/** The debrief's read-aloud, shared by the header bar and every card. */
export const ReadAloudContext = createContext<ReadAloud | null>(null);

/**
 * "Listen all" in the header strip: plays every card in order, with pause,
 * stop and speed (0.75 / 1 / 1.25×). Audio is never the only way to the
 * content; on an error the cards stay as they are.
 */
export const ListenAllBar: FC<{ sections: string[] }> = ({ sections }) => {
  const { t } = useTranslation();
  const ra = useContext(ReadAloudContext);
  if (!ra || !sections.length) return null;
  const active = ra.status === "playing" || ra.status === "paused" || ra.status === "loading";
  return (
    <div data-testid="debrief-listen-all" className="flex flex-wrap items-center gap-1">
      {!active && (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => ra.play(sections)}
          icon={<Volume2 aria-hidden="true" className="h-4 w-4" />}
        >
          {t("postSim.debriefCards.listen.all")}
        </Button>
      )}
      {ra.status === "playing" && (
        <Button
          variant="secondary"
          size="sm"
          onClick={ra.pause}
          icon={<Pause aria-hidden="true" className="h-4 w-4" />}
        >
          {t("postSim.debriefCards.listen.pause")}
        </Button>
      )}
      {ra.status === "paused" && (
        <Button
          variant="secondary"
          size="sm"
          onClick={ra.resume}
          icon={<Play aria-hidden="true" className="h-4 w-4" />}
        >
          {t("postSim.debriefCards.listen.resume")}
        </Button>
      )}
      {active && (
        <Button
          variant="secondary"
          size="sm"
          onClick={ra.stop}
          icon={<Square aria-hidden="true" className="h-4 w-4" />}
        >
          {t("postSim.debriefCards.listen.stop")}
        </Button>
      )}
      <div className="flex items-center gap-1 font-primary text-xs text-white">
        <span aria-hidden="true">{t("postSim.debriefCards.listen.speed")}</span>
        <Select
          aria-label={t("postSim.debriefCards.listen.speed")}
          value={String(ra.speed)}
          onValueChange={value => ra.setSpeed(Number(value) as ReadAloudSpeed)}
          options={READ_ALOUD_SPEEDS.map(s => ({ value: String(s), label: `${s}×` }))}
        />
      </div>
    </div>
  );
};

/** The live status line: getting audio ready, or why it stopped. */
export const ReadAloudStatusLine: FC = () => {
  const { t } = useTranslation();
  const ra = useContext(ReadAloudContext);
  if (!ra || (ra.status !== "loading" && ra.status !== "error")) return null;
  return (
    <p
      role={ra.status === "error" ? "alert" : "status"}
      data-testid="debrief-listen-status"
      className="font-primary text-sm text-typography-700"
    >
      {ra.status === "error"
        ? t("postSim.debriefCards.listen.error")
        : t("postSim.debriefCards.listen.loading")}
    </p>
  );
};

/** "Listen" on one card. */
export const ListenButton: FC<{ section: string; cardLabel: string }> = ({
  section,
  cardLabel,
}) => {
  const { t } = useTranslation();
  const ra = useContext(ReadAloudContext);
  if (!ra) return null;
  const reading = ra.current === section && ra.status === "playing";
  return (
    <div className="self-start">
      <Button
        variant="ghost"
        size="sm"
        data-testid="debrief-listen-card"
        aria-label={
          reading
            ? t("postSim.debriefCards.listen.pause")
            : t("postSim.debriefCards.listen.cardLabel", { card: cardLabel })
        }
        onClick={() => (reading ? ra.pause() : ra.play([section]))}
        icon={
          reading ? (
            <Pause aria-hidden="true" className="h-3.5 w-3.5" />
          ) : (
            <Volume2 aria-hidden="true" className="h-3.5 w-3.5" />
          )
        }
      >
        {reading ? t("postSim.debriefCards.listen.pause") : t("postSim.debriefCards.listen.card")}
      </Button>
    </div>
  );
};

/** A ring on the card being read, so the eye can follow the voice. */
export const useIsBeingRead = (section: string) => {
  const ra = useContext(ReadAloudContext);
  return !!ra && ra.current === section && ra.status !== "idle" && ra.status !== "error";
};

/** True while read-aloud is reading any of these sections (a collapsed card opens). */
export const useIsAnyBeingRead = (sections: string[]) => {
  const ra = useContext(ReadAloudContext);
  return (
    !!ra && ra.status !== "idle" && ra.status !== "error" && sections.includes(ra.current as string)
  );
};

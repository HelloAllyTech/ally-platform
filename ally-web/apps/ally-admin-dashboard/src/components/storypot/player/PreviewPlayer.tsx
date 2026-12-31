import React, { useEffect, useMemo, useRef, useState } from "react";

import { Pause, Play } from "lucide-react";

import { Button, Slider } from "@ally-ui-mono/design-system";
import { createPlayer, type Storyboard, type StorypotPlayer } from "@ally-ui-mono/storypot-player";
import { storypotApi } from "@api";
import { store } from "@store";

import { ensurePlayerFonts } from "./fonts";
import { sceneMoment } from "./SceneFrame";
import { useResolvedStoryboard } from "./useResolvedStoryboard";

/** The voice starts this long after its scene does. Must match the final video. */
const VOICE_LEAD_SEC = 0.3;

export interface PreviewVoiceClip {
  sceneId: string;
  clipId: string;
}

interface Copy {
  play: string;
  pause: string;
  position: string;
  seconds: (n: number) => string;
}

/**
 * The moving preview. It is drawn by the same player that makes the final video, moment by
 * moment, so the preview and the video cannot disagree. While it is not playing it shows the
 * chosen scene. With `clips` it also plays each scene's voice at the moment the video will.
 */
export const PreviewPlayer: React.FC<{
  storyboard: Storyboard;
  sceneIndex: number;
  label: string;
  videoId: string;
  /** The voice for each scene. Leave empty when the voice is silent (sample mode). */
  clips: PreviewVoiceClip[];
  copy: Copy;
}> = ({ storyboard, sceneIndex, label, videoId, clips, copy }) => {
  const stage = useRef<HTMLDivElement>(null);
  const player = useRef<StorypotPlayer | null>(null);
  const resolved = useResolvedStoryboard(storyboard);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const timeRef = useRef(0);

  const total = useMemo(
    () => storyboard.scenes.reduce((sum, scene) => sum + scene.durationMs, 0) / 1000,
    [storyboard],
  );

  // When each scene's voice starts, in seconds from the start of the video.
  const starts = useMemo(() => {
    const out: { clipId: string; at: number }[] = [];
    let at = 0;
    for (const scene of storyboard.scenes) {
      const clip = clips.find(c => c.sceneId === scene.id);
      if (clip) out.push({ clipId: clip.clipId, at: at / 1000 + VOICE_LEAD_SEC });
      at += scene.durationMs;
    }
    return out;
  }, [storyboard, clips]);

  // The sounds themselves, fetched with the person's sign-in.
  const clipKey = starts.map(s => s.clipId).join(",");
  const sounds = useRef<Record<string, HTMLAudioElement>>({});
  useEffect(() => {
    sounds.current = {};
    if (!clipKey) return undefined;
    let off = false;
    const ids = clipKey.split(",");
    const requests = ids.map(clipId =>
      store.dispatch(storypotApi.endpoints.getStorypotVoiceUrl.initiate({ videoId, clipId })),
    );
    void Promise.all(requests).then(results => {
      if (off) return;
      results.forEach((result, i) => {
        if (typeof result.data === "string") sounds.current[ids[i]] = new Audio(result.data);
      });
    });
    return () => {
      off = true;
      Object.values(sounds.current).forEach(sound => sound.pause());
      requests.forEach(request => request.unsubscribe());
    };
  }, [clipKey, videoId]);

  // A new storyboard means a new player. Playing stops: what was playing no longer exists.
  useEffect(() => {
    const el = stage.current;
    setReady(false);
    setPlaying(false);
    if (!el || !resolved) return undefined;
    let off = false;
    ensurePlayerFonts();
    createPlayer(el, resolved)
      .then(made => {
        if (off) return;
        player.current = made;
        setReady(true);
      })
      .catch(() => {
        // A half-typed scene may not draw; the last good picture stays until it does.
      });
    return () => {
      off = true;
      player.current = null;
    };
  }, [resolved]);

  // Not playing: show the chosen scene.
  useEffect(() => {
    if (!ready || playing || !resolved) return;
    const at = sceneMoment(resolved, sceneIndex);
    timeRef.current = at;
    setTime(at);
    player.current?.seek(at);
  }, [ready, playing, resolved, sceneIndex]);

  // Playing: draw the moment the clock says, and start each voice when its moment comes.
  useEffect(() => {
    if (!playing || !ready) return undefined;
    const startedAt = performance.now() - timeRef.current * 1000;
    const begun = new Set<string>();
    let frame = 0;
    const tick = () => {
      const now = (performance.now() - startedAt) / 1000;
      if (now >= total) {
        setPlaying(false);
        return;
      }
      timeRef.current = now;
      setTime(now);
      player.current?.seek(now);
      for (const start of starts) {
        const sound = sounds.current[start.clipId];
        if (!sound || begun.has(start.clipId) || now < start.at) continue;
        begun.add(start.clipId);
        const into = now - start.at;
        if (Number.isFinite(sound.duration) && into >= sound.duration) continue;
        sound.currentTime = into;
        void sound.play().catch(() => undefined);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    const playingSounds = sounds.current;
    return () => {
      cancelAnimationFrame(frame);
      Object.values(playingSounds).forEach(sound => sound.pause());
    };
  }, [playing, ready, starts, total]);

  const onPlay = () => {
    if (!playing && timeRef.current >= total - 0.2) timeRef.current = 0;
    if (!playing && time !== timeRef.current) setTime(timeRef.current);
    setPlaying(!playing);
  };

  const onScrub = (value: number) => {
    setPlaying(false);
    timeRef.current = value;
    setTime(value);
    player.current?.seek(value);
  };

  return (
    <div className="flex flex-col gap-ds-2" data-testid="storypot-preview">
      <div
        ref={stage}
        role="img"
        aria-label={label}
        className="aspect-[9/16] w-full overflow-hidden rounded-ds-control border border-ds-line bg-ds-sunken"
      />
      <div className="flex items-center gap-ds-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={!ready}
          icon={playing ? <Pause aria-hidden /> : <Play aria-hidden />}
          onClick={onPlay}
        >
          {playing ? copy.pause : copy.play}
        </Button>
        <div className="min-w-0 flex-1">
          <Slider
            aria-label={copy.position}
            value={Math.min(total, Math.round(time * 10) / 10)}
            onValueChange={onScrub}
            min={0}
            max={Math.round(total * 10) / 10}
            step={0.1}
            disabled={!ready}
            showValue
            formatValue={value => copy.seconds(Math.round(value))}
          />
        </div>
      </div>
    </div>
  );
};

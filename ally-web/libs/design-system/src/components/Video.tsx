import { useEffect, useRef, useState } from "react";

import { Pause, Play, Volume2, VolumeX } from "lucide-react";

import { Button } from "./Button";
import { cx } from "../lib/cx";

export interface VideoProps {
  src: string;
  /** Describes the video for screen readers. */
  alt?: string;
  poster?: string;
  loop?: boolean;
  /** Starts playing (muted) as soon as the video is shown. */
  autoPlay?: boolean;
  /** `cover` (default) crops to fill the box; `contain` shows the whole frame. */
  fit?: "cover" | "contain";
}

/**
 * A silent-by-default video that fills the box its parent gives it, with a play/pause button in
 * the middle and a mute button in the corner. The buttons show on hover and whenever keyboard
 * focus is inside, so touch and keyboard users reach them too.
 */
export function Video({ src, alt, poster, loop, autoPlay = false, fit = "cover" }: VideoProps) {
  const video = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (autoPlay) void video.current?.play()?.catch(() => undefined);
  }, [src, autoPlay]);

  const togglePlay = () => {
    const el = video.current;
    if (!el) return;
    if (playing) el.pause();
    else void el.play()?.catch(() => undefined);
  };
  const toggleMute = () => {
    const el = video.current;
    if (!el) return;
    el.muted = !muted;
    setMuted(!muted);
  };

  return (
    <div className="group relative h-full w-full">
      <video
        ref={video}
        src={src}
        poster={poster}
        loop={loop}
        muted={muted}
        playsInline
        aria-label={alt}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        className={cx("block h-full w-full", fit === "contain" ? "object-contain" : "object-cover")}
      />
      <span className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-ds-fast group-focus-within:opacity-100 group-hover:opacity-100">
        <Button
          variant="secondary"
          size="lg"
          iconOnly
          aria-label={playing ? "Pause video" : "Play video"}
          icon={playing ? <Pause aria-hidden /> : <Play aria-hidden />}
          onClick={togglePlay}
        />
      </span>
      <span className="absolute bottom-ds-3 right-ds-3 opacity-0 transition-opacity duration-ds-fast group-focus-within:opacity-100 group-hover:opacity-100">
        <Button
          variant="secondary"
          size="sm"
          iconOnly
          aria-label={muted ? "Unmute video" : "Mute video"}
          icon={muted ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
          onClick={toggleMute}
        />
      </span>
    </div>
  );
}

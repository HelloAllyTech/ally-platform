import { useEffect, useState } from "react";

/**
 * Browser media for the Lab's call screens: how loud a microphone is right now, the microphone
 * check before joining, and a ticking clock. Each one degrades to nothing where the browser (or
 * jsdom) lacks the API, so a missing meter never stops a call.
 */

const LEVEL_TICK_MS = 100;

/**
 * 0 to 1: how loud `track` is, about ten times a second, falling back gently so a ring or meter
 * doesn't flicker. 0 with no track, or where Web Audio is missing.
 */
export const useMicLevel = (track: MediaStreamTrack | null): number => {
  const [level, setLevel] = useState(0);
  useEffect(() => {
    setLevel(0);
    const Ctx =
      typeof window === "undefined"
        ? undefined
        : (window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
    if (!track || !Ctx || typeof MediaStream === "undefined") return undefined;
    let ctx: AudioContext | null = null;
    let timer: number | undefined;
    try {
      ctx = new Ctx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      ctx.createMediaStreamSource(new MediaStream([track])).connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      timer = window.setInterval(() => {
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (const sample of data) {
          const centred = (sample - 128) / 128;
          sum += centred * centred;
        }
        const loud = Math.min(1, Math.sqrt(sum / data.length) * 4);
        setLevel(prev => Math.max(loud, prev * 0.7));
      }, LEVEL_TICK_MS);
    } catch {
      // No meter, no harm.
    }
    return () => {
      window.clearInterval(timer);
      void ctx?.close().catch(() => undefined);
    };
  }, [track]);
  return level;
};

export type MicCheckProblem = "blocked" | "unavailable";

export interface MicCheck {
  /** Microphones the browser lists; a label is "" until the browser has been allowed. */
  devices: { id: string; label: string }[];
  /** The microphone being heard: the one picked, else the browser's default. */
  deviceId: string;
  pick: (deviceId: string) => void;
  track: MediaStreamTrack | null;
  problem: MicCheckProblem | null;
}

/**
 * The microphone check before a call: asks for the microphone, lists the ones there are and
 * listens to the one picked so a meter can show it works. Lets it go on unmount, before the call
 * takes the microphone itself.
 */
export const useMicCheck = (): MicCheck => {
  const [picked, setPicked] = useState("");
  const [active, setActive] = useState("");
  const [devices, setDevices] = useState<{ id: string; label: string }[]>([]);
  const [track, setTrack] = useState<MediaStreamTrack | null>(null);
  const [problem, setProblem] = useState<MicCheckProblem | null>(null);

  useEffect(() => {
    const media = typeof navigator === "undefined" ? undefined : navigator.mediaDevices;
    if (!media?.getUserMedia) {
      setProblem("unavailable");
      return undefined;
    }
    let cancelled = false;
    let stream: MediaStream | null = null;
    media
      .getUserMedia({ audio: picked ? { deviceId: { exact: picked } } : true })
      .then(async got => {
        if (cancelled) {
          got.getTracks().forEach(item => item.stop());
          return;
        }
        stream = got;
        const [audio] = got.getAudioTracks();
        setTrack(audio ?? null);
        setActive(audio?.getSettings?.().deviceId ?? "");
        setProblem(null);
        const listed = await media.enumerateDevices();
        if (cancelled) return;
        setDevices(
          listed
            .filter(device => device.kind === "audioinput" && device.deviceId)
            .map(device => ({ id: device.deviceId, label: device.label })),
        );
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const name = (error as { name?: string } | null)?.name;
        setTrack(null);
        setProblem(
          name === "NotAllowedError" || name === "SecurityError" ? "blocked" : "unavailable",
        );
      });
    return () => {
      cancelled = true;
      stream?.getTracks().forEach(item => item.stop());
    };
  }, [picked]);

  return { devices, deviceId: picked || active, pick: setPicked, track, problem };
};

/** `Date.now()`, again every `everyMs` while `running`. */
export const useNow = (running: boolean, everyMs = 1000): number => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!running) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => window.clearInterval(timer);
  }, [running, everyMs]);
  return now;
};

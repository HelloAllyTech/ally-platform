import { useEffect, useMemo, useState } from "react";

import type { Storyboard } from "@ally-ui-mono/storypot-player";
import { storypotApi } from "@api";
import { store } from "@store";

const PREFIX = "ingredient:";

/**
 * A storyboard names the organisation's pictures by ingredient id (`ingredient:<id>`). The
 * player can only draw a picture it can load, so this swaps each id for the picture itself,
 * fetched through the API with the person's sign-in. Returns null until every picture is ready.
 */
export function useResolvedStoryboard(storyboard: Storyboard | null): Storyboard | null {
  const ids = useMemo(() => {
    const found = new Set<string>();
    for (const scene of storyboard?.scenes ?? []) {
      if (scene.type === "image" && scene.src.startsWith(PREFIX)) {
        found.add(scene.src.slice(PREFIX.length));
      }
    }
    return [...found].sort();
  }, [storyboard]);
  const key = ids.join(",");
  const [urls, setUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!key) return undefined;
    let off = false;
    const requests = key
      .split(",")
      .map(id => store.dispatch(storypotApi.endpoints.getStorypotFileUrl.initiate(id)));
    void Promise.all(requests).then(results => {
      if (off) return;
      const next: Record<string, string> = {};
      results.forEach((result, i) => {
        if (typeof result.data === "string") next[key.split(",")[i]] = result.data;
      });
      setUrls(next);
    });
    return () => {
      off = true;
      requests.forEach(request => request.unsubscribe());
    };
  }, [key]);

  return useMemo(() => {
    if (!storyboard) return null;
    if (!ids.length) return storyboard;
    if (ids.some(id => !urls[id])) return null;
    return {
      ...storyboard,
      scenes: storyboard.scenes.map(scene =>
        scene.type === "image" && scene.src.startsWith(PREFIX)
          ? { ...scene, src: urls[scene.src.slice(PREFIX.length)] }
          : scene,
      ),
    };
  }, [storyboard, ids, urls]);
}

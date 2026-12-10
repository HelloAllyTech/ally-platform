import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";

import { hubCopy } from "../copy";

/**
 * Runs one Settings write and says how it went. The controls read the server's values, so a refused
 * write leaves them showing what is really saved, and the toast says why it was refused [BL-0062].
 */
export const runHubSave = async <T>(
  write: () => { unwrap: () => Promise<T> },
  saved: string | ((result: T) => string) = hubCopy.settings.saved,
): Promise<T | undefined> => {
  try {
    const result = await write().unwrap();
    toast.success(typeof saved === "function" ? saved(result) : saved);
    return result;
  } catch (error) {
    toast.error(hubErrorMessage(error, hubCopy.settings.saveFailed));
    return undefined;
  }
};

/** `runHubSave`, saying only whether it went through (for controls that hold their value). */
export const runHubSaveOk = async <T>(
  write: () => { unwrap: () => Promise<T> },
  saved?: string | ((result: T) => string),
): Promise<boolean> => {
  try {
    const result = await write().unwrap();
    const said = saved ?? hubCopy.settings.saved;
    toast.success(typeof said === "function" ? said(result) : said);
    return true;
  } catch (error) {
    toast.error(hubErrorMessage(error, hubCopy.settings.saveFailed));
    return false;
  }
};

/** "Data & analytics" → "data_analytics": a key for a new tag or piece. Keys never change later. */
export const keyFromName = (name: string): string => {
  const key = name
    .toLowerCase()
    .replace(/&/g, " ")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/^[^a-z]+/, "");
  return key.slice(0, 60);
};

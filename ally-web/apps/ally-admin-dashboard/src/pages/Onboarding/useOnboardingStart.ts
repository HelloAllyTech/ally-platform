import { COPY } from "./copy";
import { isUploadFailure, uploadErrorText } from "../../components/knowledge-book/upload";

export const errorText = (error: unknown): string => {
  // RX1 F2: an upload says which step failed and why.
  if (isUploadFailure(error)) return uploadErrorText(error, COPY.problems.generic);
  const data = (error as { data?: { message?: unknown } })?.data;
  return typeof data?.message === "string" ? data.message : COPY.problems.generic;
};

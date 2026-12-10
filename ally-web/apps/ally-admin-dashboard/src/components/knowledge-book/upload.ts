import { ACCEPT_ATTRIBUTES, DOCUMENT_UPLOAD_FORMATS } from "../../constants/file";

export type KnowledgeFileFormat = keyof typeof DOCUMENT_UPLOAD_FORMATS;

/** The documents a good bot can learn from: PDF, Word and EPUB. */
export const KNOWLEDGE_FILE_ACCEPT = [
  ACCEPT_ATTRIBUTES.PDF,
  ACCEPT_ATTRIBUTES.DOCX,
  ACCEPT_ATTRIBUTES.EPUB,
].join(",");

/** Which format a file is, by its type or extension (browsers report .epub loosely). */
export const knowledgeFormatOf = (file: File): KnowledgeFileFormat | null => {
  const name = file.name.toLowerCase();
  return (
    (Object.keys(DOCUMENT_UPLOAD_FORMATS) as KnowledgeFileFormat[]).find(
      key =>
        file.type === DOCUMENT_UPLOAD_FORMATS[key].mime ||
        DOCUMENT_UPLOAD_FORMATS[key].extensions.some(ext => name.endsWith(ext)),
    ) ?? null
  );
};

/** A website's title before it is read: its address without the scheme, www or a closing slash. */
export const websiteTitle = (address: string): string =>
  address.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");

/**
 * Step 2 of a Handbook upload: `PUT` the file's bytes to the presigned address over XHR (fetch
 * cannot report bytes sent, and the page shows each file's progress).
 *
 * What goes on the wire, and what must not:
 *  - the body is the file itself (`xhr.send(file)`), NOT a `FormData`: multipart would carry the
 *    original filename in its part header, which the owner's rule forbids;
 *  - the only header is `Content-Type`, set to what the server told us (it is part of the
 *    signature);
 *  - no `Authorization`: this goes to the storage host, which must never see the admin's token.
 *
 * Errors are fixed words with a status; nothing about the file is ever put in one.
 */

export class PutError extends Error {
  constructor(readonly status: number) {
    super("upload_failed");
    this.name = "PutError";
  }
}

export interface PutHandle {
  promise: Promise<void>;
  abort: () => void;
}

export const putFile = (
  uploadUrl: string,
  file: Blob,
  contentType: string,
  onProgress?: (fraction: number) => void,
): PutHandle => {
  const xhr = new XMLHttpRequest();
  const promise = new Promise<void>((resolve, reject) => {
    xhr.open("PUT", uploadUrl);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.onprogress = event => {
      if (event.lengthComputable && event.total > 0) onProgress?.(event.loaded / event.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new PutError(xhr.status));
    };
    xhr.onerror = () => reject(new PutError(0));
    xhr.onabort = () => reject(new PutError(0));
    xhr.send(file);
  });
  return { promise, abort: () => xhr.abort() };
};

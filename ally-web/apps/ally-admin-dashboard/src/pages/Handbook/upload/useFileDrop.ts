import { useEffect, useState, type RefObject } from "react";

const hasFiles = (event: DragEvent): boolean =>
  Array.from(event.dataTransfer?.types ?? []).includes("Files");

/**
 * Files dropped anywhere on `target` (the whole Handbook page, so both tabs take a drop). Returns
 * whether a file is being dragged over it, for the "Drop to add" veil. Only real files count: a
 * dragged piece of text or a link does nothing.
 */
export const useFileDrop = (
  target: RefObject<HTMLElement | null>,
  onFiles: (files: File[]) => void,
): boolean => {
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const node = target.current;
    if (!node) return undefined;
    // dragenter/dragleave also fire for every child crossed: count them, or the veil flickers.
    let depth = 0;

    const enter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth += 1;
      setDragging(true);
    };
    const over = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    };
    const leave = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      // Without this the browser would open the file in the tab and the page would be gone.
      event.preventDefault();
      depth = 0;
      setDragging(false);
      onFiles(Array.from(event.dataTransfer?.files ?? []));
    };

    node.addEventListener("dragenter", enter);
    node.addEventListener("dragover", over);
    node.addEventListener("dragleave", leave);
    node.addEventListener("drop", drop);
    return () => {
      node.removeEventListener("dragenter", enter);
      node.removeEventListener("dragover", over);
      node.removeEventListener("dragleave", leave);
      node.removeEventListener("drop", drop);
    };
  }, [target, onFiles]);

  return dragging;
};

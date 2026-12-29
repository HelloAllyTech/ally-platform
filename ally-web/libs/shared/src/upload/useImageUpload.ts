import { useCallback, useEffect, useState } from "react";

import axios from "axios";
import { toast } from "sonner";

import type { UseFormReturn } from "react-hook-form";

export interface ImageUploadRequest {
  fileName: string;
  fileSize: number;
  contentType: string;
}

export interface UseImageUploadOptions {
  /** The form that should learn the uploaded address (marked dirty), when there is one. */
  formMethods?: UseFormReturn<any>;
  /** The field on `details` (and in the form) that holds the picture's address. */
  uploadId: string;
  /** Asks the server for a presigned upload address for this file. */
  onUpload: (payload: ImageUploadRequest) => Promise<any>;
  /** The record whose `[uploadId]` is the picture shown first. */
  details: any;
  /** Called when a chosen file is turned down (wrong shape or too big). */
  onFailed?: () => void;
}

const ASPECT_RATIO_TOLERANCE = 0.01;
const PROFILE_ASPECT_RATIO = 1 / 1;
const MAX_FILE_SIZE = 2 * 1024 * 1024; // 2MB
const IMAGE_TYPES = ["image/jpeg", "image/png"];

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "";

const uploadToS3 = async (file: File, uploadUrl: string) => {
  try {
    const response = await axios.put(uploadUrl, file, { headers: { "Content-Type": file.type } });
    if (response.status !== 200) throw new Error("fileUploadFailed");
    return true;
  } catch (error) {
    toast.error("fileUploadFailed");
    throw error;
  }
};

/**
 * The checking and sending behind a picture slot: only a square JPEG or PNG under 2MB is accepted,
 * it goes to the presigned address the server gives, and the form (if any) is told the new address.
 * Pair it with the design system's `ImagePicker`: `{ previewUrl, pick, remove }` are its
 * `src`, `onFile` and `onRemove`.
 */
export const useImageUpload = ({
  formMethods,
  uploadId,
  onUpload,
  details,
  onFailed,
}: UseImageUploadOptions) => {
  const [previewUrl, setPreviewUrl] = useState<string>("");

  useEffect(() => {
    setPreviewUrl(details?.[uploadId]);
  }, [details, uploadId]);

  const remove = useCallback(() => {
    if (!isNonEmptyString(previewUrl)) return;
    setPreviewUrl("");
    formMethods?.setValue(uploadId, null, { shouldDirty: true });
  }, [previewUrl, formMethods, uploadId]);

  const send = async (file: File) => {
    const response = await onUpload({
      fileName: file.name,
      fileSize: file.size,
      contentType: file.type,
    });
    await uploadToS3(file, response.data.presignedUrl);
    formMethods?.setValue(
      uploadId,
      uploadId === "profileImageUrl" ? response.data.profileImageUrl : response.data.logoUrl,
      { shouldDirty: true },
    );
    setPreviewUrl(response.data[uploadId]);
  };

  const pick = useCallback(
    (file: File) => {
      if (!IMAGE_TYPES.includes(file.type)) {
        toast.error("File must be JPEG or PNG.");
        return;
      }
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = async () => {
        const aspectRatio = img.width / img.height;
        if (Math.abs(aspectRatio - PROFILE_ASPECT_RATIO) > ASPECT_RATIO_TOLERANCE) {
          URL.revokeObjectURL(objectUrl);
          onFailed?.();
          toast.error("Please upload an image with the correct aspect ratio");
          return;
        }
        if (file.size > MAX_FILE_SIZE) {
          URL.revokeObjectURL(objectUrl);
          onFailed?.();
          toast.error("File must be under 2MB.");
          return;
        }
        try {
          await send(file);
        } catch {
          URL.revokeObjectURL(objectUrl);
          toast.error("Failed to upload image");
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        toast.error("Failed to load image");
      };
      img.src = objectUrl;
    },
    // `send` closes over the latest options; the handlers above only run on a pick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [formMethods, uploadId, onUpload, onFailed],
  );

  return { previewUrl, pick, remove };
};

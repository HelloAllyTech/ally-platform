import { ImagePicker } from "@ally-ui-mono/design-system";
import { useImageUpload, type ImageUploadRequest } from "@ally-ui-mono/shared";

import type { UseFormReturn } from "react-hook-form";

interface ImageUploadFieldProps {
  formMethods?: UseFormReturn<any>;
  /** The form field and `details` key that hold the picture's address. */
  uploadId: string;
  uploadTitle?: string;
  uploadHint?: string;
  uploadButtonName?: string;
  removeLabel?: string;
  onUpload: (payload: ImageUploadRequest) => Promise<any>;
  details: any;
  onFailed?: () => void;
}

/** A picture slot wired to the upload: the design system's ImagePicker driven by useImageUpload. */
export const ImageUploadField = ({
  formMethods,
  uploadId,
  uploadTitle = "Image",
  uploadHint = "PNG or JPG files only 1:1 ratio (max 2mb)",
  uploadButtonName = "Upload",
  removeLabel = "Remove image",
  onUpload,
  details,
  onFailed,
}: ImageUploadFieldProps) => {
  const { previewUrl, pick, remove } = useImageUpload({
    formMethods,
    uploadId,
    onUpload,
    details,
    onFailed,
  });
  return (
    <ImagePicker
      src={previewUrl}
      shape={uploadId === "profileImageUrl" ? "circle" : "square"}
      title={uploadTitle}
      hint={uploadHint}
      buttonLabel={uploadButtonName}
      removeLabel={removeLabel}
      onFile={pick}
      onRemove={remove}
    />
  );
};

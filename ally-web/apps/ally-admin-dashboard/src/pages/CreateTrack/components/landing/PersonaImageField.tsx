import { FC, useRef } from "react";

import { toast } from "sonner";

import { Button as DsButton } from "@ally-ui-mono/design-system";
import { CustomImage } from "@ally-ui-mono/ui-shared";
import { Trash } from "@assets";
import { Button } from "@components";
import { courseSlotPrefix, ImageSourceField, useCourseImage } from "@components/image-studio";
import { ButtonVariant } from "@components/types";
import { en } from "@constants";
import { ImagePersonaContext, LANDING_LIMITS } from "@types";

import { labelClass } from "./LandingFields";
import { useTrackMediaUpload } from "../../useTrackMediaUpload";

interface PersonaImageFieldProps {
  imageUrl: string | null;
  onChange: (imageUrl: string | null) => void;
  /** Image Studio: who the portrait is of. */
  persona?: ImagePersonaContext & {
    descriptor?: string | null;
    /** A Character Library character: their Appearance line keeps the face consistent. */
    characterId?: string | null;
  };
}

/** Persona image: the course cover's two-step upload (`useTrackMediaUpload`), at avatar size. */
export const PersonaImageField: FC<PersonaImageFieldProps> = ({ imageUrl, onChange, persona }) => {
  const copy = en.courseLanding.hero.personaImage;
  const course = useCourseImage();
  const { upload, isUploading } = useTrackMediaUpload();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error(copy.notAnImage);
      return;
    }
    const publicUrl = await upload(file, "image");
    if (publicUrl && publicUrl.length <= LANDING_LIMITS.personaImageUrlMax) onChange(publicUrl);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return (
    <div className="flex flex-col gap-2">
      <span className={labelClass}>{copy.label}</span>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label={copy.label}
        onChange={event => void handleFile(event)}
      />
      <ImageSourceField
        slotKind="persona_portrait"
        slotKey={`${courseSlotPrefix(course.trackId)}:landing:persona`}
        context={{
          ...(persona?.descriptor ? { text: persona.descriptor } : {}),
          persona: { ...(persona?.name ? { name: persona.name } : {}) },
        }}
        castCharacterIds={persona?.characterId ? [persona.characterId] : undefined}
        disabled={isUploading}
        onAccept={image => {
          if (image.url.length <= LANDING_LIMITS.personaImageUrlMax) onChange(image.url);
        }}
      >
        {imageUrl ? (
          <div className="flex items-center gap-3">
            <div className="w-16 h-16 rounded-full overflow-hidden bg-gray-100">
              <CustomImage src={imageUrl} alt={copy.alt} className="w-full h-full object-cover" />
            </div>
            <div className="flex flex-col gap-2">
              <Button
                variant={ButtonVariant.SECONDARY}
                className="!h-9 text-sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
              >
                {isUploading ? copy.uploading : copy.replace}
              </Button>
              <DsButton
                variant="danger"
                size="sm"
                icon={<Trash className="w-3.5 h-3.5" />}
                onClick={() => onChange(null)}
              >
                {copy.remove}
              </DsButton>
            </div>
          </div>
        ) : (
          <div className="flex flex-col">
            <DsButton
              variant="secondary"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
            >
              {isUploading ? copy.uploading : copy.upload}
            </DsButton>
          </div>
        )}
      </ImageSourceField>
    </div>
  );
};

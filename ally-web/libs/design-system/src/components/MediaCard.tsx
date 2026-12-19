import type { ReactNode } from "react";

/** Image-led card for courses, tracks and scenarios. The image needs real alt text, or `alt=""` when decorative. */
export function MediaCard({
  title,
  description,
  imageUrl,
  alt,
  footer,
  onClick,
}: {
  title: string;
  description?: string;
  imageUrl?: string;
  alt: string;
  footer?: ReactNode;
  onClick?: () => void;
}) {
  const body = (
    <>
      {imageUrl ? (
        <img src={imageUrl} alt={alt} className="aspect-video w-full object-cover" />
      ) : (
        <div aria-hidden className="aspect-video w-full bg-ds-sunken" />
      )}
      <div className="flex flex-col gap-ds-1 p-ds-4 text-left">
        <h3 className="ds-type-h4 text-ds-ink">{title}</h3>
        {description && <p className="ds-type-body-compact text-ds-muted">{description}</p>}
        {footer}
      </div>
    </>
  );
  const cls = "overflow-hidden rounded-ds-card border border-ds-line bg-ds-surface";
  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      className={`${cls} w-full transition-[transform,border-color] duration-ds-base ease-ds-liquid hover:-translate-y-0.5 hover:border-ds-line-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-accent`}
    >
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

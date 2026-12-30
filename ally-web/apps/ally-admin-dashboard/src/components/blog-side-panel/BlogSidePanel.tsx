import React, { useCallback, useEffect, useMemo, useState } from "react";

import axios from "axios";
import { toast } from "sonner";

import {
  Button as DsButton,
  FilePicker,
  Input,
  Swatch,
  Textarea,
  blogCoverColors,
} from "@ally-ui-mono/design-system";
import { BlogPost, useGetBlogImageUploadUrlMutation } from "@api";
import { DoubleArrowRight } from "@assets";
import { ActionConfirmationPopup, Button } from "@components";
import { BlogPostPreview } from "@components/blog-post-preview";
import { useLabelledControl } from "@components/form-label";
import { RichTextEditor } from "@components/rich-text-editor";
import { ButtonVariant } from "@components/types";
import { en } from "@constants";

export interface BlogFormValues {
  title: string;
  slug: string;
  tldr: string;
  body: string;
  tags: string[];
  authorName: string;
  headerImageUrl: string;
  coverColor: string;
}

interface BlogSidePanelProps {
  selectedBlog: BlogPost | null;
  isOpen: boolean;
  onClose: () => void;
  // Persist the post. `publish` decides the resulting status; `keepEditing` leaves the panel open.
  onSave: (values: BlogFormValues, publish: boolean, keepEditing?: boolean) => Promise<void>;
  isSaving?: boolean;
}

const ACCEPTED_IMAGE_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/svg+xml",
];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // keep in sync with the backend cap

// Fills the public blog shows in place of a header image; the first is the default. The colours
// live in the design-system library (kept in step with BLOG_DEFAULT_COVER_COLOR in ally-be).
export const BLOG_COVER_COLORS = blogCoverColors;

const DEFAULT_COVER_COLOR = BLOG_COVER_COLORS[0].value;

const EMPTY_FORM: BlogFormValues = {
  title: "",
  slug: "",
  tldr: "",
  body: "",
  tags: [],
  authorName: "",
  headerImageUrl: "",
  coverColor: DEFAULT_COVER_COLOR,
};

const toForm = (blog: BlogPost | null): BlogFormValues =>
  blog
    ? {
        title: blog.title ?? "",
        slug: blog.slug ?? "",
        tldr: blog.tldr ?? "",
        body: blog.body ?? "",
        tags: blog.tags ?? [],
        authorName: blog.authorName ?? "",
        headerImageUrl: blog.headerImageUrl ?? "",
        coverColor: blog.coverColor || DEFAULT_COVER_COLOR,
      }
    : { ...EMPTY_FORM };

interface FieldProps {
  label: string;
  required?: boolean;
  children: React.ReactNode;
  hint?: string;
}

const Field: React.FC<FieldProps> = ({ label, required, children, hint }) => {
  const { htmlFor, control } = useLabelledControl(children);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium text-typography-800">
        {label}
        {required && <span className="text-red-600 ml-1">*</span>}
      </label>
      {control}
      {hint && <span className="text-xs text-typography-400">{hint}</span>}
    </div>
  );
};

export const BlogSidePanel: React.FC<BlogSidePanelProps> = ({
  selectedBlog,
  isOpen,
  onClose,
  onSave,
  isSaving = false,
}) => {
  const [form, setForm] = useState<BlogFormValues>(EMPTY_FORM);
  const [tagInput, setTagInput] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [showConfirmClose, setShowConfirmClose] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  const [getUploadUrl] = useGetBlogImageUploadUrlMutation();

  useEffect(() => {
    if (!isOpen) return;
    setForm(toForm(selectedBlog));
    setTagInput("");
  }, [selectedBlog, isOpen]);

  const isEditing = !!selectedBlog?.id;

  const setField = useCallback(
    <K extends keyof BlogFormValues>(key: K, value: BlogFormValues[K]) => {
      setForm(prev => ({ ...prev, [key]: value }));
    },
    [],
  );

  const isValid = useMemo(() => form.title.trim().length > 0, [form.title]);

  const isDirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(toForm(selectedBlog)),
    [form, selectedBlog],
  );

  const commitTag = useCallback(() => {
    const value = tagInput.trim();
    if (!value) return;
    setForm(prev => (prev.tags.includes(value) ? prev : { ...prev, tags: [...prev.tags, value] }));
    setTagInput("");
  }, [tagInput]);

  const removeTag = useCallback((tag: string) => {
    setForm(prev => ({ ...prev, tags: prev.tags.filter(t => t !== tag) }));
  }, []);

  const handleHeaderImage = useCallback(
    async (file: File) => {
      if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
        toast.error("Unsupported image type. Use JPG, PNG, WEBP or SVG.");
        return;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        toast.error("Image must be 5 MB or smaller.");
        return;
      }
      setIsUploading(true);
      try {
        const { presignedUrl, imageUrl } = await getUploadUrl({
          fileName: file.name,
          fileSize: file.size,
          contentType: file.type,
        }).unwrap();
        await axios.put(presignedUrl, file, { headers: { "Content-Type": file.type } });
        setField("headerImageUrl", imageUrl);
        toast.success("Header image uploaded.");
      } catch {
        toast.error("Failed to upload image.");
      } finally {
        setIsUploading(false);
      }
    },
    [getUploadUrl, setField],
  );

  // Upload handler for inline images inside the rich-text body.
  const handleBodyImageUpload = useCallback(
    async (file: File): Promise<string | null> => {
      if (!ACCEPTED_IMAGE_TYPES.includes(file.type) || file.size > MAX_IMAGE_BYTES) {
        toast.error("Image must be JPG/PNG/WEBP/SVG and 5 MB or smaller.");
        return null;
      }
      try {
        const { presignedUrl, imageUrl } = await getUploadUrl({
          fileName: file.name,
          fileSize: file.size,
          contentType: file.type,
        }).unwrap();
        await axios.put(presignedUrl, file, { headers: { "Content-Type": file.type } });
        return imageUrl;
      } catch {
        toast.error("Failed to upload image.");
        return null;
      }
    },
    [getUploadUrl],
  );

  const handleClose = useCallback(() => {
    if (isDirty) setShowConfirmClose(true);
    else onClose();
  }, [isDirty, onClose]);

  const handleSave = useCallback(
    (publish: boolean, keepEditing = false) => {
      if (!isValid) return;
      void onSave(form, publish, keepEditing);
    },
    [form, isValid, onSave],
  );

  const isPublished = selectedBlog?.status === "PUBLISHED";

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex">
      <div className="flex-1 bg-black bg-opacity-50" onClick={handleClose} />
      <div className="w-full md:w-[55%] md:min-w-[720px] bg-white shadow-xl border-l border-border-light flex flex-col">
        <div className="flex items-center justify-between p-4 md:p-6">
          <DsButton
            variant="ghost"
            onClick={handleClose}
            icon={<DoubleArrowRight width={14} height={14} />}
          >
            {isEditing ? "Edit Post" : "New Post"}
          </DsButton>
          {selectedBlog && (
            <span
              className={`text-xs px-2 py-1 rounded-full ${
                selectedBlog.status === "PUBLISHED"
                  ? "bg-green-100 text-green-700"
                  : "bg-gray-100 text-typography-600"
              }`}
            >
              {selectedBlog.status === "PUBLISHED" ? "Published" : "Draft"}
            </span>
          )}
        </div>

        <div className="flex-1 min-h-0 px-4 md:px-10 pt-2 overflow-y-auto custom-scrollbar space-y-4">
          <div>
            <Input
              type="text"
              aria-label="Post title"
              value={form.title}
              onChange={e => setField("title", e.target.value)}
              placeholder="Post title"
            />
          </div>

          <Field label="Slug" hint="Leave blank to auto-generate from the title.">
            <Input
              id="blog-slug"
              aria-label="Slug"
              value={form.slug}
              onChange={e => setField("slug", e.target.value)}
              placeholder="my-post-slug"
            />
          </Field>

          <Field label="Author name" hint="Shown as the byline on the public post.">
            <Input
              id="blog-author-name"
              aria-label="Author name"
              value={form.authorName}
              onChange={e => setField("authorName", e.target.value)}
              placeholder="e.g. Jane Doe"
            />
          </Field>

          <Field label="TL;DR" hint="Short summary shown in the blog listing.">
            <Textarea
              id="blog-tldr"
              aria-label="TL;DR"
              value={form.tldr}
              onChange={e => setField("tldr", e.target.value)}
              placeholder="A one or two line summary..."
              rows={3}
            />
          </Field>

          <Field label="Tags" hint="Press Enter or comma to add a tag.">
            <div>
              <Input
                id="blog-tags"
                aria-label="Tags"
                value={tagInput}
                onChange={e => setTagInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter" || e.key === ",") {
                    e.preventDefault();
                    commitTag();
                  }
                }}
                onBlur={commitTag}
                placeholder="Add a tag..."
              />
              {form.tags.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-2">
                  {form.tags.map(tag => (
                    <span
                      key={tag}
                      className="flex items-center gap-1 text-sm bg-primary-50 text-primary-700 border border-primary-200 rounded-full px-2 py-0.5"
                    >
                      {tag}
                      <DsButton
                        variant="ghost"
                        size="xs"
                        iconOnly
                        icon={<span aria-hidden>×</span>}
                        aria-label={`Remove ${tag}`}
                        onClick={() => removeTag(tag)}
                      />
                    </span>
                  ))}
                </div>
              )}
            </div>
          </Field>

          <Field label="Header image">
            <div className="flex items-center gap-4">
              {form.headerImageUrl ? (
                <img
                  src={form.headerImageUrl}
                  alt="Header preview"
                  className="h-20 w-32 object-cover rounded-md border border-border-light"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="h-20 w-32 border border-border-light"
                  style={{ backgroundColor: form.coverColor }}
                />
              )}
              <div className="flex flex-col gap-2">
                <FilePicker
                  variant="ghost"
                  size="sm"
                  label={isUploading ? "Uploading..." : "Upload image"}
                  accept={ACCEPTED_IMAGE_TYPES.join(",")}
                  disabled={isUploading}
                  onFiles={([file]) => void handleHeaderImage(file)}
                />
                {form.headerImageUrl && (
                  <div>
                    <DsButton
                      variant="ghost"
                      size="sm"
                      onClick={() => setField("headerImageUrl", "")}
                    >
                      Remove
                    </DsButton>
                  </div>
                )}
              </div>
            </div>
          </Field>

          <Field
            label="Cover colour"
            hint="Fills the cover on the blog when the post has no header image."
          >
            <div role="group" aria-label="Cover colour" className="flex flex-wrap gap-2">
              {BLOG_COVER_COLORS.map(({ value, name }) => (
                <Swatch
                  key={value}
                  color={value}
                  aria-label={name}
                  title={name}
                  selected={form.coverColor.toLowerCase() === value.toLowerCase()}
                  onClick={() => setField("coverColor", value)}
                />
              ))}
            </div>
          </Field>

          <Field label="Body">
            <RichTextEditor
              value={form.body}
              onChange={html => setField("body", html)}
              placeholder="Write the post..."
              allowImages
              onImageUpload={handleBodyImageUpload}
            />
          </Field>

          <div className="sticky bottom-0 z-10 mt-6 grid grid-cols-2 gap-3 border-t border-border-light bg-white py-4 sm:flex sm:flex-wrap sm:justify-end [&_button]:w-full sm:[&_button]:w-auto">
            <Button variant={ButtonVariant.SECONDARY} onClick={handleClose} disabled={isSaving}>
              Cancel
            </Button>
            <Button variant={ButtonVariant.SECONDARY} onClick={() => setShowPreview(true)}>
              {en.blogPostPreview.button}
            </Button>
            <Button
              variant={ButtonVariant.SECONDARY}
              onClick={() => handleSave(isPublished, true)}
              disabled={!isValid || isSaving || isUploading}
            >
              Save and keep editing
            </Button>
            {/* A published post must never be unpublished by a button that says "Save". */}
            <Button
              variant={ButtonVariant.SECONDARY}
              onClick={() => handleSave(false)}
              disabled={!isValid || isSaving || isUploading}
              title={isPublished ? "This takes the post off the public blog" : undefined}
            >
              {isPublished ? "Unpublish and save as draft" : "Save as draft"}
            </Button>
            <div className="col-span-2 sm:col-auto">
              <Button
                variant={ButtonVariant.PRIMARY}
                onClick={() => handleSave(true)}
                disabled={!isValid || isSaving || isUploading}
              >
                {isPublished ? "Update & keep published" : "Publish"}
              </Button>
            </div>
          </div>
        </div>
      </div>

      {showPreview && (
        <BlogPostPreview
          post={{
            title: form.title,
            tldr: form.tldr,
            body: form.body,
            tags: form.tags,
            coverColor: form.coverColor,
            authorName: form.authorName,
            headerImageUrl: form.headerImageUrl,
            status: isPublished ? "PUBLISHED" : "DRAFT",
            date: selectedBlog?.publishedAt ?? selectedBlog?.createdAt,
          }}
          saved={selectedBlog?.id ? { id: selectedBlog.id, slug: selectedBlog.slug } : undefined}
          unsaved={isDirty}
          onClose={() => setShowPreview(false)}
        />
      )}

      <ActionConfirmationPopup
        isOpen={showConfirmClose}
        onClose={() => setShowConfirmClose(false)}
        title="Unsaved Changes"
        description="You have unsaved changes. Are you sure you want to close?"
        primaryButton={{
          label: "Close Anyway",
          onClick: () => {
            setShowConfirmClose(false);
            onClose();
          },
        }}
        secondaryButton={{ label: "Keep Editing", onClick: () => setShowConfirmClose(false) }}
      />
    </div>
  );
};

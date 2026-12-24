import React, { useState } from "react";

import { toast } from "sonner";

import { Field, Input, RadioGroup, Textarea } from "@ally-ui-mono/design-system";
import {
  DirectoryEntry,
  DirectoryVisibility,
  useCreateDirectoryEntryMutation,
  useUpdateDirectoryEntryMutation,
} from "@api";
import { Button } from "@components/button";
import { ButtonVariant } from "@components/types";

import { DIR, splitList } from "./copy";
import { errMsg, Modal } from "./ui";

const F = DIR.entry.form;

/** Add an entry, or edit one the caller owns. New entries start private. */
export const EntryDialog: React.FC<{
  entry?: DirectoryEntry;
  onClose: () => void;
}> = ({ entry, onClose }) => {
  const [create, { isLoading: creating }] = useCreateDirectoryEntryMutation();
  const [update, { isLoading: updating }] = useUpdateDirectoryEntryMutation();
  const [form, setForm] = useState({
    title: entry?.title ?? "",
    organization: entry?.organization ?? "",
    category: entry?.category ?? "",
    description: entry?.description ?? "",
    websiteUrl: entry?.websiteUrl ?? "",
    phone: entry?.phone ?? "",
    email: entry?.email ?? "",
    address: entry?.address ?? "",
    city: entry?.city ?? "",
    region: entry?.region ?? "",
    country: entry?.country ?? "",
    tags: (entry?.tags ?? []).join(", "),
    languages: (entry?.languages ?? []).join(", "),
    visibility: (entry?.visibility ?? "private") as DirectoryVisibility,
  });
  const set =
    (key: keyof typeof form) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm(prev => ({ ...prev, [key]: event.target.value }));
  const busy = creating || updating;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.title.trim() || busy) return;
    const body = {
      ...form,
      title: form.title.trim(),
      tags: splitList(form.tags),
      languages: splitList(form.languages),
    };
    try {
      if (entry) await update({ id: entry.id, body }).unwrap();
      else await create(body).unwrap();
      toast.success(F.saved);
      onClose();
    } catch (error) {
      toast.error(errMsg(error, F.failed));
    }
  };

  const text = (
    key: keyof typeof form,
    label: string,
    extra?: { hint?: string; type?: string },
  ) => (
    <Field label={label} hint={extra?.hint}>
      <Input type={extra?.type ?? "text"} value={form[key]} onChange={set(key)} />
    </Field>
  );

  return (
    <Modal title={entry ? F.editTitle : F.addTitle} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4" data-testid="entry-form">
        <Field label={F.title}>
          <Input value={form.title} onChange={set("title")} maxLength={200} required autoFocus />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          {text("organization", F.organization)}
          {text("category", F.category, { hint: F.categoryHint })}
        </div>
        <Field label={F.description}>
          <Textarea value={form.description} onChange={set("description")} maxLength={4000} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          {text("websiteUrl", F.websiteUrl, { type: "url" })}
          {text("phone", F.phone, { type: "tel" })}
          {text("email", F.email, { type: "email" })}
          {text("address", F.address)}
          {text("city", F.city)}
          {text("region", F.region)}
          {text("country", F.country)}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {text("tags", F.tags, { hint: F.tagsHint })}
          {text("languages", F.languages, { hint: F.languagesHint })}
        </div>
        <div className="flex flex-col gap-2">
          <span className="ds-type-label text-ds-ink">{DIR.entry.visibility}</span>
          <RadioGroup
            label={DIR.entry.visibility}
            value={form.visibility}
            onValueChange={v =>
              setForm(prev => ({ ...prev, visibility: v as DirectoryVisibility }))
            }
            options={(["private", "public"] as const).map(v => ({
              value: v,
              label: v === "public" ? DIR.entry.public : DIR.entry.private,
              description: v === "public" ? DIR.entry.publicHint : DIR.entry.privateHint,
            }))}
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant={ButtonVariant.TERTIARY} onClick={onClose}>
            {F.cancel}
          </Button>
          <Button type="submit" disabled={busy || !form.title.trim()}>
            {busy ? F.saving : F.save}
          </Button>
        </div>
      </form>
    </Modal>
  );
};

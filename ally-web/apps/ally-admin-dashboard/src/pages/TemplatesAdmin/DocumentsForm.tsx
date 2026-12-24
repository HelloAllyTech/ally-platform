import React from "react";

import { Button } from "@ally-ui-mono/design-system";
import type { TemplateDocument } from "@types";

import { TEMPLATES_ADMIN_COPY as C } from "./copy";
import {
  Card,
  Field,
  issuesAt,
  issuesOn,
  Problems,
  removeAt,
  replaceAt,
  TextArea,
  TextInput,
} from "./fields";

import type { FormProps } from "./BasicsForm";

const D = C.documents;
const MAX_DOCUMENTS = 3;

/**
 * The starter documents a good bot gets as its own when it's set up from this template: up to 3,
 * a title and a text each. Removing the last one leaves the template with none.
 */
export const DocumentsForm: React.FC<FormProps> = ({ value: t, onChange, issues, meta }) => {
  const documents = t.documents ?? [];
  const setDocuments = (next: TemplateDocument[]) =>
    onChange({ ...t, documents: next.length ? next : undefined });
  const titleMax = meta.limits.document_title?.[1];
  const textMax = meta.limits.document_text?.[1];

  return (
    <div className="space-y-3 max-w-3xl" data-testid="template-documents">
      <p className="text-sm text-typography-600">{D.intro}</p>
      <p className="text-sm text-typography-600">{D.writing}</p>
      <Problems issues={issuesOn(issues, "documents")} />
      {!documents.length && <p className="text-sm">{D.none}</p>}

      {documents.map((doc, i) => {
        const at = `documents.${i}`;
        const set = (patch: Partial<TemplateDocument>) =>
          setDocuments(replaceAt(documents, i, { ...doc, ...patch }));
        return (
          <Card
            key={i}
            testId={`template-document-${i}`}
            title={doc.title || D.untitled(i + 1)}
            problems={issuesAt(issues, at).filter(x => x.severity === "error").length}
            actions={
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setDocuments(removeAt(documents, i))}
              >
                {D.remove}
              </Button>
            }
          >
            <Problems issues={issuesOn(issues, at)} />
            <Field
              label={D.title}
              hint={titleMax ? D.count(doc.title.length, titleMax) : undefined}
              issues={issuesOn(issues, `${at}.title`)}
            >
              <TextInput
                value={doc.title}
                onChange={v => set({ title: v })}
                data-testid={`document-${i}-title`}
              />
            </Field>
            <Field
              label={D.text}
              hint={textMax ? D.count(doc.text.length, textMax) : undefined}
              issues={issuesOn(issues, `${at}.text`)}
            >
              <TextArea
                value={doc.text}
                onChange={v => set({ text: v })}
                rows={12}
                testId={`document-${i}-text`}
              />
            </Field>
          </Card>
        );
      })}

      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={() => setDocuments([...documents, { title: "", text: "" }])}
        disabled={documents.length >= MAX_DOCUMENTS}
        data-testid="document-add"
      >
        {D.add}
      </Button>
    </div>
  );
};

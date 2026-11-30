import React, { useState } from "react";

import {
  OUTBOUND_PURPOSES,
  useGetContactTagsQuery,
  useGetContactsQuery,
  type ContactListItem,
  type OutboundPurpose,
} from "@api";
import { Button } from "@components/button";
import { Input } from "@components/input";
import { ButtonVariant } from "@components/types";
import { Select } from "@components/v2";

import { ContactSheet } from "./ContactSheet";
import { ImportSheet } from "./ImportSheet";
import { shortDate } from "./shared";
import { fill } from "../../copy";
import { WA_B } from "../../copy/waB";
import { Group } from "../../fields";
import { Sheet } from "../../ui/Sheet";

const t = WA_B.contacts;
const PAGE = 50;

/** The purposes a contact agreed to, as words. */
export const agreedTo = (contact: ContactListItem): string =>
  OUTBOUND_PURPOSES.filter(p => contact.consent[p] === "opted_in")
    .map(p => WA_B.purposes[p])
    .join(", ");

/**
 * WA-B §2: Channels → WhatsApp contacts. Everyone who chats with the assistant and everyone
 * imported: search, filter by tag or by what they agreed to, open one to change their name, tags
 * and details or record consent, and import a CSV with the owner's statement of how they agreed.
 */
export const ContactsPart: React.FC<{ botId: string; canEdit: boolean }> = ({ botId, canEdit }) => {
  const [search, setSearch] = useState("");
  const [tag, setTag] = useState("");
  const [agreed, setAgreed] = useState<OutboundPurpose | "">("");
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const { data: tags } = useGetContactTagsQuery(botId);
  const { data, isLoading, isError } = useGetContactsQuery({
    id: botId,
    ...(search.trim() ? { search: search.trim() } : {}),
    ...(tag ? { tags: [tag] } : {}),
    ...(agreed ? { optedInFor: agreed } : {}),
    limit,
  });
  const items = data?.items ?? [];
  const filtered = Boolean(search.trim() || tag || agreed);

  return (
    <div className="ally-home__stack" data-testid="wa-contacts">
      <Group title={t.title} hint={t.hint}>
        <div className="ally-home__row">
          <label className="ally-field">
            <span className="ally-sr-only">{t.search}</span>
            <Input
              className="ally-input !w-full"
              type="search"
              placeholder={t.search}
              value={search}
              onChange={e => setSearch(e.target.value)}
              data-testid="wa-contacts-search"
            />
          </label>
          <Select
            label={t.tag}
            value={tag}
            options={[
              { value: "", label: t.anyTag },
              ...(tags ?? []).map(x => ({ value: x.tag, label: `${x.tag} (${x.count})` })),
            ]}
            onChange={setTag}
            compact
          />
          <Select
            label={t.agreedTo}
            value={agreed}
            options={[
              { value: "", label: t.anyone },
              ...OUTBOUND_PURPOSES.map(p => ({ value: p, label: WA_B.purposes[p] })),
            ]}
            onChange={value => setAgreed(value as OutboundPurpose | "")}
            compact
          />
          {canEdit && (
            <Button
              variant={ButtonVariant.PRIMARY}
              onClick={() => setImporting(true)}
              data-testid="wa-import-open"
            >
              {t.import}
            </Button>
          )}
        </div>
        {isError ? (
          <p className="ally-error" role="alert">
            {t.loadFailed}
          </p>
        ) : isLoading ? null : items.length === 0 ? (
          <p className="ally-field__hint">{filtered ? t.emptyFiltered : t.empty}</p>
        ) : (
          <>
            <p className="ally-small">{fill(t.total, { n: data?.total ?? 0 })}</p>
            <table className="ally-table" data-testid="wa-contact-table">
              <thead>
                <tr>
                  <th scope="col">{t.columns.name}</th>
                  <th scope="col">{t.columns.number}</th>
                  <th scope="col">{t.columns.tags}</th>
                  <th scope="col">{t.columns.agreed}</th>
                  <th scope="col">{t.columns.lastChat}</th>
                </tr>
              </thead>
              <tbody>
                {items.map(contact => (
                  <tr key={contact.id} data-testid="wa-contact-row">
                    <td>
                      <Button variant={ButtonVariant.TEXT} onClick={() => setOpen(contact.id)}>
                        {contact.name ?? t.noName}
                      </Button>
                    </td>
                    <td>
                      {contact.whatsappLast4
                        ? fill(t.ending, { last4: contact.whatsappLast4 })
                        : t.notOnWhatsApp}
                    </td>
                    <td>{contact.tags.join(", ")}</td>
                    <td>{agreedTo(contact)}</td>
                    <td>{contact.lastChatAt ? shortDate(contact.lastChatAt) : t.never}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {(data?.total ?? 0) > items.length && (
              <Button variant={ButtonVariant.TEXT} onClick={() => setLimit(l => l + PAGE)}>
                {t.more}
              </Button>
            )}
          </>
        )}
      </Group>

      {open && (
        <Sheet
          label={WA_B.contact.consentTitle}
          onClose={() => setOpen(null)}
          testId="wa-contact-sheet"
        >
          <ContactSheet botId={botId} contactId={open} canEdit={canEdit} />
        </Sheet>
      )}
      {importing && (
        <Sheet
          label={WA_B.import.title}
          onClose={() => setImporting(false)}
          testId="wa-import-sheet"
        >
          <ImportSheet botId={botId} onDone={() => undefined} />
        </Sheet>
      )}
    </div>
  );
};

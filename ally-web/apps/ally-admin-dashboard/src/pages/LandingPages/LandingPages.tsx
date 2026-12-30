import { FC, useState } from "react";

import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

import {
  Button as DsButton,
  Dialog,
  Input,
  Select,
  TableBody,
  TableCell,
  TableFrame,
  TableHead,
  TableHeader,
  TableRow,
  Tag,
} from "@ally-ui-mono/design-system";
import { en } from "@constants";
import { useDocumentTitle } from "@routes/useDocumentTitle";

import { errorMessage } from "./landingPageErrors";
import { LandingPageFormDialog } from "./LandingPageFormDialog";
import {
  AdminLandingPage,
  LandingPageStatus,
  useCreateLandingPageMutation,
  useDeleteLandingPageMutation,
  useGetLandingPagesQuery,
} from "../../api/landingPages";
import { buildPublicLink } from "../../components/organization-access-details/text-helpline/helpers";

const PAGE_SIZE = 20;

type StatusFilter = "ALL" | LandingPageStatus;

const formatDate = (iso: string): string =>
  new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/**
 * The Landing pages tab: every page across organizations, and a button to make
 * a new one. Opening a page opens the editor, which is the page itself.
 */
export const LandingPages: FC = () => {
  useDocumentTitle(en.nav.items.landingPages);
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusFilter>("ALL");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<AdminLandingPage | null>(null);

  const { data, isLoading, isError, refetch } = useGetLandingPagesQuery({
    search: search.trim() || undefined,
    status: status === "ALL" ? undefined : status,
    page: 1,
    limit,
  });
  const [createPage, { isLoading: isCreating }] = useCreateLandingPageMutation();
  const [deletePage, { isLoading: isDeleting }] = useDeleteLandingPageMutation();

  const pages = data?.items ?? [];
  const total = data?.total ?? 0;

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl">Landing pages</h1>
          <p className="text-sm opacity-70">
            Public pages for a campaign. Each belongs to one organization and opens at
            /organization-code/address.
          </p>
        </div>
        <DsButton
          onClick={() => {
            setCreateError(null);
            setCreating(true);
          }}
        >
          New landing page
        </DsButton>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[240px] flex-1">
          <Input
            id="landing-pages-search"
            type="search"
            aria-label="Search landing pages"
            placeholder="Search by name or address"
            value={search}
            onChange={event => {
              setSearch(event.target.value);
              setLimit(PAGE_SIZE);
            }}
          />
        </div>
        <div className="w-40">
          <Select
            id="landing-pages-status"
            aria-label="Status"
            options={[
              { value: "ALL", label: "All" },
              { value: "PUBLISHED", label: "Live" },
              { value: "DRAFT", label: "Drafts" },
            ]}
            value={status}
            onValueChange={v => {
              setStatus(v as StatusFilter);
              setLimit(PAGE_SIZE);
            }}
          />
        </div>
      </div>

      {isLoading ? (
        <p role="status">Loading…</p>
      ) : isError ? (
        <p role="alert">
          Couldn&apos;t load the landing pages.{" "}
          <DsButton variant="link" onClick={() => refetch()}>
            Try again
          </DsButton>
        </p>
      ) : pages.length === 0 ? (
        <div className="py-12 text-center">
          <p className="text-lg">
            {search || status !== "ALL" ? "No landing pages match." : "No landing pages yet."}
          </p>
          {!search && status === "ALL" && (
            <p className="text-sm opacity-70">
              Create one to design a page parents can reach from a link.
            </p>
          )}
        </div>
      ) : (
        <>
          <TableFrame aria-label="Landing pages">
            <TableHead>
              <TableRow>
                <TableHeader>Page</TableHeader>
                <TableHeader>Organization</TableHeader>
                <TableHeader>Address</TableHeader>
                <TableHeader>Status</TableHeader>
                <TableHeader>Last edited</TableHeader>
                <TableHeader>
                  <span className="sr-only">Actions</span>
                </TableHeader>
              </TableRow>
            </TableHead>
            <TableBody>
              {pages.map(page => (
                <TableRow key={page.id}>
                  <TableCell>
                    <DsButton variant="link" onClick={() => navigate(`/landing-pages/${page.id}`)}>
                      {page.name}
                    </DsButton>
                  </TableCell>
                  <TableCell>{page.tenantName}</TableCell>
                  <TableCell>
                    <code>{page.path}</code>
                  </TableCell>
                  <TableCell>
                    {page.status === "PUBLISHED" ? (
                      <Tag tone={page.hasUnpublishedChanges ? "warning" : "success"}>
                        {page.hasUnpublishedChanges ? "Live, unpublished changes" : "Live"}
                      </Tag>
                    ) : (
                      <Tag>Draft</Tag>
                    )}
                  </TableCell>
                  <TableCell>{formatDate(page.updatedAt)}</TableCell>
                  <TableCell>
                    <span className="flex gap-2">
                      <DsButton
                        variant="ghost"
                        size="sm"
                        onClick={() => navigate(`/landing-pages/${page.id}`)}
                      >
                        Edit
                      </DsButton>
                      {page.status === "PUBLISHED" && (
                        <DsButton
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            window.open(buildPublicLink(page.path), "_blank", "noopener,noreferrer")
                          }
                        >
                          Open
                        </DsButton>
                      )}
                      <DsButton variant="ghost" size="sm" onClick={() => setPendingDelete(page)}>
                        Delete
                      </DsButton>
                    </span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </TableFrame>
          {pages.length < total && (
            <div className="text-center">
              <DsButton variant="secondary" size="sm" onClick={() => setLimit(limit + PAGE_SIZE)}>
                Load more ({total - pages.length} more)
              </DsButton>
            </div>
          )}
        </>
      )}

      <LandingPageFormDialog
        open={creating}
        mode="create"
        submitting={isCreating}
        serverError={createError}
        onClose={() => setCreating(false)}
        onSubmit={async values => {
          try {
            const created = await createPage({
              tenantId: values.tenantId,
              name: values.name,
              slug: values.slug,
              languages: values.languages,
              defaultLanguage: values.defaultLanguage,
              signUpEnabled: values.signUpEnabled,
            }).unwrap();
            setCreating(false);
            navigate(`/landing-pages/${created.id}`);
          } catch (error) {
            setCreateError(errorMessage(error, "Couldn't create the page"));
          }
        }}
      />

      <Dialog
        open={pendingDelete !== null}
        onOpenChange={open => {
          if (!open) setPendingDelete(null);
        }}
        title="Delete this landing page?"
        size="sm"
        footer={
          <>
            <DsButton variant="secondary" onClick={() => setPendingDelete(null)}>
              Cancel
            </DsButton>
            <DsButton
              variant="danger"
              disabled={isDeleting}
              onClick={async () => {
                if (!pendingDelete) return;
                try {
                  await deletePage(pendingDelete.id).unwrap();
                  toast.success("Deleted");
                } catch (error) {
                  toast.error(errorMessage(error, "Couldn't delete the page"));
                }
                setPendingDelete(null);
              }}
            >
              Delete page
            </DsButton>
          </>
        }
      >
        <p>
          <strong>{pendingDelete?.name}</strong> will stop working at{" "}
          <code>{pendingDelete?.path}</code> straight away
          {pendingDelete?.status === "PUBLISHED"
            ? ", and anyone with the link will see an error"
            : ""}
          . This can&apos;t be undone from here.
        </p>
      </Dialog>
    </div>
  );
};

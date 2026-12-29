import { FC } from "react";

import { Link } from "react-router-dom";

import { Ally } from "@assets";
import { ROUTES } from "@constants";
import { sanitizeHtml } from "@utils";

type LegalPageProps = {
  title: string;
  html?: string;
  isLoading?: boolean;
};

/**
 * Public, unauthenticated legal page: Logo + Heading + sanitized HTML body.
 * Content is authored by a super admin in the admin dashboard Settings tab.
 */
export const LegalPage: FC<LegalPageProps> = ({ title, html, isLoading }) => {
  const sanitized = sanitizeHtml(html ?? "");

  return (
    <div className="min-h-dvh bg-ds-paper font-primary text-ds-ink">
      <div className="max-w-3xl mx-auto px-4 py-8 sm:px-6 sm:py-10">
        <div className="flex items-center justify-between gap-4 mb-8">
          <Link to="/" aria-label="Ally home" data-testid="legal-home-logo">
            <Ally />
          </Link>
          <nav className="flex items-center gap-4 text-sm" aria-label="Ally">
            <Link
              to="/"
              className="text-ds-accent-text underline underline-offset-4 hover:text-ds-accent-text-hover"
              data-testid="legal-back-to-app"
            >
              Back to Ally
            </Link>
            <Link
              to={ROUTES.BLOG}
              className="text-ds-accent-text underline underline-offset-4 hover:text-ds-accent-text-hover"
            >
              Blog
            </Link>
          </nav>
        </div>
        <h1 className="text-3xl font-secondary text-ds-ink mb-6">{title}</h1>
        {isLoading ? (
          <p className="text-ds-ink-2">Loading…</p>
        ) : sanitized ? (
          <div
            className="max-w-none break-words text-ds-ink [&_img]:h-auto [&_img]:max-w-full [&_h1]:text-xl [&_h1]:font-bold [&_h1]:my-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:my-1.5 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:my-1 [&_p]:my-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:my-2 [&_li]:my-0.5 [&_blockquote]:border-l-4 [&_blockquote]:border-primary-300 [&_blockquote]:pl-4 [&_blockquote]:my-2 [&_blockquote]:italic"
            dangerouslySetInnerHTML={{ __html: sanitized }}
          />
        ) : (
          <p className="text-ds-ink-2" data-testid="legal-unpublished">
            This content has not been published yet.
          </p>
        )}
      </div>
    </div>
  );
};

import { FC } from "react";

import { Link } from "react-router-dom";

import { RichText } from "@ally-ui-mono/design-system";
import type { BlogPost } from "@api";
import { ALLY_URL, ROUTES } from "@constants";

import { ShareActions } from "./ShareActions";

export const formatDate = (value?: string | null) =>
  value
    ? new Date(value).toLocaleDateString(undefined, {
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : "";

/** Quiet "Written by" block shown after every post body. */
export const AuthorBlock: FC<{ post: Pick<BlogPost, "authorName" | "authorEmail"> }> = ({
  post,
}) => {
  const hasAuthor = Boolean(post.authorName || post.authorEmail);
  return (
    <aside
      aria-label="About the author"
      data-testid="author-block"
      className="mt-12 rounded-2xl border border-ds-line bg-ds-surface px-5 py-5 text-sm text-ds-ink-2"
    >
      {hasAuthor && (
        <>
          <h2 className="text-xs uppercase tracking-wide text-ds-muted">Written by</h2>
          {post.authorName && <p className="mt-1 text-base text-ds-ink">{post.authorName}</p>}
          {post.authorEmail && (
            <p className="mt-1">
              <a
                href={`mailto:${post.authorEmail}`}
                className="underline underline-offset-2 hover:text-ds-ink"
              >
                {post.authorEmail}
              </a>
            </p>
          )}
        </>
      )}
      <p className={hasAuthor ? "mt-3" : ""}>
        Ally is a mental health training platform.{" "}
        <a
          href={ALLY_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2 hover:text-ds-ink"
        >
          helloally.ai
        </a>
      </p>
    </aside>
  );
};

/** The article body of a post: header, image, rich text, author block, tags. */
export const BlogArticle: FC<{ post: BlogPost }> = ({ post }) => (
  <article className="mt-8">
    <header>
      <p className="text-sm text-ds-muted">{formatDate(post.publishedAt ?? post.createdAt)}</p>
      <h1 className="mt-4 text-4xl leading-[1.15] sm:text-5xl">{post.title}</h1>
      {post.tldr && <p className="mt-6 text-xl leading-8 text-ds-ink-2">{post.tldr}</p>}
      {post.authorName && <p className="mt-6 text-sm text-ds-muted">By {post.authorName}</p>}
      <div className="mt-8 flex items-center gap-3 border-t border-ds-line pt-5">
        <span className="text-sm text-ds-muted">Share</span>
        <ShareActions slug={post.slug} title={post.title} />
      </div>
    </header>

    {post.headerImageUrl && (
      <img
        src={post.headerImageUrl}
        alt={post.title}
        className="mb-10 mt-8 w-full rounded-2xl object-cover"
      />
    )}

    <div data-testid="article-body" className="mt-8">
      <RichText content={post.body} allowImages variant="article" />
    </div>

    <AuthorBlock post={post} />

    {post.tags?.length > 0 && (
      <div className="mt-12 flex flex-wrap gap-2 border-t border-ds-line pt-6">
        {post.tags.map(tag => (
          <Link
            key={tag}
            to={`${ROUTES.BLOG}?tag=${encodeURIComponent(tag)}`}
            className="inline-flex min-h-[40px] items-center rounded-full border border-ds-line bg-ds-surface px-3 py-1 text-sm text-ds-ink-2 md:min-h-0 transition-colors hover:border-ds-line-strong hover:text-ds-ink"
          >
            #{tag}
          </Link>
        ))}
      </div>
    )}
  </article>
);

import { configureStore } from "@reduxjs/toolkit";
import { render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { handbookPublicAPI } from "@api/handbookPublic";

import BookApp from "../BookApp";
import { chapterJsonLd } from "../model/jsonLd";

vi.setConfig({ testTimeout: 30_000 });

const makeStore = () =>
  configureStore({
    reducer: { [handbookPublicAPI.reducerPath]: handbookPublicAPI.reducer },
    middleware: gDM => gDM({ serializableCheck: false }).concat(handbookPublicAPI.middleware),
  });

const renderAt = (path: string) =>
  render(
    <Provider store={makeStore()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/book/:slug/*" element={<BookApp />} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );

const ld = () =>
  Array.from(document.head.querySelectorAll('script[type="application/ld+json"]')).map(
    s => JSON.parse(s.textContent ?? "null") as Record<string, unknown>,
  );

beforeEach(() => {
  window.sessionStorage.setItem("ally.book.fixture", "default");
  window.localStorage.clear();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(() => window.sessionStorage.clear());

describe("chapter structured data", () => {
  it("builds an Article and a BreadcrumbList from the chapter alone", () => {
    const [article, crumbs] = chapterJsonLd({
      origin: "https://example.test",
      slug: "ai",
      siteTitle: "The Handbook",
      chapter: {
        title: "How AI models learn",
        path: "a/b/c",
        inShort: "A short summary.",
        lastUpdatedAt: "2026-11-28T09:00:00.000Z",
        level: "beginner",
        breadcrumb: [
          { id: "1", title: "Foundations", path: "a" },
          { id: "2", title: "How AI works", path: "a/b" },
        ],
      },
      publishedAt: "2026-11-01T00:00:00.000Z",
    }) as Record<string, unknown>[];
    expect(article).toMatchObject({
      "@type": "Article",
      headline: "How AI models learn",
      description: "A short summary.",
      url: "https://example.test/book/ai/a/b/c",
      datePublished: "2026-11-01T00:00:00.000Z",
      dateModified: "2026-11-28T09:00:00.000Z",
      isAccessibleForFree: true,
    });
    const items = crumbs.itemListElement as { position: number; name: string; item: string }[];
    expect(items.map(i => i.name)).toEqual([
      "The Handbook",
      "Foundations",
      "How AI works",
      "How AI models learn",
    ]);
    expect(items[3].item).toBe("https://example.test/book/ai/a/b/c");
  });

  it("a bad date is left out rather than written as garbage", () => {
    const [article] = chapterJsonLd({
      origin: "https://x.test",
      slug: "ai",
      siteTitle: "H",
      chapter: {
        title: "T",
        path: "p",
        inShort: "s",
        lastUpdatedAt: "not a date",
        level: "mixed",
        breadcrumb: [],
      },
    }) as Record<string, unknown>[];
    expect(article).not.toHaveProperty("dateModified");
  });
});

describe("page meta in the reader", () => {
  it("a chapter carries title, description, canonical, article date and JSON-LD, and leaves nothing behind", async () => {
    const view = renderAt("/book/ai/foundations/how-ai-works/how-models-learn");
    await screen.findByRole("heading", { level: 1, name: "How AI models learn" });
    await waitFor(() => expect(ld()).toHaveLength(2));
    expect(document.title).toBe("How AI models learn · The Handbook on AI, Product and Technology");
    expect(document.querySelector('meta[name="description"]')?.getAttribute("content")).toMatch(
      /A model learns by making a guess/,
    );
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute("href")).toContain(
      "/book/ai/foundations/how-ai-works/how-models-learn",
    );
    expect(document.querySelector('meta[property="article:published_time"]')).not.toBeNull();
    expect(ld()[0]["@type"]).toBe("Article");
    view.unmount();
    expect(ld()).toHaveLength(0);
  });

  it("a section page has a description and no Article data", async () => {
    renderAt("/book/ai/foundations");
    await screen.findByRole("heading", { level: 1 });
    await waitFor(() =>
      expect(document.querySelector('meta[name="description"]')?.getAttribute("content")).toMatch(
        /chapters in plain language/,
      ),
    );
    expect(ld()).toHaveLength(0);
  });

  it("a book that isn't live is kept out of search results and carries no structured data", async () => {
    window.sessionStorage.setItem("ally.book.fixture", "hidden");
    renderAt("/book/ai/foundations/how-ai-works/how-models-learn");
    await screen.findByText("The handbook is being prepared.");
    expect(document.querySelector('meta[name="robots"]')).toHaveAttribute(
      "content",
      "noindex, nofollow",
    );
    expect(ld()).toHaveLength(0);
  });
});

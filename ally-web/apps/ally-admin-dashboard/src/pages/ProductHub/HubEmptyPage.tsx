import React from "react";

import { Link } from "react-router-dom";

/**
 * A Hub page with nothing in it yet (Home, Needs you, Roadmap until their chunks land): the page's
 * title, what will be here, and what to do now — in that order, so the page says what it is for
 * rather than only that it is empty. Compact and from the left edge, like every Hub page.
 */
export const HubEmptyPage: React.FC<{
  title: string;
  what: string;
  now: string;
  action?: { label: string; to: string };
  testId: string;
}> = ({ title, what, now, action, testId }) => (
  <main data-testid={testId} className="flex w-full max-w-[920px] flex-col gap-3 px-4 py-5 md:px-6">
    <h1 className="m-0 text-2xl font-light leading-tight text-typography-900">{title}</h1>
    <section className="flex flex-col gap-2 border border-border-light bg-white p-4">
      <p className="m-0 max-w-[60ch] text-base leading-relaxed text-typography-900">{what}</p>
      <p className="m-0 max-w-[60ch] text-sm text-typography-700">{now}</p>
      {action && (
        <Link
          to={action.to}
          className="mt-1 inline-flex min-h-10 items-center self-start border border-primary-500 px-4 text-sm text-primary-500 no-underline hover:bg-primary-50"
        >
          {action.label}
        </Link>
      )}
    </section>
  </main>
);

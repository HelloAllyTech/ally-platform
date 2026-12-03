import React from "react";

/** Shared pieces of the Ally admin credits screens (moved from StaffCredits for FX2 D3). */
export const Card: React.FC<{ title: string; testId?: string; children: React.ReactNode }> = ({
  title,
  testId,
  children,
}) => (
  <section
    className="rounded-md border border-border-light bg-white p-4 md:p-5 min-w-0 space-y-3"
    data-testid={testId}
  >
    <h2 className="text-lg font-medium">{title}</h2>
    {children}
  </section>
);

export const inputClass = "border border-border-light rounded-md px-3 py-2 text-sm w-full";
export const buttonClass =
  "rounded-md bg-primary-500 px-4 py-2 text-sm font-medium text-white disabled:opacity-50";

export const errorText = (error: unknown, fallback: string): string => {
  const message = (error as { data?: { message?: string | string[] } })?.data?.message;
  if (Array.isArray(message)) return message.join(" ");
  return message || fallback;
};

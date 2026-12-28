import React from "react";

import { Tag } from "@ally-ui-mono/design-system";
import type { CourseLabCheck } from "@api";
import { en } from "@constants";

const t = en.courseLab;

const CheckLine: React.FC<{ check: CourseLabCheck }> = ({ check }) => (
  <li className="py-2 border-b border-neutral-100 last:border-b-0">
    <div className="flex items-baseline gap-3">
      <span className="w-14 shrink-0">
        {check.status === "pass" && <Tag tone="success">{t.pass}</Tag>}
        {check.status === "fail" && (
          <Tag tone={check.blocking ? "danger" : "warning"}>{t.fail}</Tag>
        )}
        {check.status === "not_run" && <Tag>—</Tag>}
      </span>
      <span className="text-sm text-typography-900">
        {check.id}. {check.name}
        {!check.blocking && <span className="text-typography-500"> ({t.reportOnly})</span>}
      </span>
    </div>
    {check.problems.length > 0 && (
      <ul className="ml-[4.25rem] mt-1 list-disc pl-4 text-sm text-typography-700">
        {check.problems.map(problem => (
          <li key={problem}>{problem}</li>
        ))}
      </ul>
    )}
    {check.status === "not_run" && check.note && (
      <p className="ml-[4.25rem] mt-1 text-xs text-typography-500">
        {t.notRunYet}: {check.note}
      </p>
    )}
  </li>
);

/** A Course Lab check report, one line per check with its problems. */
export const CheckList: React.FC<{ checks: CourseLabCheck[] }> = ({ checks }) => (
  <ul className="mt-2">
    {checks.map(check => (
      <CheckLine key={check.id} check={check} />
    ))}
  </ul>
);

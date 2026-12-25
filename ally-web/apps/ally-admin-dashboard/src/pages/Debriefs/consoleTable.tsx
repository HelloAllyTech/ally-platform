import React from "react";

import {
  TableBody,
  TableCell,
  TableFrame,
  TableHead,
  TableHeader,
  TableRow,
} from "@ally-ui-mono/design-system";

/** The console's plain table: header row plus rows, the same classes the calibration tab uses. */
export const ConsoleTable: React.FC<{
  headers: React.ReactNode[];
  rows: Array<{ key: string; cells: React.ReactNode[]; testId?: string }>;
  testId?: string;
}> = ({ headers, rows, testId }) => (
  <TableFrame aria-label="Console table" bare data-testid={testId}>
    <TableHead>
      <TableRow header>
        {headers.map((h, i) => (
          <TableHeader key={i}>{h}</TableHeader>
        ))}
      </TableRow>
    </TableHead>
    <TableBody>
      {rows.map(r => (
        <TableRow key={r.key} data-testid={r.testId}>
          {r.cells.map((c, i) => (
            <TableCell key={i} top>
              {c}
            </TableCell>
          ))}
        </TableRow>
      ))}
    </TableBody>
  </TableFrame>
);

export const formatWhen = (iso: string | null | undefined): string =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—";

export const score = (v: number | string | null | undefined): string =>
  v === null || v === undefined || v === "" ? "—" : Number(v).toFixed(1);

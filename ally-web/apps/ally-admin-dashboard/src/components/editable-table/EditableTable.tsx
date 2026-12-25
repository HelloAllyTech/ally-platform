import { useState } from "react";

import {
  Input,
  TableBody,
  TableCell,
  TableFrame,
  TableHead,
  TableHeader,
  TableRow,
} from "@ally-ui-mono/design-system";

export const EditableTable = ({ columns, initialRows }) => {
  const [rows, setRows] = useState(initialRows);

  const updateCell = (rowIndex, key, value) => {
    setRows(prev =>
      prev.map((row, index) => (index === rowIndex ? { ...row, [key]: value } : row)),
    );
  };

  return (
    <TableFrame aria-label="Editable table">
      <TableHead>
        <TableRow header>
          {columns.map(col => (
            <TableHeader key={String(col.key)}>{col.header}</TableHeader>
          ))}
        </TableRow>
      </TableHead>
      <TableBody>
        {rows.map((row, rowIndex) => (
          <TableRow key={row.id ?? rowIndex}>
            {columns.map(column => (
              <TableCell key={column.key}>
                {column.editable ? (
                  <Input
                    type="text"
                    value={row[column.key] ?? ""}
                    onChange={e => updateCell(rowIndex, column.key, e.target.value)}
                  />
                ) : (
                  <span>{row[column.key] ?? ""}</span>
                )}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </TableFrame>
  );
};

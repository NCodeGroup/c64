// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The performance panel: the status block's rows, which `statusRows` writes (docs/designs/emulator-design.md, section
// 4.4).

import { Table, TableBody, TableCell, TableRow, Typography } from '@mui/material';
import type { ReactElement } from 'react';
import { type StatusView, statusRows } from '../machine/status.ts';

export function PerformancePanel({ status }: { readonly status: StatusView }): ReactElement {
  return (
    <section aria-labelledby="performance-title">
      <Typography id="performance-title" variant="h6" component="h2">
        Performance
      </Typography>
      <Table size="small">
        <TableBody>
          {statusRows(status).map((row) => (
            <TableRow key={row.id}>
              <TableCell component="th" scope="row">
                {row.label}
              </TableCell>
              <TableCell id={row.id}>{row.value}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}

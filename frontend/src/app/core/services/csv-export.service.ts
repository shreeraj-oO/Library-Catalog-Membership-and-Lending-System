import { Injectable } from '@angular/core';
import { zipSync } from 'fflate';

export type ExportEntity = 'books' | 'copies' | 'members' | 'loans' | 'reservations';
export type SortDirection = 'asc' | 'desc';

export interface ExportColumn<T> {
  key: string;
  label: string;
  value: (row: T) => string | number | boolean | null | undefined;
}

export interface ExportDataset<T = Record<string, unknown>> {
  entity: ExportEntity;
  fileStem: string;
  rows: T[];
  columns: ExportColumn<T>[];
}

const FORMULA_PREFIX_RE = /^[=+\-@]/;

@Injectable({ providedIn: 'root' })
export class CsvExportService {
  sortRows<T>(
    rows: readonly T[],
    columns: readonly ExportColumn<T>[],
    sortKey: string,
    direction: SortDirection,
  ): T[] {
    const col = columns.find((c) => c.key === sortKey);
    if (!col) return [...rows];

    const factor = direction === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const av = col.value(a);
      const bv = col.value(b);

      if (av == null && bv == null) return 0;
      if (av == null) return 1 * factor;
      if (bv == null) return -1 * factor;

      if (typeof av === 'number' && typeof bv === 'number') {
        return (av - bv) * factor;
      }

      const an = Number(av);
      const bn = Number(bv);
      if (
        String(av).trim() !== '' &&
        String(bv).trim() !== '' &&
        !Number.isNaN(an) &&
        !Number.isNaN(bn)
      ) {
        return (an - bn) * factor;
      }

      return String(av).localeCompare(String(bv), undefined, { sensitivity: 'base' }) * factor;
    });
  }

  toCsv<T>(rows: readonly T[], columns: readonly ExportColumn<T>[]): string {
    const header = columns.map((c) => this.escapeCell(c.label)).join(',');
    const lines = rows.map((row) =>
      columns.map((col) => this.escapeCell(col.value(row))).join(','),
    );
    return '\uFEFF' + [header, ...lines].join('\r\n');
  }

  downloadCsv<T>(
    rows: readonly T[],
    columns: readonly ExportColumn<T>[],
    filename: string,
  ): void {
    const csv = this.toCsv(rows, columns);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    this.triggerDownload(blob, this.ensureExtension(filename, '.csv'));
  }

  downloadZip(datasets: readonly ExportDataset<any>[], filename: string): void {
    const encoder = new TextEncoder();
    const files: Record<string, Uint8Array> = {};

    for (const ds of datasets) {
      const csv = this.toCsv(ds.rows, ds.columns);
      files[`${ds.fileStem}.csv`] = encoder.encode(csv);
    }

    const zipped = zipSync(files, { level: 6 });
    const blob = new Blob([zipped.buffer as ArrayBuffer], { type: 'application/zip' });
    this.triggerDownload(blob, this.ensureExtension(filename, '.zip'));
  }

  formatDateStamp(date = new Date()): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  private escapeCell(raw: string | number | boolean | null | undefined): string {
    if (raw === null || raw === undefined) return '';
    let value = String(raw);

    if (FORMULA_PREFIX_RE.test(value)) {
      value = `'${value}`;
    }

    if (/[",\r\n]/.test(value)) {
      return `"${value.replace(/"/g, '""')}"`;
    }
    return value;
  }

  private ensureExtension(name: string, ext: '.csv' | '.zip'): string {
    return name.toLowerCase().endsWith(ext) ? name : `${name}${ext}`;
  }

  private triggerDownload(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

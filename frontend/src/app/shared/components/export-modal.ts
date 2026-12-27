import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  inject,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  CsvExportService,
  ExportColumn,
  ExportDataset,
  ExportEntity,
  SortDirection,
} from '../../core/services/csv-export.service';

export interface ExportEntityConfig<T = any> {
  entity: ExportEntity;
  label: string;
  allRows: T[];
  filteredRows: T[];
  columns: ExportColumn<T>[];
  sortOptions: { key: string; label: string }[];
  defaultSortKey: string;
  categories?: string[];
  publishers?: string[];
}

export interface ExportFilterState {
  scope: 'filtered' | 'all';
  sortKey: string;
  direction: SortDirection;
  // Books
  category: string;
  publisher: string;
  yearFrom: number | null;
  yearTo: number | null;
  // Copies
  copyStatus: 'ALL' | 'AVAILABLE' | 'ISSUED' | 'MAINTENANCE';
  shelfLocation: string;
  // Members
  memberStatus: 'ALL' | 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  joinDateFrom: string;
  joinDateTo: string;
  // Loans
  loanStatus: 'ALL' | 'OVERDUE' | 'ACTIVE' | 'RETURNED';
  loanDateFrom: string;
  loanDateTo: string;
  // Reservations
  reservationStatus: 'ALL' | 'ACTIVE' | 'FULFILLED' | 'CANCELLED' | 'EXPIRED';
  reservationDateFrom: string;
  reservationDateTo: string;
}

@Component({
  selector: 'app-export-modal',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './export-modal.html',
  styleUrl: './export-modal.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExportModal implements OnChanges {
  private readonly exporter = inject(CsvExportService);

  @Input({ required: true }) configs: ExportEntityConfig[] = [];
  @Input() initialEntity: ExportEntity = 'books';
  @Input() allowBundleSelection = false;
  @Output() closed = new EventEmitter<void>();

  activeEntity: ExportEntity = 'books';
  selectedEntities = new Set<ExportEntity>();

  filters: ExportFilterState = {
    scope: 'filtered',
    sortKey: 'title',
    direction: 'asc',
    category: 'All',
    publisher: 'All',
    yearFrom: null,
    yearTo: null,
    copyStatus: 'ALL',
    shelfLocation: '',
    memberStatus: 'ALL',
    joinDateFrom: '',
    joinDateTo: '',
    loanStatus: 'ALL',
    loanDateFrom: '',
    loanDateTo: '',
    reservationStatus: 'ALL',
    reservationDateFrom: '',
    reservationDateTo: '',
  };

  ngOnChanges(): void {
    this.activeEntity = this.initialEntity;
    this.selectedEntities = new Set<ExportEntity>(
      this.allowBundleSelection ? this.configs.map((c) => c.entity) : [this.initialEntity],
    );
    const activeCfg = this.currentConfig;
    if (activeCfg) {
      this.filters.sortKey = activeCfg.defaultSortKey;
    }
  }

  get currentConfig(): ExportEntityConfig | undefined {
    return this.configs.find((c) => c.entity === this.activeEntity) ?? this.configs[0];
  }

  toggleEntity(entity: ExportEntity): void {
    if (this.selectedEntities.has(entity)) {
      this.selectedEntities.delete(entity);
    } else {
      this.selectedEntities.add(entity);
    }
  }

  selectAllEntities(checked: boolean): void {
    this.selectedEntities = checked
      ? new Set(this.configs.map((c) => c.entity))
      : new Set();
  }

  onEntityTabChange(entity: ExportEntity): void {
    this.activeEntity = entity;
    const cfg = this.currentConfig;
    if (cfg) {
      this.filters.sortKey = cfg.defaultSortKey;
    }
  }

  private applyEntityFilters(cfg: ExportEntityConfig): any[] {
    const base = this.filters.scope === 'filtered' ? cfg.filteredRows : cfg.allRows;

    return base.filter((row: any) => {
      switch (cfg.entity) {
        case 'books': {
          if (this.filters.category !== 'All' && row.category !== this.filters.category) return false;
          if (this.filters.publisher !== 'All' && row.publisher !== this.filters.publisher) return false;
          if (this.filters.yearFrom !== null && Number(row.publicationYear) < this.filters.yearFrom) return false;
          if (this.filters.yearTo !== null && Number(row.publicationYear) > this.filters.yearTo) return false;
          return true;
        }
        case 'copies': {
          if (this.filters.copyStatus !== 'ALL' && row.status !== this.filters.copyStatus) return false;
          const shelf = this.filters.shelfLocation.trim().toLowerCase();
          if (shelf && !String(row.shelfLocation ?? '').toLowerCase().includes(shelf)) return false;
          return true;
        }
        case 'members': {
          if (this.filters.memberStatus !== 'ALL' && row.status !== this.filters.memberStatus) return false;
          return this.inDateRange(row.joinDate, this.filters.joinDateFrom, this.filters.joinDateTo);
        }
        case 'loans': {
          const status = String(row.status ?? '').toUpperCase();
          if (this.filters.loanStatus === 'OVERDUE' && status !== 'OVERDUE') return false;
          if (this.filters.loanStatus === 'ACTIVE' && status !== 'ACTIVE') return false;
          if (this.filters.loanStatus === 'RETURNED' && status !== 'RETURNED') return false;
          return this.inDateRange(
            row.dueDate ?? row.loanDate,
            this.filters.loanDateFrom,
            this.filters.loanDateTo,
          );
        }
        case 'reservations': {
          if (
            this.filters.reservationStatus !== 'ALL' &&
            row.status !== this.filters.reservationStatus
          ) {
            return false;
          }
          return this.inDateRange(
            row.reservedDate ?? row.createdAt,
            this.filters.reservationDateFrom,
            this.filters.reservationDateTo,
          );
        }
      }
    });
  }

  private inDateRange(rawDate: unknown, fromStr: string, toStr: string): boolean {
    if (!fromStr && !toStr) return true;
    if (!rawDate) return false;
    const ts = Date.parse(String(rawDate));
    if (Number.isNaN(ts)) return true;
    if (fromStr && ts < Date.parse(`${fromStr}T00:00:00`)) return false;
    if (toStr && ts > Date.parse(`${toStr}T23:59:59`)) return false;
    return true;
  }

  private buildDataset(cfg: ExportEntityConfig): ExportDataset {
    const stamp = this.exporter.formatDateStamp();
    const filtered = this.applyEntityFilters(cfg);
    const sorted = this.exporter.sortRows(
      filtered,
      cfg.columns,
      this.filters.sortKey,
      this.filters.direction,
    );

    let suffix = '';
    if (cfg.entity === 'loans' && this.filters.loanStatus !== 'ALL') {
      suffix = `_${this.filters.loanStatus.toLowerCase()}`;
    } else if (cfg.entity === 'copies' && this.filters.copyStatus !== 'ALL') {
      suffix = `_${this.filters.copyStatus.toLowerCase()}`;
    } else if (cfg.entity === 'members' && this.filters.memberStatus !== 'ALL') {
      suffix = `_${this.filters.memberStatus.toLowerCase()}`;
    }

    return {
      entity: cfg.entity,
      fileStem: `${cfg.entity}${suffix}_${stamp}`,
      rows: sorted,
      columns: cfg.columns,
    };
  }

  exportNow(): void {
    const targets = this.allowBundleSelection
      ? this.configs.filter((c) => this.selectedEntities.has(c.entity))
      : this.currentConfig
        ? [this.currentConfig]
        : [];

    if (targets.length === 0) return;

    const stamp = this.exporter.formatDateStamp();
    if (targets.length === 1) {
      const ds = this.buildDataset(targets[0]);
      this.exporter.downloadCsv(ds.rows, ds.columns, `${ds.fileStem}.csv`);
    } else {
      const datasets = targets.map((cfg) => this.buildDataset(cfg));
      this.exporter.downloadZip(datasets, `library_export_${stamp}.zip`);
    }
    this.closed.emit();
  }
}


import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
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
  fileStemPrefix?: string;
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
  @Input() allowBundleSelection = true;
  @Input() loading = false;
  @Input() loadError: string | null = null;
  @Output() closed = new EventEmitter<void>();

  selectedEntities = new Set<ExportEntity>();
  expandedEntities = new Set<ExportEntity>();
  private initialized = false;
  private sortState: Partial<Record<ExportEntity, { sortKey: string; direction: SortDirection }>> = {};

  filters: ExportFilterState = {
    scope: 'all',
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

  ngOnChanges(changes: SimpleChanges): void {
    const shouldResetSelection =
      !this.initialized ||
      Boolean(changes['configs']) ||
      Boolean(changes['initialEntity']) ||
      Boolean(changes['allowBundleSelection']);

    if (shouldResetSelection && this.configs.length > 0) {
      this.selectedEntities = new Set<ExportEntity>(
        this.allowBundleSelection ? this.configs.map((c) => c.entity) : [this.initialEntity],
      );
      this.initialized = true;
    }

    for (const cfg of this.configs) {
      if (!this.sortState[cfg.entity]) {
        this.sortState[cfg.entity] = { sortKey: cfg.defaultSortKey, direction: 'asc' };
      }
    }
  }

  get targetConfigs(): ExportEntityConfig[] {
    if (this.allowBundleSelection) {
      return this.configs.filter((c) => this.selectedEntities.has(c.entity));
    }
    const single = this.configs.find((c) => c.entity === this.initialEntity) ?? this.configs[0];
    return single ? [single] : [];
  }

  get previewRowCount(): number {
    return this.targetConfigs.reduce((sum, cfg) => sum + this.filteredCount(cfg), 0);
  }

  get allSelected(): boolean {
    return this.configs.length > 0 && this.selectedEntities.size === this.configs.length;
  }

  toggleEntity(entity: ExportEntity): void {
    if (this.selectedEntities.has(entity)) {
      this.selectedEntities.delete(entity);
      this.expandedEntities.delete(entity);
    } else {
      this.selectedEntities.add(entity);
    }
  }

  toggleFilters(entity: ExportEntity): void {
    if (!this.selectedEntities.has(entity)) {
      this.selectedEntities.add(entity);
    }
    if (this.expandedEntities.has(entity)) {
      this.expandedEntities.delete(entity);
    } else {
      this.expandedEntities.add(entity);
    }
  }

  selectAllEntities(checked: boolean): void {
    this.selectedEntities = checked
      ? new Set(this.configs.map((c) => c.entity))
      : new Set();
    if (!checked) {
      this.expandedEntities.clear();
    }
  }

  sortKeyFor(cfg: ExportEntityConfig): string {
    return this.sortState[cfg.entity]?.sortKey ?? cfg.defaultSortKey;
  }

  setSortKey(cfg: ExportEntityConfig, value: string): void {
    const prev = this.sortState[cfg.entity] ?? {
      sortKey: cfg.defaultSortKey,
      direction: 'asc' as SortDirection,
    };
    this.sortState[cfg.entity] = { ...prev, sortKey: value };
  }

  directionFor(cfg: ExportEntityConfig): SortDirection {
    return this.sortState[cfg.entity]?.direction ?? 'asc';
  }

  setDirection(cfg: ExportEntityConfig, value: SortDirection): void {
    const prev = this.sortState[cfg.entity] ?? {
      sortKey: cfg.defaultSortKey,
      direction: 'asc' as SortDirection,
    };
    this.sortState[cfg.entity] = { ...prev, direction: value };
  }

  filteredCount(cfg: ExportEntityConfig): number {
    return this.applyEntityFilters(cfg).length;
  }

  activeFilterCount(entity: ExportEntity): number {
    switch (entity) {
      case 'books':
        return (
          (this.filters.category !== 'All' ? 1 : 0) +
          (this.filters.publisher !== 'All' ? 1 : 0) +
          (this.filters.yearFrom !== null && String(this.filters.yearFrom) !== '' ? 1 : 0) +
          (this.filters.yearTo !== null && String(this.filters.yearTo) !== '' ? 1 : 0)
        );
      case 'copies':
        return (
          (this.filters.copyStatus !== 'ALL' ? 1 : 0) +
          (this.filters.shelfLocation.trim() ? 1 : 0)
        );
      case 'members':
        return (
          (this.filters.memberStatus !== 'ALL' ? 1 : 0) +
          (this.filters.joinDateFrom ? 1 : 0) +
          (this.filters.joinDateTo ? 1 : 0)
        );
      case 'loans':
        return (
          (this.filters.loanStatus !== 'ALL' ? 1 : 0) +
          (this.filters.loanDateFrom ? 1 : 0) +
          (this.filters.loanDateTo ? 1 : 0)
        );
      case 'reservations':
        return (
          (this.filters.reservationStatus !== 'ALL' ? 1 : 0) +
          (this.filters.reservationDateFrom ? 1 : 0) +
          (this.filters.reservationDateTo ? 1 : 0)
        );
    }
  }

  resetEntityFilters(entity: ExportEntity): void {
    switch (entity) {
      case 'books':
        this.filters.category = 'All';
        this.filters.publisher = 'All';
        this.filters.yearFrom = null;
        this.filters.yearTo = null;
        break;
      case 'copies':
        this.filters.copyStatus = 'ALL';
        this.filters.shelfLocation = '';
        break;
      case 'members':
        this.filters.memberStatus = 'ALL';
        this.filters.joinDateFrom = '';
        this.filters.joinDateTo = '';
        break;
      case 'loans':
        this.filters.loanStatus = 'ALL';
        this.filters.loanDateFrom = '';
        this.filters.loanDateTo = '';
        break;
      case 'reservations':
        this.filters.reservationStatus = 'ALL';
        this.filters.reservationDateFrom = '';
        this.filters.reservationDateTo = '';
        break;
    }
  }

  private applyEntityFilters(cfg: ExportEntityConfig): any[] {
    const base = this.filters.scope === 'filtered' ? cfg.filteredRows : cfg.allRows;

    return base.filter((row: any) => {
      switch (cfg.entity) {
        case 'books': {
          if (this.filters.category !== 'All' && row.category !== this.filters.category) return false;
          if (this.filters.publisher !== 'All' && row.publisher !== this.filters.publisher) return false;
          if (
            this.filters.yearFrom !== null &&
            String(this.filters.yearFrom) !== '' &&
            Number(row.publicationYear) < Number(this.filters.yearFrom)
          ) {
            return false;
          }
          if (
            this.filters.yearTo !== null &&
            String(this.filters.yearTo) !== '' &&
            Number(row.publicationYear) > Number(this.filters.yearTo)
          ) {
            return false;
          }
          return true;
        }
        case 'copies': {
          const status = row.copyStatus ?? row.status;
          if (this.filters.copyStatus !== 'ALL' && status !== this.filters.copyStatus) return false;
          const shelf = this.filters.shelfLocation.trim().toLowerCase();
          if (shelf && !String(row.shelfLocation ?? '').toLowerCase().includes(shelf)) return false;
          return true;
        }
        case 'members': {
          const status = row.memberStatus ?? row.status;
          if (this.filters.memberStatus !== 'ALL' && status !== this.filters.memberStatus) return false;
          return this.inDateRange(row.joinDate, this.filters.joinDateFrom, this.filters.joinDateTo);
        }
        case 'loans': {
          const status = String(row.loanStatus ?? row.status ?? '').toUpperCase();
          if (this.filters.loanStatus === 'OVERDUE' && status !== 'OVERDUE') return false;
          if (this.filters.loanStatus === 'ACTIVE' && status !== 'ACTIVE') return false;
          if (this.filters.loanStatus === 'RETURNED' && status !== 'RETURNED') return false;
          return this.inDateRange(
            row.dueDate ?? row.issueDate,
            this.filters.loanDateFrom,
            this.filters.loanDateTo,
          );
        }
        case 'reservations': {
          const status = row.reservationStatus ?? row.status;
          if (
            this.filters.reservationStatus !== 'ALL' &&
            status !== this.filters.reservationStatus
          ) {
            return false;
          }
          return this.inDateRange(
            row.reservationDate,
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
    const raw = String(rawDate);
    const ts = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00:00Z` : raw);
    if (Number.isNaN(ts)) return true;
    if (fromStr && ts < Date.parse(`${fromStr}T00:00:00Z`)) return false;
    if (toStr && ts > Date.parse(`${toStr}T23:59:59Z`)) return false;
    return true;
  }

  private buildDataset(cfg: ExportEntityConfig): ExportDataset {
    const stamp = this.exporter.formatDateStamp();
    const filtered = this.applyEntityFilters(cfg);
    const sortCfg = this.sortState[cfg.entity];
    const requestedKey = sortCfg?.sortKey ?? cfg.defaultSortKey;
    const sortKey = cfg.columns.some((c) => c.key === requestedKey)
      ? requestedKey
      : cfg.defaultSortKey;
    const direction = sortCfg?.direction ?? 'asc';
    const sorted = this.exporter.sortRows(filtered, cfg.columns, sortKey, direction);

    let suffix = '';
    if (cfg.entity === 'loans' && this.filters.loanStatus !== 'ALL') {
      suffix = `_${this.filters.loanStatus.toLowerCase()}`;
    } else if (cfg.entity === 'copies' && this.filters.copyStatus !== 'ALL') {
      suffix = `_${this.filters.copyStatus.toLowerCase()}`;
    } else if (cfg.entity === 'members' && this.filters.memberStatus !== 'ALL') {
      suffix = `_${this.filters.memberStatus.toLowerCase()}`;
    } else if (cfg.entity === 'reservations' && this.filters.reservationStatus !== 'ALL') {
      suffix = `_${this.filters.reservationStatus.toLowerCase()}`;
    }

    const prefix = cfg.fileStemPrefix ?? cfg.entity;
    return {
      entity: cfg.entity,
      fileStem: `${prefix}${suffix}_${stamp}`,
      rows: sorted,
      columns: cfg.columns,
    };
  }

  exportNow(): void {
    const targets = this.targetConfigs;
    if (targets.length === 0 || this.previewRowCount === 0) return;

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

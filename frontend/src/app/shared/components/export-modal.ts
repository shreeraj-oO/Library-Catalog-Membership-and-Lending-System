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
  @Input() allowBundleSelection = false;
  @Output() closed = new EventEmitter<void>();

  activeEntity: ExportEntity = 'books';
  selectedEntities = new Set<ExportEntity>();
  private initialized = false;
  private sortState: Partial<Record<ExportEntity, { sortKey: string; direction: SortDirection }>> = {};

  filters: ExportFilterState = {
    scope: 'filtered',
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
      Boolean(changes['initialEntity']) ||
      Boolean(changes['allowBundleSelection']);

    if (shouldResetSelection) {
      this.activeEntity = this.initialEntity;
      this.selectedEntities = new Set<ExportEntity>(
        this.allowBundleSelection ? this.configs.map((c) => c.entity) : [this.initialEntity],
      );
      this.initialized = true;
    }

    // Seed per-entity sort defaults without overwriting existing user selections
    for (const cfg of this.configs) {
      if (!this.sortState[cfg.entity]) {
        this.sortState[cfg.entity] = { sortKey: cfg.defaultSortKey, direction: 'asc' };
      }
    }
  }

  get currentConfig(): ExportEntityConfig | undefined {
    return this.configs.find((c) => c.entity === this.activeEntity) ?? this.configs[0];
  }

  get currentSortKey(): string {
    const cfg = this.currentConfig;
    if (!cfg) return '';
    return this.sortState[cfg.entity]?.sortKey ?? cfg.defaultSortKey;
  }

  set currentSortKey(value: string) {
    const cfg = this.currentConfig;
    if (!cfg) return;
    const prev = this.sortState[cfg.entity] ?? { sortKey: cfg.defaultSortKey, direction: 'asc' as SortDirection };
    this.sortState[cfg.entity] = { ...prev, sortKey: value };
  }

  get currentDirection(): SortDirection {
    const cfg = this.currentConfig;
    if (!cfg) return 'asc';
    return this.sortState[cfg.entity]?.direction ?? 'asc';
  }

  set currentDirection(value: SortDirection) {
    const cfg = this.currentConfig;
    if (!cfg) return;
    const prev = this.sortState[cfg.entity] ?? { sortKey: cfg.defaultSortKey, direction: 'asc' as SortDirection };
    this.sortState[cfg.entity] = { ...prev, direction: value };
  }

  get targetConfigs(): ExportEntityConfig[] {
    if (this.allowBundleSelection) {
      return this.configs.filter((c) => this.selectedEntities.has(c.entity));
    }
    return this.currentConfig ? [this.currentConfig] : [];
  }

  get previewRowCount(): number {
    return this.targetConfigs.reduce((sum, cfg) => sum + this.applyEntityFilters(cfg).length, 0);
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
    if (cfg && !this.sortState[cfg.entity]) {
      this.sortState[cfg.entity] = { sortKey: cfg.defaultSortKey, direction: 'asc' };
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
    const ts = Date.parse(String(rawDate));
    if (Number.isNaN(ts)) return true;
    if (fromStr && ts < Date.parse(`${fromStr}T00:00:00`)) return false;
    if (toStr && ts > Date.parse(`${toStr}T23:59:59`)) return false;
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
    }

    return {
      entity: cfg.entity,
      fileStem: `${cfg.entity}${suffix}_${stamp}`,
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


import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  HostListener,
  OnInit,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable, Subject, catchError, forkJoin, map, mergeMap, of } from 'rxjs';
import {
  Book,
  BookCopy,
  CopyStatus,
  Loan,
  Member,
  MemberStatus,
  Reservation,
  ReservationStatus,
} from '../../core/models/library.models';
import { RingTransitionService } from '../../core/ring-transition.service';
import { BookCopiesService } from '../../core/services/book-copies.service';
import {
  BookCandidate,
  BookLookupService,
  CANONICAL_CATEGORIES,
  normalizeIsbn,
  toBookPayload,
  validateBookFields,
} from '../../core/services/book-lookup.service';
import { BooksService } from '../../core/services/books.service';
import { LoansService } from '../../core/services/loans.service';
import { MembersService } from '../../core/services/members.service';
import { ReservationsService } from '../../core/services/reservations.service';

export type BatchTab = 'books' | 'copies' | 'members' | 'loans' | 'reservations';
export type RowStatus = 'idle' | 'fetching' | 'ready' | 'conflict' | 'failed';

export interface BatchBookRow {
  rowId: number;
  query: string;
  requestId: number;
  status: RowStatus;
  issues: string[];
  candidates: BookCandidate[];
  selectedCandidateIdx: number;
  confirmedCandidate: boolean;
  skipped: boolean;
  isbn: string;
  title: string;
  authorName: string;
  publisher: string;
  category: string;
  publicationYear: number | null;
  coverUrl: string | null;
  source: BookCandidate['source'];
  manualTouched: boolean;
}

export interface BatchCopyRow {
  rowId: number;
  touched: boolean;
  status: RowStatus;
  issues: string[];
  skipped: boolean;
  bookId: number;
  accessionNumber: string;
  shelfLocation: string;
  copyStatus: Exclude<CopyStatus, 'ISSUED'>;
  conditionNotes: string;
}

export interface BatchMemberRow {
  rowId: number;
  touched: boolean;
  status: RowStatus;
  issues: string[];
  skipped: boolean;
  membershipNumber: string;
  fullName: string;
  email: string;
  phone: string;
  joinDate: string;
  memberStatus: MemberStatus;
}

export interface BatchLoanRow {
  rowId: number;
  touched: boolean;
  status: RowStatus;
  issues: string[];
  skipped: boolean;
  loanNumber: string;
  copyId: number;
  memberId: number;
  issueDate: string;
  dueDate: string;
}

export interface BatchReservationRow {
  rowId: number;
  touched: boolean;
  status: RowStatus;
  issues: string[];
  skipped: boolean;
  bookId: number;
  memberId: number;
  reservationDate: string;
  expiryDate: string;
  reservationStatus: ReservationStatus;
}

interface LookupJob {
  rowId: number;
  requestId: number;
  query: string;
}

export const DEFAULT_LOAN_DAYS = 15;
const DEBOUNCE_MS = 600;
const MAX_CONCURRENT_LOOKUPS = 3;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function addDaysIso(iso: string, days: number): string {
  const dt = new Date(`${iso}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function isBatchTab(value: string | null): value is BatchTab {
  return (
    value === 'books' ||
    value === 'copies' ||
    value === 'members' ||
    value === 'loans' ||
    value === 'reservations'
  );
}

@Component({
  selector: 'app-batch-add',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './batch-add.html',
  styleUrl: './batch-add.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BatchAdd implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly transition = inject(RingTransitionService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);

  private readonly lookupService = inject(BookLookupService);
  private readonly booksService = inject(BooksService);
  private readonly bookCopiesService = inject(BookCopiesService);
  private readonly membersService = inject(MembersService);
  private readonly loansService = inject(LoansService);
  private readonly reservationsService = inject(ReservationsService);

  readonly tabs: { id: BatchTab; label: string; route: string }[] = [
    { id: 'books', label: 'Books', route: '/books' },
    { id: 'copies', label: 'Copies', route: '/copies' },
    { id: 'members', label: 'Members', route: '/members' },
    { id: 'loans', label: 'Loans', route: '/loans' },
    { id: 'reservations', label: 'Reservations', route: '/reservations' },
  ];

  readonly categories = [...CANONICAL_CATEGORIES];
  readonly copyStatusOptions: Exclude<CopyStatus, 'ISSUED'>[] = ['AVAILABLE', 'MAINTENANCE'];
  readonly memberStatusOptions: MemberStatus[] = ['ACTIVE', 'INACTIVE', 'SUSPENDED'];
  readonly reservationStatusOptions: ReservationStatus[] = [
    'ACTIVE',
    'FULFILLED',
    'CANCELLED',
    'EXPIRED',
  ];

  activeTab: BatchTab = 'books';

  // Live DB snapshots for 3-way pre-commit validation
  dbBooks: Book[] = [];
  dbCopies: BookCopy[] = [];
  dbMembers: Member[] = [];
  dbLoans: Loan[] = [];
  dbReservations: Reservation[] = [];

  loadingDb = false;
  loadError: string | null = null;
  bannerError: string | null = null;
  bannerSuccess: string | null = null;
  showConflictModal = false;
  saving = false;
  private modalRowIds = new Set<number>();

  bookRows: BatchBookRow[] = [];
  copyRows: BatchCopyRow[] = [];
  memberRows: BatchMemberRow[] = [];
  loanRows: BatchLoanRow[] = [];
  reservationRows: BatchReservationRow[] = [];

  private nextRowId = 1;
  private readonly lookupQueue$ = new Subject<LookupJob>();
  private readonly debounceTimers = new Map<number, ReturnType<typeof setTimeout>>();

  constructor() {
    this.lookupQueue$
      .pipe(
        mergeMap(
          (job) =>
            this.lookupService.lookup(job.query).pipe(
              map((result) => ({ job, result })),
              catchError((err: unknown) =>
                of({
                  job,
                  result: {
                    candidates: [],
                    error:
                      err instanceof Error
                        ? err.message
                        : 'Unexpected error while fetching book metadata.',
                  },
                }),
              ),
            ),
          MAX_CONCURRENT_LOOKUPS,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ job, result }) => this.applyLookupResult(job, result));

    this.destroyRef.onDestroy(() => {
      for (const timer of this.debounceTimers.values()) clearTimeout(timer);
      this.debounceTimers.clear();
    });
  }

  ngOnInit(): void {
    this.ensureAllTabRowsInitialized();

    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const tab = params.get('tab');
        this.activeTab = isBatchTab(tab) ? tab : 'books';
        this.bannerError = null;
        this.bannerSuccess = null;
        this.showConflictModal = false;
        this.revalidateActiveTab();
        this.cdr.markForCheck();
      });

    this.loadDatabaseSnapshots();
  }

  @HostListener('window:keydown.escape')
  onEscape(): void {
    if (this.showConflictModal && !this.saving) {
      this.showConflictModal = false;
      this.cdr.markForCheck();
    }
  }

  get activeTabMeta(): { id: BatchTab; label: string; route: string } {
    return this.tabs.find((t) => t.id === this.activeTab) ?? this.tabs[0];
  }

  get availableCopies(): BookCopy[] {
    return this.dbCopies.filter(
      (copy) =>
        copy.copyStatus === 'AVAILABLE' &&
        !this.dbLoans.some(
          (l) =>
            l.copyId === copy.copyId &&
            l.returnDate == null &&
            (l.loanStatus === 'ACTIVE' || l.loanStatus === 'OVERDUE'),
        ),
    );
  }

  get activeMembers(): Member[] {
    return this.dbMembers.filter((m) => m.memberStatus === 'ACTIVE');
  }

  get activeRowsCount(): number {
    return this.getActiveRows().length;
  }

  get readyCount(): number {
    return this.getActiveRows().filter((r) => !r.skipped && r.status === 'ready').length;
  }

  get fetchingCount(): number {
    return this.activeTab === 'books'
      ? this.bookRows.filter((r) => !r.skipped && r.status === 'fetching').length
      : 0;
  }

  get flaggedCount(): number {
    return this.getActiveRows().filter(
      (r) => !r.skipped && (r.status === 'conflict' || r.status === 'failed'),
    ).length;
  }

  get skippedCount(): number {
    return this.getActiveRows().filter((r) => r.skipped).length;
  }

  get flaggedBookRows(): BatchBookRow[] {
    return this.bookRows.filter(
      (r) =>
        this.isBookRowActive(r) &&
        (this.modalRowIds.has(r.rowId) ||
          (!r.skipped && (r.status === 'conflict' || r.status === 'failed'))),
    );
  }

  get flaggedCopyRows(): BatchCopyRow[] {
    return this.copyRows.filter(
      (r) =>
        r.touched &&
        (this.modalRowIds.has(r.rowId) ||
          (!r.skipped && (r.status === 'conflict' || r.status === 'failed'))),
    );
  }

  get flaggedMemberRows(): BatchMemberRow[] {
    return this.memberRows.filter(
      (r) =>
        r.touched &&
        (this.modalRowIds.has(r.rowId) ||
          (!r.skipped && (r.status === 'conflict' || r.status === 'failed'))),
    );
  }

  get flaggedLoanRows(): BatchLoanRow[] {
    return this.loanRows.filter(
      (r) =>
        r.touched &&
        (this.modalRowIds.has(r.rowId) ||
          (!r.skipped && (r.status === 'conflict' || r.status === 'failed'))),
    );
  }

  get flaggedReservationRows(): BatchReservationRow[] {
    return this.reservationRows.filter(
      (r) =>
        r.touched &&
        (this.modalRowIds.has(r.rowId) ||
          (!r.skipped && (r.status === 'conflict' || r.status === 'failed'))),
    );
  }

  openConflictModal(): void {
    this.modalRowIds = new Set(
      this.getActiveRowsWithId()
        .filter((r) => !r.skipped && (r.status === 'conflict' || r.status === 'failed'))
        .map((r) => r.rowId),
    );
    this.showConflictModal = true;
    this.cdr.markForCheck();
  }

  closeConflictModal(): void {
    if (this.saving) return;
    this.showConflictModal = false;
    this.modalRowIds.clear();
    this.cdr.markForCheck();
  }

  get canCommit(): boolean {
    const active = this.getActiveRows().filter((r) => !r.skipped);
    return (
      active.length > 0 &&
      this.fetchingCount === 0 &&
      active.every((r) => r.status === 'ready')
    );
  }

  get modalHasRemainingIssues(): boolean {
    return this.flaggedCount > 0 || this.fetchingCount > 0;
  }

  switchTab(tab: BatchTab): void {
    if (this.activeTab === tab || this.saving) return;
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab },
      replaceUrl: true,
    });
  }

  goHome(event: MouseEvent): void {
    this.transition.navigate('/overview', event);
  }

  bookTitle(bookId: number): string {
    return this.dbBooks.find((b) => b.bookId === bookId)?.title ?? `Book #${bookId}`;
  }

  loadDatabaseSnapshots(): void {
    this.loadingDb = true;
    this.loadError = null;

    forkJoin({
      books: this.booksService.getAll(),
      copies: this.bookCopiesService.getAll(),
      members: this.membersService.getAll(),
      loans: this.loansService.getAll(),
      reservations: this.reservationsService.getAll(),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.dbBooks = data.books;
          this.dbCopies = data.copies;
          this.dbMembers = data.members;
          this.dbLoans = data.loans;
          this.dbReservations = data.reservations;
          this.loadingDb = false;
          this.seedFreshAutoIdsOnUntouchedRows();
          this.revalidateAllTabs();
          this.cdr.markForCheck();
        },
        error: (err: Error) => {
          this.loadingDb = false;
          this.loadError = `Could not load current database records for validation: ${err.message}`;
          this.cdr.markForCheck();
        },
      });
  }

  // --- Row creation & auto-append ---

  private ensureAllTabRowsInitialized(): void {
    if (this.bookRows.length === 0) this.bookRows.push(this.newBookRow());
    if (this.copyRows.length === 0) this.copyRows.push(this.newCopyRow());
    if (this.memberRows.length === 0) this.memberRows.push(this.newMemberRow());
    if (this.loanRows.length === 0) this.loanRows.push(this.newLoanRow());
    if (this.reservationRows.length === 0) this.reservationRows.push(this.newReservationRow());
  }

  private newBookRow(): BatchBookRow {
    return {
      rowId: this.nextRowId++,
      query: '',
      requestId: 0,
      status: 'idle',
      issues: [],
      candidates: [],
      selectedCandidateIdx: -1,
      confirmedCandidate: false,
      skipped: false,
      isbn: '',
      title: '',
      authorName: '',
      publisher: '',
      category: '',
      publicationYear: null,
      coverUrl: null,
      source: 'manual',
      manualTouched: false,
    };
  }

  private newCopyRow(): BatchCopyRow {
    return {
      rowId: this.nextRowId++,
      touched: false,
      status: 'idle',
      issues: [],
      skipped: false,
      bookId: this.dbBooks[0]?.bookId ?? 0,
      accessionNumber: this.nextAccessionNumber(),
      shelfLocation: '',
      copyStatus: 'AVAILABLE',
      conditionNotes: '',
    };
  }

  private newMemberRow(): BatchMemberRow {
    return {
      rowId: this.nextRowId++,
      touched: false,
      status: 'idle',
      issues: [],
      skipped: false,
      membershipNumber: this.nextMembershipNumber(),
      fullName: '',
      email: '',
      phone: '',
      joinDate: todayIso(),
      memberStatus: 'ACTIVE',
    };
  }

  private newLoanRow(): BatchLoanRow {
    const today = todayIso();
    return {
      rowId: this.nextRowId++,
      touched: false,
      status: 'idle',
      issues: [],
      skipped: false,
      loanNumber: this.nextLoanNumber(),
      copyId: this.availableCopies[0]?.copyId ?? 0,
      memberId: this.activeMembers[0]?.memberId ?? 0,
      issueDate: today,
      dueDate: addDaysIso(today, DEFAULT_LOAN_DAYS),
    };
  }

  private newReservationRow(): BatchReservationRow {
    const today = todayIso();
    return {
      rowId: this.nextRowId++,
      touched: false,
      status: 'idle',
      issues: [],
      skipped: false,
      bookId: this.dbBooks[0]?.bookId ?? 0,
      memberId: this.activeMembers[0]?.memberId ?? 0,
      reservationDate: today,
      expiryDate: addDaysIso(today, 7),
      reservationStatus: 'ACTIVE',
    };
  }

  private seedFreshAutoIdsOnUntouchedRows(): void {
    for (const r of this.copyRows) {
      if (!r.touched) {
        if (!r.bookId && this.dbBooks[0]?.bookId) r.bookId = this.dbBooks[0].bookId;
        r.accessionNumber = this.nextAccessionNumber(r.rowId);
      }
    }
    for (const r of this.memberRows) {
      if (!r.touched) {
        r.membershipNumber = this.nextMembershipNumber(r.rowId);
      }
    }
    for (const r of this.loanRows) {
      if (!r.touched) {
        r.loanNumber = this.nextLoanNumber(r.rowId);
        if (!r.copyId && this.availableCopies[0]?.copyId) r.copyId = this.availableCopies[0].copyId;
        if (!r.memberId && this.activeMembers[0]?.memberId) r.memberId = this.activeMembers[0].memberId;
      }
    }
    for (const r of this.reservationRows) {
      if (!r.touched) {
        if (!r.bookId && this.dbBooks[0]?.bookId) r.bookId = this.dbBooks[0].bookId;
        if (!r.memberId && this.activeMembers[0]?.memberId) r.memberId = this.activeMembers[0].memberId;
      }
    }
  }

  private nextAccessionNumber(excludeRowId?: number): string {
    const existing = new Set<string>([
      ...this.dbCopies.map((c) => c.accessionNumber.trim()),
      ...this.copyRows
        .filter((r) => r.rowId !== excludeRowId && r.accessionNumber.trim())
        .map((r) => r.accessionNumber.trim()),
    ]);
    let maxNum = 1000;
    for (const acc of existing) {
      const m = /(\d+)$/.exec(acc);
      if (m) maxNum = Math.max(maxNum, Number(m[1]));
    }
    let candidate = `ACC-${maxNum + 1}`;
    while (existing.has(candidate)) {
      maxNum++;
      candidate = `ACC-${maxNum + 1}`;
    }
    return candidate;
  }

  private nextMembershipNumber(excludeRowId?: number): string {
    const year = new Date().getFullYear();
    const existing = new Set<string>([
      ...this.dbMembers.map((m) => m.membershipNumber.trim()),
      ...this.memberRows
        .filter((r) => r.rowId !== excludeRowId && r.membershipNumber.trim())
        .map((r) => r.membershipNumber.trim()),
    ]);
    let next = Math.max(0, ...this.dbMembers.map((m) => m.memberId ?? 0)) + 1;
    let candidate = `MEM-${year}-${String(next).padStart(3, '0')}`;
    while (existing.has(candidate)) {
      next++;
      candidate = `MEM-${year}-${String(next).padStart(3, '0')}`;
    }
    return candidate;
  }

  private nextLoanNumber(excludeRowId?: number): string {
    const year = new Date().getFullYear();
    const existing = new Set<string>([
      ...this.dbLoans.map((l) => l.loanNumber.trim()),
      ...this.loanRows
        .filter((r) => r.rowId !== excludeRowId && r.loanNumber.trim())
        .map((r) => r.loanNumber.trim()),
    ]);
    let next = Math.max(0, ...this.dbLoans.map((l) => l.loanId ?? 0)) + 1;
    let candidate = `LN-${year}-${String(next).padStart(3, '0')}`;
    while (existing.has(candidate)) {
      next++;
      candidate = `LN-${year}-${String(next).padStart(3, '0')}`;
    }
    return candidate;
  }

  addRow(): void {
    switch (this.activeTab) {
      case 'books':
        this.bookRows.push(this.newBookRow());
        break;
      case 'copies':
        this.copyRows.push(this.newCopyRow());
        break;
      case 'members':
        this.memberRows.push(this.newMemberRow());
        break;
      case 'loans':
        this.loanRows.push(this.newLoanRow());
        break;
      case 'reservations':
        this.reservationRows.push(this.newReservationRow());
        break;
    }
    this.cdr.markForCheck();
  }

  clearEmptyRows(): void {
    if (this.activeTab === 'books') {
      const kept = this.bookRows.filter((r) => this.isBookRowActive(r));
      this.bookRows = kept.length > 0 ? [...kept, this.newBookRow()] : [this.newBookRow()];
    } else if (this.activeTab === 'copies') {
      const kept = this.copyRows.filter((r) => r.touched);
      this.copyRows = kept.length > 0 ? [...kept, this.newCopyRow()] : [this.newCopyRow()];
    } else if (this.activeTab === 'members') {
      const kept = this.memberRows.filter((r) => r.touched);
      this.memberRows = kept.length > 0 ? [...kept, this.newMemberRow()] : [this.newMemberRow()];
    } else if (this.activeTab === 'loans') {
      const kept = this.loanRows.filter((r) => r.touched);
      this.loanRows = kept.length > 0 ? [...kept, this.newLoanRow()] : [this.newLoanRow()];
    } else {
      const kept = this.reservationRows.filter((r) => r.touched);
      this.reservationRows =
        kept.length > 0 ? [...kept, this.newReservationRow()] : [this.newReservationRow()];
    }
    this.revalidateActiveTab();
    this.cdr.markForCheck();
  }

  removeRow(rowId: number): void {
    const timer = this.debounceTimers.get(rowId);
    if (timer) {
      clearTimeout(timer);
      this.debounceTimers.delete(rowId);
    }

    if (this.activeTab === 'books') {
      this.bookRows = this.bookRows.filter((r) => r.rowId !== rowId);
      if (this.bookRows.length === 0) this.bookRows.push(this.newBookRow());
    } else if (this.activeTab === 'copies') {
      this.copyRows = this.copyRows.filter((r) => r.rowId !== rowId);
      if (this.copyRows.length === 0) this.copyRows.push(this.newCopyRow());
    } else if (this.activeTab === 'members') {
      this.memberRows = this.memberRows.filter((r) => r.rowId !== rowId);
      if (this.memberRows.length === 0) this.memberRows.push(this.newMemberRow());
    } else if (this.activeTab === 'loans') {
      this.loanRows = this.loanRows.filter((r) => r.rowId !== rowId);
      if (this.loanRows.length === 0) this.loanRows.push(this.newLoanRow());
    } else {
      this.reservationRows = this.reservationRows.filter((r) => r.rowId !== rowId);
      if (this.reservationRows.length === 0) this.reservationRows.push(this.newReservationRow());
    }
    this.revalidateActiveTab();
    this.cdr.markForCheck();
  }

  // --- Books lookup & editing ---

  onBookQueryInput(row: BatchBookRow): void {
    row.skipped = false;
    row.confirmedCandidate = false;
    row.manualTouched = false;
    this.bannerError = null;
    this.bannerSuccess = null;

    if (this.bookRows[this.bookRows.length - 1]?.rowId === row.rowId && row.query.trim()) {
      this.bookRows.push(this.newBookRow());
    }

    const prev = this.debounceTimers.get(row.rowId);
    if (prev) clearTimeout(prev);

    if (!row.query.trim()) {
      row.requestId++;
      row.status = 'idle';
      row.issues = [];
      row.candidates = [];
      row.selectedCandidateIdx = -1;
      this.clearBookFields(row);
      this.revalidateBookRows();
      this.cdr.markForCheck();
      return;
    }

    const timer = setTimeout(() => {
      this.debounceTimers.delete(row.rowId);
      this.triggerBookLookup(row);
    }, DEBOUNCE_MS);
    this.debounceTimers.set(row.rowId, timer);
  }

  triggerBookLookup(row: BatchBookRow): void {
    const prev = this.debounceTimers.get(row.rowId);
    if (prev) {
      clearTimeout(prev);
      this.debounceTimers.delete(row.rowId);
    }

    const query = row.query.trim();
    if (!query) return;

    row.skipped = false;
    row.requestId++;
    row.status = 'fetching';
    row.issues = [];
    row.candidates = [];
    row.selectedCandidateIdx = -1;
    row.confirmedCandidate = false;
    this.cdr.markForCheck();

    this.lookupQueue$.next({
      rowId: row.rowId,
      requestId: row.requestId,
      query,
    });
  }

  private applyLookupResult(
    job: LookupJob,
    result: { candidates: BookCandidate[]; error?: string },
  ): void {
    const row = this.bookRows.find((r) => r.rowId === job.rowId);
    // Ignore stale response if row was removed or a newer query started
    if (!row || row.requestId !== job.requestId) return;

    row.candidates = result.candidates;
    if (result.candidates.length === 0) {
      row.status = 'failed';
      row.issues = [result.error || 'No matching books found. Enter details manually or skip.'];
      row.selectedCandidateIdx = -1;
      this.cdr.markForCheck();
      return;
    }

    row.selectedCandidateIdx = 0;
    this.copyCandidateIntoRow(row, result.candidates[0]);
    // Single match is auto-confirmed; 2+ matches stay ambiguous until user picks/confirms
    row.confirmedCandidate = result.candidates.length === 1;
    row.status = 'ready'; // Re-evaluated immediately below
    this.revalidateBookRows();
    this.cdr.markForCheck();
  }

  selectCandidate(row: BatchBookRow, idx: number): void {
    const candidate = row.candidates[idx];
    if (!candidate) return;
    row.selectedCandidateIdx = idx;
    row.confirmedCandidate = true;
    row.skipped = false;
    this.copyCandidateIntoRow(row, candidate);
    this.revalidateBookRows();
    this.cdr.markForCheck();
  }

  onBookFieldChange(row: BatchBookRow): void {
    row.manualTouched = true;
    row.confirmedCandidate = true;
    row.source = 'manual';
    row.skipped = false;
    if (this.bookRows[this.bookRows.length - 1]?.rowId === row.rowId) {
      this.bookRows.push(this.newBookRow());
    }
    this.revalidateBookRows();
    this.cdr.markForCheck();
  }

  private copyCandidateIntoRow(row: BatchBookRow, c: BookCandidate): void {
    row.isbn = c.isbn;
    row.title = c.title;
    row.authorName = c.authorName;
    row.publisher = c.publisher;
    row.category = c.category;
    row.publicationYear = c.publicationYear;
    row.coverUrl = c.coverUrl ?? null;
    row.source = c.source;
  }

  private clearBookFields(row: BatchBookRow): void {
    row.isbn = '';
    row.title = '';
    row.authorName = '';
    row.publisher = '';
    row.category = '';
    row.publicationYear = null;
    row.coverUrl = null;
    row.source = 'manual';
  }

  // --- Non-book row change hooks ---

  onCopyRowChange(row: BatchCopyRow): void {
    row.touched = true;
    row.skipped = false;
    this.bannerError = null;
    this.bannerSuccess = null;
    if (this.copyRows[this.copyRows.length - 1]?.rowId === row.rowId) {
      this.copyRows.push(this.newCopyRow());
    }
    this.revalidateCopyRows();
    this.cdr.markForCheck();
  }

  onMemberRowChange(row: BatchMemberRow): void {
    row.touched = true;
    row.skipped = false;
    this.bannerError = null;
    this.bannerSuccess = null;
    if (this.memberRows[this.memberRows.length - 1]?.rowId === row.rowId) {
      this.memberRows.push(this.newMemberRow());
    }
    this.revalidateMemberRows();
    this.cdr.markForCheck();
  }

  onLoanRowChange(row: BatchLoanRow): void {
    row.touched = true;
    row.skipped = false;
    this.bannerError = null;
    this.bannerSuccess = null;
    if (this.loanRows[this.loanRows.length - 1]?.rowId === row.rowId) {
      this.loanRows.push(this.newLoanRow());
    }
    this.revalidateLoanRows();
    this.cdr.markForCheck();
  }

  onReservationRowChange(row: BatchReservationRow): void {
    row.touched = true;
    row.skipped = false;
    this.bannerError = null;
    this.bannerSuccess = null;
    if (this.reservationRows[this.reservationRows.length - 1]?.rowId === row.rowId) {
      this.reservationRows.push(this.newReservationRow());
    }
    this.revalidateReservationRows();
    this.cdr.markForCheck();
  }

  toggleSkip(row: { skipped: boolean }): void {
    row.skipped = !row.skipped;
    this.revalidateActiveTab();
    this.cdr.markForCheck();
  }

  // --- 3-way validation ---

  private isBookRowActive(row: BatchBookRow): boolean {
    return (
      Boolean(row.query.trim()) ||
      row.manualTouched ||
      Boolean(row.title.trim()) ||
      Boolean(row.isbn.trim())
    );
  }

  private revalidateAllTabs(): void {
    this.revalidateBookRows();
    this.revalidateCopyRows();
    this.revalidateMemberRows();
    this.revalidateLoanRows();
    this.revalidateReservationRows();
  }

  private revalidateActiveTab(): void {
    switch (this.activeTab) {
      case 'books':
        this.revalidateBookRows();
        break;
      case 'copies':
        this.revalidateCopyRows();
        break;
      case 'members':
        this.revalidateMemberRows();
        break;
      case 'loans':
        this.revalidateLoanRows();
        break;
      case 'reservations':
        this.revalidateReservationRows();
        break;
    }
  }

  private revalidateBookRows(): void {
    const dbIsbns = new Set(this.dbBooks.map((b) => normalizeIsbn(b.isbn)));
    const batchIsbnCounts = new Map<string, number>();

    for (const r of this.bookRows) {
      if (!this.isBookRowActive(r) || r.skipped || r.status === 'fetching') continue;
      const norm = normalizeIsbn(r.isbn);
      if (norm) batchIsbnCounts.set(norm, (batchIsbnCounts.get(norm) ?? 0) + 1);
    }

    for (const r of this.bookRows) {
      if (!this.isBookRowActive(r)) {
        r.status = 'idle';
        r.issues = [];
        continue;
      }
      if (r.skipped || r.status === 'fetching') continue;

      // Preserve failed state until user either edits fields manually or retries lookup
      if (r.status === 'failed' && !r.manualTouched && r.candidates.length === 0) {
        if (r.issues.length === 0) r.issues = ['Lookup failed. Retry or enter details manually.'];
        continue;
      }

      const issues: string[] = [];
      if (r.candidates.length > 1 && !r.confirmedCandidate) {
        issues.push(`${r.candidates.length} matches found — select the right edition`);
      }

      issues.push(...validateBookFields(r));

      const norm = normalizeIsbn(r.isbn);
      if (norm && dbIsbns.has(norm)) {
        issues.push(`ISBN already exists in database: ${r.isbn.trim()}`);
      }
      if (norm && (batchIsbnCounts.get(norm) ?? 0) > 1) {
        issues.push(`Duplicate ISBN in this batch: ${r.isbn.trim()}`);
      }

      r.issues = issues;
      r.status = issues.length > 0 ? 'conflict' : 'ready';
    }
  }

  private revalidateCopyRows(): void {
    const dbAcc = new Set(this.dbCopies.map((c) => c.accessionNumber.trim().toLowerCase()));
    const dbBookIds = new Set(this.dbBooks.map((b) => b.bookId));
    const batchAccCounts = new Map<string, number>();

    for (const r of this.copyRows) {
      if (!r.touched || r.skipped) continue;
      const key = r.accessionNumber.trim().toLowerCase();
      if (key) batchAccCounts.set(key, (batchAccCounts.get(key) ?? 0) + 1);
    }

    for (const r of this.copyRows) {
      if (!r.touched) {
        r.status = 'idle';
        r.issues = [];
        continue;
      }
      if (r.skipped) continue;

      const issues: string[] = [];
      const acc = r.accessionNumber.trim();
      const shelf = r.shelfLocation.trim();
      if (!r.bookId || !dbBookIds.has(Number(r.bookId))) issues.push('Select a valid book');
      if (!acc) issues.push('Missing accession number');
      else if (acc.length > 40) issues.push('Accession number exceeds 40 characters');
      else {
        if (dbAcc.has(acc.toLowerCase())) issues.push(`Accession exists in DB: ${acc}`);
        if ((batchAccCounts.get(acc.toLowerCase()) ?? 0) > 1) {
          issues.push(`Duplicate accession in batch: ${acc}`);
        }
      }
      if (!shelf) issues.push('Missing shelf location');
      else if (shelf.length > 50) issues.push('Shelf location exceeds 50 characters');
      if ((r.conditionNotes ?? '').length > 255) {
        issues.push('Condition notes exceed 255 characters');
      }
      if ((r.copyStatus as string) === 'ISSUED') {
        issues.push('New copies cannot be created as ISSUED');
      }

      r.issues = issues;
      r.status = issues.length > 0 ? 'conflict' : 'ready';
    }
  }

  private revalidateMemberRows(): void {
    const dbNums = new Set(this.dbMembers.map((m) => m.membershipNumber.trim().toLowerCase()));
    const dbEmails = new Set(this.dbMembers.map((m) => m.email.trim().toLowerCase()));
    const batchNumCounts = new Map<string, number>();
    const batchEmailCounts = new Map<string, number>();

    for (const r of this.memberRows) {
      if (!r.touched || r.skipped) continue;
      const num = r.membershipNumber.trim().toLowerCase();
      const email = r.email.trim().toLowerCase();
      if (num) batchNumCounts.set(num, (batchNumCounts.get(num) ?? 0) + 1);
      if (email) batchEmailCounts.set(email, (batchEmailCounts.get(email) ?? 0) + 1);
    }

    for (const r of this.memberRows) {
      if (!r.touched) {
        r.status = 'idle';
        r.issues = [];
        continue;
      }
      if (r.skipped) continue;

      const issues: string[] = [];
      const num = r.membershipNumber.trim();
      const name = r.fullName.trim();
      const email = r.email.trim();
      const phone = r.phone.trim();

      if (!num) issues.push('Missing membership number');
      else if (num.length > 30) issues.push('Membership number exceeds 30 characters');
      else {
        if (dbNums.has(num.toLowerCase())) issues.push(`Membership # exists in DB: ${num}`);
        if ((batchNumCounts.get(num.toLowerCase()) ?? 0) > 1) {
          issues.push(`Duplicate membership # in batch: ${num}`);
        }
      }

      if (!name) issues.push('Missing full name');
      else if (name.length > 150) issues.push('Full name exceeds 150 characters');

      if (!email) issues.push('Missing email');
      else if (email.length > 150) issues.push('Email exceeds 150 characters');
      else if (!EMAIL_RE.test(email)) issues.push('Invalid email format');
      else {
        if (dbEmails.has(email.toLowerCase())) issues.push(`Email exists in DB: ${email}`);
        if ((batchEmailCounts.get(email.toLowerCase()) ?? 0) > 1) {
          issues.push(`Duplicate email in batch: ${email}`);
        }
      }

      if (!phone) issues.push('Missing phone number');
      else if (phone.length > 20) issues.push('Phone exceeds 20 characters');

      if (!r.joinDate) issues.push('Missing join date');

      r.issues = issues;
      r.status = issues.length > 0 ? 'conflict' : 'ready';
    }
  }

  private revalidateLoanRows(): void {
    const dbNums = new Set(this.dbLoans.map((l) => l.loanNumber.trim().toLowerCase()));
    const availIds = new Set(this.availableCopies.map((c) => c.copyId));
    const activeMemberIds = new Set(this.activeMembers.map((m) => m.memberId));
    const batchNumCounts = new Map<string, number>();
    const batchCopyCounts = new Map<number, number>();

    for (const r of this.loanRows) {
      if (!r.touched || r.skipped) continue;
      const num = r.loanNumber.trim().toLowerCase();
      if (num) batchNumCounts.set(num, (batchNumCounts.get(num) ?? 0) + 1);
      if (r.copyId) batchCopyCounts.set(Number(r.copyId), (batchCopyCounts.get(Number(r.copyId)) ?? 0) + 1);
    }

    for (const r of this.loanRows) {
      if (!r.touched) {
        r.status = 'idle';
        r.issues = [];
        continue;
      }
      if (r.skipped) continue;

      const issues: string[] = [];
      const num = r.loanNumber.trim();
      const copyId = Number(r.copyId);
      const memberId = Number(r.memberId);

      if (!num) issues.push('Missing loan number');
      else if (num.length > 40) issues.push('Loan number exceeds 40 characters');
      else {
        if (dbNums.has(num.toLowerCase())) issues.push(`Loan # exists in DB: ${num}`);
        if ((batchNumCounts.get(num.toLowerCase()) ?? 0) > 1) {
          issues.push(`Duplicate loan # in batch: ${num}`);
        }
      }

      if (!copyId || !availIds.has(copyId)) issues.push('Copy is not AVAILABLE for loan');
      else if ((batchCopyCounts.get(copyId) ?? 0) > 1) {
        issues.push('Same copy selected in multiple batch rows');
      }

      if (!memberId || !activeMemberIds.has(memberId)) issues.push('Member is not ACTIVE');
      if (!r.issueDate) issues.push('Missing issue date');
      if (!r.dueDate) issues.push('Missing due date');
      if (r.issueDate && r.dueDate && r.dueDate < r.issueDate) {
        issues.push('Due date cannot be before issue date');
      }

      r.issues = issues;
      r.status = issues.length > 0 ? 'conflict' : 'ready';
    }
  }

  private revalidateReservationRows(): void {
    const dbBookIds = new Set(this.dbBooks.map((b) => b.bookId));
    const activeMemberIds = new Set(this.activeMembers.map((m) => m.memberId));
    const dbActivePairs = new Set(
      this.dbReservations
        .filter((r) => r.reservationStatus === 'ACTIVE')
        .map((r) => `${r.bookId}|${r.memberId}`),
    );
    const batchActivePairCounts = new Map<string, number>();

    for (const r of this.reservationRows) {
      if (!r.touched || r.skipped || r.reservationStatus !== 'ACTIVE') continue;
      if (r.bookId && r.memberId) {
        const key = `${Number(r.bookId)}|${Number(r.memberId)}`;
        batchActivePairsAdd(batchActivePairCounts, key);
      }
    }

    for (const r of this.reservationRows) {
      if (!r.touched) {
        r.status = 'idle';
        r.issues = [];
        continue;
      }
      if (r.skipped) continue;

      const issues: string[] = [];
      const bookId = Number(r.bookId);
      const memberId = Number(r.memberId);

      if (!bookId || !dbBookIds.has(bookId)) issues.push('Select a valid book');
      if (!memberId || !activeMemberIds.has(memberId)) issues.push('Member is not ACTIVE');
      if (!r.reservationDate) issues.push('Missing reservation date');
      if (!r.expiryDate) issues.push('Missing expiry date');
      if (r.reservationDate && r.expiryDate && r.expiryDate < r.reservationDate) {
        issues.push('Expiry date cannot be before reservation date');
      }

      if (r.reservationStatus === 'ACTIVE' && bookId && memberId) {
        const pair = `${bookId}|${memberId}`;
        if (dbActivePairs.has(pair)) {
          issues.push('Member already has an ACTIVE reservation for this book');
        }
        if ((batchActivePairCounts.get(pair) ?? 0) > 1) {
          issues.push('Duplicate ACTIVE reservation for same book & member in batch');
        }
      }

      r.issues = issues;
      r.status = issues.length > 0 ? 'conflict' : 'ready';
    }
  }

  // --- Done / Modal / Commit ---

  onDoneClick(): void {
    this.bannerError = null;
    this.bannerSuccess = null;

    if (this.activeRowsCount === 0) {
      this.bannerError = 'Add at least one entry before clicking Done.';
      this.cdr.markForCheck();
      return;
    }

    if (this.fetchingCount > 0) {
      this.bannerError = `Still fetching metadata for ${this.fetchingCount} book(s). Nothing was saved — wait for fetches to finish or review/edit them manually first.`;
      this.cdr.markForCheck();
      return;
    }

    this.revalidateActiveTab();

    const nonSkipped = this.getActiveRows().filter((r) => !r.skipped);
    if (nonSkipped.length === 0) {
      this.bannerError = 'Every row is skipped — nothing to save.';
      this.cdr.markForCheck();
      return;
    }

    // Never auto-commit if ANY row is conflict or failed
    if (this.flaggedCount > 0) {
      this.openConflictModal();
      return;
    }

    this.commitReadyRows();
  }

  cancelPendingAndReview(): void {
    for (const r of this.bookRows) {
      if (r.status === 'fetching') {
        r.requestId++;
        r.status = 'failed';
        r.issues = ['Fetch cancelled by user — retry or enter details manually.'];
      }
    }
    this.bannerError = null;
    this.openConflictModal();
  }

  commitReadyRows(): void {
    if (this.saving) return;

    this.revalidateActiveTab();
    if (!this.canCommit) {
      this.bannerError =
        'Cannot save yet: resolve, manually complete, or skip all flagged rows first.';
      this.showConflictModal = this.flaggedCount > 0;
      this.cdr.markForCheck();
      return;
    }

    this.saving = true;
    this.bannerError = null;

    if (this.activeTab === 'books') {
      const targets = this.bookRows.filter(
        (r) => this.isBookRowActive(r) && !r.skipped && r.status === 'ready',
      );
      this.executeCommit(
        targets,
        (r) => this.booksService.create(toBookPayload(r)),
        (saved) => {
          this.dbBooks = [...this.dbBooks, ...saved];
          const savedIds = new Set(targets.map((r) => r.rowId));
          this.bookRows = this.bookRows.filter((r) => !savedIds.has(r.rowId));
          if (this.bookRows.length === 0) this.bookRows.push(this.newBookRow());
        },
        (failed) => {
          const failedIds = new Set(failed.map((f) => f.row.rowId));
          this.bookRows = this.bookRows.filter(
            (r) => !targets.some((t) => t.rowId === r.rowId) || failedIds.has(r.rowId),
          );
          for (const f of failed) {
            f.row.status = 'failed';
            f.row.issues = [f.message];
          }
        },
      );
      return;
    }

    if (this.activeTab === 'copies') {
      const targets = this.copyRows.filter((r) => r.touched && !r.skipped && r.status === 'ready');
      this.executeCommit(
        targets,
        (r) =>
          this.bookCopiesService.create({
            bookId: Number(r.bookId),
            accessionNumber: r.accessionNumber.trim(),
            shelfLocation: r.shelfLocation.trim(),
            copyStatus: r.copyStatus,
            conditionNotes: r.conditionNotes.trim() || null,
          }),
        (saved) => {
          this.dbCopies = [...this.dbCopies, ...saved];
          const savedIds = new Set(targets.map((r) => r.rowId));
          this.copyRows = this.copyRows.filter((r) => !savedIds.has(r.rowId));
          if (this.copyRows.length === 0) this.copyRows.push(this.newCopyRow());
        },
        (failed) => {
          const failedIds = new Set(failed.map((f) => f.row.rowId));
          this.copyRows = this.copyRows.filter(
            (r) => !targets.some((t) => t.rowId === r.rowId) || failedIds.has(r.rowId),
          );
          for (const f of failed) {
            f.row.status = 'failed';
            f.row.issues = [f.message];
          }
        },
      );
      return;
    }

    if (this.activeTab === 'members') {
      const targets = this.memberRows.filter((r) => r.touched && !r.skipped && r.status === 'ready');
      this.executeCommit(
        targets,
        (r) =>
          this.membersService.create({
            membershipNumber: r.membershipNumber.trim(),
            fullName: r.fullName.trim(),
            email: r.email.trim(),
            phone: r.phone.trim(),
            joinDate: r.joinDate,
            memberStatus: r.memberStatus,
          }),
        (saved) => {
          this.dbMembers = [...this.dbMembers, ...saved];
          const savedIds = new Set(targets.map((r) => r.rowId));
          this.memberRows = this.memberRows.filter((r) => !savedIds.has(r.rowId));
          if (this.memberRows.length === 0) this.memberRows.push(this.newMemberRow());
        },
        (failed) => {
          const failedIds = new Set(failed.map((f) => f.row.rowId));
          this.memberRows = this.memberRows.filter(
            (r) => !targets.some((t) => t.rowId === r.rowId) || failedIds.has(r.rowId),
          );
          for (const f of failed) {
            f.row.status = 'failed';
            f.row.issues = [f.message];
          }
        },
      );
      return;
    }

    if (this.activeTab === 'loans') {
      const targets = this.loanRows.filter((r) => r.touched && !r.skipped && r.status === 'ready');
      this.executeCommit(
        targets,
        (r) =>
          this.loansService.create({
            loanNumber: r.loanNumber.trim(),
            copyId: Number(r.copyId),
            memberId: Number(r.memberId),
            issueDate: r.issueDate,
            dueDate: r.dueDate,
            returnDate: null,
            loanStatus: 'ACTIVE',
          }),
        (saved) => {
          this.dbLoans = [...this.dbLoans, ...saved];
          const issuedCopyIds = new Set(saved.map((l) => l.copyId));
          this.dbCopies = this.dbCopies.map((c) =>
            c.copyId !== undefined && issuedCopyIds.has(c.copyId)
              ? { ...c, copyStatus: 'ISSUED' }
              : c,
          );
          const savedIds = new Set(targets.map((r) => r.rowId));
          this.loanRows = this.loanRows.filter((r) => !savedIds.has(r.rowId));
          if (this.loanRows.length === 0) this.loanRows.push(this.newLoanRow());
        },
        (failed) => {
          const failedIds = new Set(failed.map((f) => f.row.rowId));
          this.loanRows = this.loanRows.filter(
            (r) => !targets.some((t) => t.rowId === r.rowId) || failedIds.has(r.rowId),
          );
          for (const f of failed) {
            f.row.status = 'failed';
            f.row.issues = [f.message];
          }
        },
      );
      return;
    }

    const targets = this.reservationRows.filter(
      (r) => r.touched && !r.skipped && r.status === 'ready',
    );
    this.executeCommit(
      targets,
      (r) =>
        this.reservationsService.create({
          bookId: Number(r.bookId),
          memberId: Number(r.memberId),
          reservationDate: r.reservationDate,
          expiryDate: r.expiryDate,
          reservationStatus: r.reservationStatus,
        }),
      (saved) => {
        this.dbReservations = [...this.dbReservations, ...saved];
        const savedIds = new Set(targets.map((r) => r.rowId));
        this.reservationRows = this.reservationRows.filter((r) => !savedIds.has(r.rowId));
        if (this.reservationRows.length === 0) this.reservationRows.push(this.newReservationRow());
      },
      (failed) => {
        const failedIds = new Set(failed.map((f) => f.row.rowId));
        this.reservationRows = this.reservationRows.filter(
          (r) => !targets.some((t) => t.rowId === r.rowId) || failedIds.has(r.rowId),
        );
        for (const f of failed) {
          f.row.status = 'failed';
          f.row.issues = [f.message];
        }
      },
    );
  }

  private executeCommit<TRow extends { rowId: number; status: RowStatus; issues: string[] }, TRes>(
    targets: TRow[],
    createFn: (row: TRow) => Observable<TRes>,
    onAllSaved: (saved: TRes[]) => void,
    onPartialFailure: (failed: { row: TRow; message: string }[]) => void,
  ): void {
    const requests = targets.map((row) =>
      createFn(row).pipe(
        map((item) => ({ ok: true as const, row, item })),
        catchError((err: Error) =>
          of({ ok: false as const, row, message: err.message || 'Server rejected this record.' }),
        ),
      ),
    );

    forkJoin(requests)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (results) => {
          const saved = results
            .filter((r): r is { ok: true; row: TRow; item: TRes } => r.ok)
            .map((r) => r.item);
          const failed = results
            .filter((r): r is { ok: false; row: TRow; message: string } => !r.ok)
            .map((r) => ({ row: r.row, message: r.message }));

          this.saving = false;

          if (failed.length === 0) {
            onAllSaved(saved);
            this.showConflictModal = false;
            this.bannerSuccess = `Saved ${saved.length} ${this.activeTabMeta.label.toLowerCase()} record${saved.length === 1 ? '' : 's'} to MySQL.`;
            this.seedFreshAutoIdsOnUntouchedRows();
            this.revalidateAllTabs();
          } else {
            // Update DB snapshot with any succeeded rows and keep failed rows open for user action
            if (saved.length > 0) {
              const savedIds = new Set(results.filter((r) => r.ok).map((r) => r.row.rowId));
              const remainingTargets = targets.filter((t) => savedIds.has(t.rowId));
              if (remainingTargets.length > 0) {
                this.loadDatabaseSnapshots();
              }
            }
            onPartialFailure(failed);
            this.modalRowIds = new Set(failed.map((f) => f.row.rowId));
            this.showConflictModal = true;
            this.bannerError =
              saved.length > 0
                ? `Saved ${saved.length} record(s), but ${failed.length} failed validation or saving on the server. Review them below.`
                : `Failed to save ${failed.length} record(s). Review the server errors below.`;
          }

          this.cdr.markForCheck();
        },
      });
  }

  private getActiveRows(): { skipped: boolean; status: RowStatus }[] {
    return this.getActiveRowsWithId();
  }

  private getActiveRowsWithId(): { rowId: number; skipped: boolean; status: RowStatus }[] {
    switch (this.activeTab) {
      case 'books':
        return this.bookRows.filter((r) => this.isBookRowActive(r));
      case 'copies':
        return this.copyRows.filter((r) => r.touched);
      case 'members':
        return this.memberRows.filter((r) => r.touched);
      case 'loans':
        return this.loanRows.filter((r) => r.touched);
      case 'reservations':
        return this.reservationRows.filter((r) => r.touched);
    }
  }
}

function batchActivePairsAdd(mapObj: Map<string, number>, key: string): void {
  mapObj.set(key, (mapObj.get(key) ?? 0) + 1);
}

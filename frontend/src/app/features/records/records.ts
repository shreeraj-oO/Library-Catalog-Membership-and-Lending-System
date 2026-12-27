import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  HostListener,
  OnInit,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Observable, catchError, forkJoin, map, of } from 'rxjs';
import {
  Book,
  BookCopy,
  CopyStatus,
  Loan,
  LoanStatus,
  Member,
  MemberStatus,
  Reservation,
  ReservationStatus,
} from '../../core/models/library.models';
import { RingTransitionService } from '../../core/ring-transition.service';
import { BookCopiesService } from '../../core/services/book-copies.service';
import { BooksService } from '../../core/services/books.service';
import { LoansService } from '../../core/services/loans.service';
import { MembersService } from '../../core/services/members.service';
import { ReservationsService } from '../../core/services/reservations.service';
import { LibraryExportService } from '../../core/services/library-export.service';

type RecordKind = 'copies' | 'members' | 'loans' | 'reservations';

interface RecordRow {
  id: number;
  key: string;
  title: string;
  subtitle: string;
  status: string;
  fields: { label: string; value: string }[];
  shelfLocation?: string;
  conditionNotes?: string | null;
  publicationYear?: number;
  bookCopyCount?: number;
  joinDate?: string;
  issueDate?: string;
  dueDate?: string;
  returnDate?: string | null;
  reservationDate?: string;
  expiryDate?: string;
}

const MS_PER_DAY = 86_400_000;
const DEFAULT_LOAN_DAYS = 15;

const DATE_FORMATTER = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function addDaysIso(iso: string, days: number): string {
  const dt = new Date(`${iso}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function parseUtcDay(iso: string): number {
  return Date.parse(`${iso}T00:00:00Z`);
}

function daysBetween(fromIso: string, toIso: string): number {
  return Math.max(0, Math.round((parseUtcDay(toIso) - parseUtcDay(fromIso)) / MS_PER_DAY));
}

@Component({
  selector: 'app-records',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './records.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host {
        display: flex;
        flex: 1 1 0;
        min-height: 0;
        width: 100%;
      }
    `,
  ],
})
export class Records implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly transition = inject(RingTransitionService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly booksService = inject(BooksService);
  private readonly bookCopiesService = inject(BookCopiesService);
  private readonly membersService = inject(MembersService);
  private readonly loansService = inject(LoansService);
  private readonly reservationsService = inject(ReservationsService);
  private readonly libraryExportService = inject(LibraryExportService);

  private readonly routeData = toSignal(this.route.data, {
    initialValue: this.route.snapshot.data,
  });

  get kind(): RecordKind {
    return this.routeData()['kind'] as RecordKind;
  }
  get title(): string {
    return this.routeData()['title'] as string;
  }
  get section(): string {
    return this.routeData()['section'] as string;
  }
  get addButtonLabel(): string {
    switch (this.kind) {
      case 'copies':
        return '+ Add copies';
      case 'members':
        return '+ Add members';
      case 'loans':
        return '+ Issue loans';
      case 'reservations':
        return '+ Add reservations';
    }
  }

  search = '';
  status = 'All';
  showFilters = false;

  // Granular filters
  shelfFilter = 'All';
  conditionQuery = '';
  copySort: 'default' | 'year-asc' | 'year-desc' | 'copies-asc' | 'copies-desc' = 'default';
  joinExactDate = '';
  joinFrom = '';
  joinTo = '';
  joinMonth = 'All';
  joinDay: number | null = null;
  issuedFrom = '';
  issuedTo = '';
  dueBy = '';
  returnedFrom = '';
  returnedTo = '';
  returnState: 'All' | 'RETURNED' | 'OPEN' = 'All';
  loanSort: 'default' | 'issue-asc' | 'issue-desc' | 'due-asc' | 'due-desc' = 'default';
  reservedFrom = '';
  reservedTo = '';
  expiresBy = '';
  reservationSort: 'default' | 'reserved-asc' | 'reserved-desc' | 'expiry-asc' | 'expiry-desc' =
    'default';

  // Bulk multi-select delete (no per-row Remove button)
  deleteMode = false;
  readonly selectedIds = new Set<number>();
  confirmBulkDelete = false;
  noticeMessage: string | null = null;

  // Active CRUD / Return modals
  showForm = false;
  editingId: number | null = null;
  formError: string | null = null;
  showReturnModal = false;
  returningLoan: Loan | null = null;
  returnDateInput = todayIso();
  returnDamaged = false;
  showExtendModal = false;
  extendingLoan: Loan | null = null;
  extendDateInput = todayIso();

  private readonly dataVersion = signal(0);
  private readonly apiBooks = signal<Book[]>([]);
  private readonly apiCopies = signal<BookCopy[]>([]);
  private readonly apiMembers = signal<Member[]>([]);
  private readonly apiLoans = signal<Loan[]>([]);
  private readonly apiReservations = signal<Reservation[]>([]);

  copyForm: BookCopy = this.emptyCopy();
  memberForm: Member = this.emptyMember();
  loanForm: Loan = this.emptyLoan();
  reservationForm: Reservation = this.emptyReservation();

  readonly copyStatusOptions: CopyStatus[] = ['AVAILABLE', 'ISSUED', 'MAINTENANCE'];
  readonly memberStatusOptions: MemberStatus[] = ['ACTIVE', 'INACTIVE', 'SUSPENDED'];
  readonly loanStatusOptions: LoanStatus[] = ['ACTIVE', 'OVERDUE', 'RETURNED'];
  readonly reservationStatusOptions: ReservationStatus[] = [
    'ACTIVE',
    'FULFILLED',
    'CANCELLED',
    'EXPIRED',
  ];

  readonly months = [
    { value: '01', label: 'January' },
    { value: '02', label: 'February' },
    { value: '03', label: 'March' },
    { value: '04', label: 'April' },
    { value: '05', label: 'May' },
    { value: '06', label: 'June' },
    { value: '07', label: 'July' },
    { value: '08', label: 'August' },
    { value: '09', label: 'September' },
    { value: '10', label: 'October' },
    { value: '11', label: 'November' },
    { value: '12', label: 'December' },
  ];

  private lastRowsKey = '';
  private cachedRows: RecordRow[] = [];
  private cachedStatuses: string[] = ['All'];
  private cachedShelves: string[] = ['All'];

  ngOnInit(): void {
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const initialStatus = params.get('status');
        this.status = initialStatus ? initialStatus.toUpperCase() : 'All';
        this.cdr.markForCheck();
      });

    if (this.kind === 'copies') {
      this.loadCopies();
      this.loadLoans();
      this.loadMembers();
      this.loadBooks();
    } else if (this.kind === 'members') {
      this.loadMembers();
      this.loadLoans();
      this.loadCopies();
      this.loadBooks();
    } else if (this.kind === 'loans') {
      this.loadLoans();
      this.loadCopies();
      this.loadMembers();
      this.loadBooks();
    } else if (this.kind === 'reservations') {
      this.loadReservations();
      this.loadMembers();
      this.loadBooks();
    }

    const activeKind = this.kind;
    this.libraryExportService.registerActivePage(activeKind, () => this.filteredRows);
    this.destroyRef.onDestroy(() => this.libraryExportService.clearActivePage(activeKind));
  }

  loadBooks(): void {
    this.booksService
      .getAll()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (books) => {
          this.apiBooks.set(books);
          this.markDataChanged();
        },
        error: (err: Error) => {
          console.error('Error fetching books:', err);
          this.cdr.markForCheck();
        },
      });
  }

  loadCopies(): void {
    this.bookCopiesService
      .getAll()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (copies) => {
          this.apiCopies.set(copies);
          this.markDataChanged();
        },
        error: (err: Error) => {
          this.noticeMessage = err.message;
          console.error('Error fetching copies:', err);
          this.cdr.markForCheck();
        },
      });
  }

  loadMembers(): void {
    this.membersService
      .getAll()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (members) => {
          this.apiMembers.set(members);
          this.markDataChanged();
        },
        error: (err: Error) => {
          this.noticeMessage = err.message;
          console.error('Error fetching members:', err);
          this.cdr.markForCheck();
        },
      });
  }

  loadLoans(): void {
    this.loansService
      .getAll()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (loans) => {
          this.apiLoans.set(loans);
          this.markDataChanged();
        },
        error: (err: Error) => {
          this.noticeMessage = err.message;
          console.error('Error fetching loans:', err);
          this.cdr.markForCheck();
        },
      });
  }

  loadReservations(): void {
    this.reservationsService
      .getAll()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (reservations) => {
          this.apiReservations.set(reservations);
          this.markDataChanged();
        },
        error: (err: Error) => {
          this.noticeMessage = err.message;
          console.error('Error fetching reservations:', err);
          this.cdr.markForCheck();
        },
      });
  }

  private markDataChanged(): void {
    this.dataVersion.update((v) => v + 1);
    this.lastRowsKey = '';
    this.refreshRowsIfNeeded();
    this.cdr.markForCheck();
  }

  @HostListener('window:keydown.escape')
  onEscape(): void {
    if (this.noticeMessage) {
      this.noticeMessage = null;
    } else if (this.confirmBulkDelete) {
      this.confirmBulkDelete = false;
    } else if (this.showExtendModal) {
      this.closeExtendModal();
    } else if (this.showReturnModal) {
      this.closeReturnModal();
    } else if (this.showForm) {
      this.closeForm();
    } else if (this.deleteMode) {
      this.exitDeleteMode();
    }
  }

  get availableCopies(): BookCopy[] {
    return this.apiCopies().filter(
      (copy) =>
        copy.copyStatus === 'AVAILABLE' &&
        !(copy.copyId !== undefined && this.activeLoanForCopy(copy.copyId)),
    );
  }

  get activeMembers(): Member[] {
    return this.apiMembers().filter((member) => member.memberStatus === 'ACTIVE');
  }

  get allMembers(): Member[] {
    return this.apiMembers();
  }

  get books(): Book[] {
    return this.apiBooks();
  }

  bookTitle(bookId: number): string {
    return this.apiBooks().find((book) => book.bookId === bookId)?.title ?? `Book #${bookId}`;
  }

  memberName(memberId: number): string {
    return (
      this.apiMembers().find((member) => member.memberId === memberId)?.fullName ??
      `Member #${memberId}`
    );
  }

  copyName(copyId: number): string {
    return (
      this.apiCopies().find((copy) => copy.copyId === copyId)?.accessionNumber ?? `Copy #${copyId}`
    );
  }

  bookTitleForCopy(copyId: number): string {
    const copy = this.apiCopies().find((c) => c.copyId === copyId);
    return copy ? this.bookTitle(copy.bookId) : this.copyName(copyId);
  }

  private activeLoanForCopy(copyId: number): Loan | undefined {
    return this.apiLoans().find(
      (loan) =>
        loan.copyId === copyId &&
        loan.returnDate == null &&
        (loan.loanStatus === 'ACTIVE' || loan.loanStatus === 'OVERDUE'),
    );
  }

  extensionDays(loan: Loan): number {
    return Math.max(0, daysBetween(loan.issueDate, loan.dueDate) - DEFAULT_LOAN_DAYS);
  }

  private loanDurationLabel(loan: Loan): string {
    const ext = this.extensionDays(loan);
    const extTag = ext > 0 ? ` · Extended (+${ext}d)` : '';
    if (loan.loanStatus === 'RETURNED' && loan.returnDate) {
      return `Returned in ${daysBetween(loan.issueDate, loan.returnDate)}d${extTag}`;
    }
    const today = todayIso();
    const held = daysBetween(loan.issueDate, today);
    const overdue = Math.round((parseUtcDay(today) - parseUtcDay(loan.dueDate)) / MS_PER_DAY);
    return overdue > 0 ? `${held}d held · ${overdue}d overdue${extTag}` : `${held}d held${extTag}`;
  }

  private refreshRowsIfNeeded(): void {
    const kind = this.kind;
    const key = `${kind}:${this.dataVersion()}:${this.apiBooks().length}:${this.apiCopies().length}:${this.apiMembers().length}:${this.apiLoans().length}:${this.apiReservations().length}`;
    if (key === this.lastRowsKey) return;
    this.lastRowsKey = key;

    switch (kind) {
      case 'copies': {
        const copyCountsByBook = new Map<number, number>();
        for (const c of this.apiCopies()) {
          copyCountsByBook.set(c.bookId, (copyCountsByBook.get(c.bookId) ?? 0) + 1);
        }
        const yearByBook = new Map<number, number>();
        for (const b of this.apiBooks()) {
          if (b.bookId !== undefined) yearByBook.set(b.bookId, b.publicationYear);
        }
        this.cachedRows = this.apiCopies().map((copy) => {
          const activeLoan =
            copy.copyId !== undefined ? this.activeLoanForCopy(copy.copyId) : undefined;
          return {
            id: copy.copyId ?? 0,
            key: copy.accessionNumber,
            title: this.bookTitle(copy.bookId),
            subtitle: copy.accessionNumber,
            status: copy.copyStatus,
            shelfLocation: copy.shelfLocation,
            conditionNotes: copy.conditionNotes,
            publicationYear: yearByBook.get(copy.bookId),
            bookCopyCount: copyCountsByBook.get(copy.bookId) ?? 0,
            fields: [
              { label: 'Shelf', value: copy.shelfLocation },
              { label: 'Condition', value: copy.conditionNotes || '—' },
              {
                label: 'Loaned to',
                value: activeLoan
                  ? `${this.memberName(activeLoan.memberId)} (${this.loanDurationLabel(activeLoan)})`
                  : '—',
              },
            ],
          };
        });
        break;
      }
      case 'members':
        this.cachedRows = this.apiMembers().map((member) => {
          const loans = this.apiLoans().filter(
            (loan) =>
              loan.memberId === member.memberId &&
              loan.returnDate == null &&
              (loan.loanStatus === 'ACTIVE' || loan.loanStatus === 'OVERDUE'),
          );
          const loanSummary =
            loans.length === 0
              ? 'None'
              : loans
                  .map(
                    (loan) => `${this.bookTitleForCopy(loan.copyId)} (${this.loanDurationLabel(loan)})`,
                  )
                  .join(', ');
          return {
            id: member.memberId ?? 0,
            key: member.membershipNumber,
            title: member.fullName,
            subtitle: member.membershipNumber,
            status: member.memberStatus,
            joinDate: member.joinDate,
            fields: [
              { label: 'Email', value: member.email },
              { label: 'Phone', value: member.phone },
              { label: 'Joined', value: this.formatDate(member.joinDate) },
              {
                label: `Loans (${loans.length})`,
                value: loanSummary,
              },
            ],
          };
        });
        break;
      case 'loans':
        this.cachedRows = this.apiLoans().map((loan) => ({
          id: loan.loanId ?? 0,
          key: loan.loanNumber,
          title: loan.loanNumber,
          subtitle: this.bookTitleForCopy(loan.copyId),
          status: loan.loanStatus,
          issueDate: loan.issueDate,
          dueDate: loan.dueDate,
          returnDate: loan.returnDate,
          fields: [
            { label: 'Member', value: this.memberName(loan.memberId) },
            { label: 'Copy', value: this.copyName(loan.copyId) },
            { label: 'Issued', value: this.formatDate(loan.issueDate) },
            { label: 'Due', value: this.formatDate(loan.dueDate) },
            { label: 'Duration', value: this.loanDurationLabel(loan) },
          ],
        }));
        break;
      case 'reservations':
        this.cachedRows = this.apiReservations().map((reservation) => ({
          id: reservation.reservationId ?? 0,
          key: String(reservation.reservationId),
          title: this.bookTitle(reservation.bookId),
          subtitle: `Reservation #${reservation.reservationId}`,
          status: reservation.reservationStatus,
          reservationDate: reservation.reservationDate,
          expiryDate: reservation.expiryDate,
          fields: [
            { label: 'Member', value: this.memberName(reservation.memberId) },
            { label: 'Reserved', value: this.formatDate(reservation.reservationDate) },
            { label: 'Expires', value: this.formatDate(reservation.expiryDate) },
          ],
        }));
        break;
    }

    this.cachedStatuses = ['All', ...new Set(this.cachedRows.map((row) => row.status))];
    this.cachedShelves = ['All', ...new Set(this.apiCopies().map((c) => c.shelfLocation))].sort(
      (a, b) => (a === 'All' ? -1 : b === 'All' ? 1 : a.localeCompare(b)),
    );
  }

  get rows(): RecordRow[] {
    this.refreshRowsIfNeeded();
    return this.cachedRows;
  }

  get statuses(): string[] {
    this.refreshRowsIfNeeded();
    return this.cachedStatuses;
  }

  get shelves(): string[] {
    this.refreshRowsIfNeeded();
    return this.cachedShelves;
  }

  get dateRangeWarning(): string | null {
    if (this.kind === 'members' && this.joinFrom && this.joinTo && this.joinFrom > this.joinTo) {
      return 'Joined from date is after joined to date.';
    }
    if (this.kind === 'loans') {
      if (this.issuedFrom && this.issuedTo && this.issuedFrom > this.issuedTo) {
        return 'Issued from date is after issued to date.';
      }
      if (this.returnedFrom && this.returnedTo && this.returnedFrom > this.returnedTo) {
        return 'Returned from date is after returned to date.';
      }
    }
    if (
      this.kind === 'reservations' &&
      this.reservedFrom &&
      this.reservedTo &&
      this.reservedFrom > this.reservedTo
    ) {
      return 'Reserved from date is after reserved to date.';
    }
    return null;
  }

  get activeFilterCount(): number {
    switch (this.kind) {
      case 'copies':
        return (
          (this.shelfFilter !== 'All' ? 1 : 0) +
          (this.conditionQuery.trim() ? 1 : 0) +
          (this.copySort !== 'default' ? 1 : 0)
        );
      case 'members':
        return (
          (this.joinExactDate ? 1 : 0) +
          (this.joinFrom ? 1 : 0) +
          (this.joinTo ? 1 : 0) +
          (this.joinMonth !== 'All' ? 1 : 0) +
          (this.joinDay !== null && String(this.joinDay) !== '' ? 1 : 0)
        );
      case 'loans':
        return (
          (this.issuedFrom ? 1 : 0) +
          (this.issuedTo ? 1 : 0) +
          (this.dueBy ? 1 : 0) +
          (this.returnedFrom ? 1 : 0) +
          (this.returnedTo ? 1 : 0) +
          (this.returnState !== 'All' ? 1 : 0) +
          (this.loanSort !== 'default' ? 1 : 0)
        );
      case 'reservations':
        return (
          (this.reservedFrom ? 1 : 0) +
          (this.reservedTo ? 1 : 0) +
          (this.expiresBy ? 1 : 0) +
          (this.reservationSort !== 'default' ? 1 : 0)
        );
    }
  }

  get filteredRows(): RecordRow[] {
    const query = this.search.trim().toLowerCase();
    const list = this.rows.filter((row) => {
      if (this.status !== 'All' && row.status !== this.status) return false;
      if (
        query &&
        ![row.title, row.subtitle, row.status, ...row.fields.map((field) => field.value)].some(
          (value) => value.toLowerCase().includes(query),
        )
      ) {
        return false;
      }

      switch (this.kind) {
        case 'copies': {
          if (this.shelfFilter !== 'All' && row.shelfLocation !== this.shelfFilter) return false;
          const cond = this.conditionQuery.trim().toLowerCase();
          if (cond && !(row.conditionNotes ?? '').toLowerCase().includes(cond)) return false;
          return true;
        }
        case 'members': {
          const jd = row.joinDate ?? '';
          if (this.joinExactDate && jd !== this.joinExactDate) return false;
          if (this.joinFrom && jd < this.joinFrom) return false;
          if (this.joinTo && jd > this.joinTo) return false;
          if (jd && this.joinMonth !== 'All' && jd.slice(5, 7) !== this.joinMonth) return false;
          if (
            jd &&
            this.joinDay !== null &&
            String(this.joinDay) !== '' &&
            Number(jd.slice(8, 10)) !== Number(this.joinDay)
          ) {
            return false;
          }
          return true;
        }
        case 'loans': {
          const issued = row.issueDate ?? '';
          const due = row.dueDate ?? '';
          const returned = row.returnDate ?? null;
          if (this.issuedFrom && issued < this.issuedFrom) return false;
          if (this.issuedTo && issued > this.issuedTo) return false;
          if (this.dueBy && due > this.dueBy) return false;
          if (this.returnState === 'RETURNED' && !returned) return false;
          if (this.returnState === 'OPEN' && returned) return false;
          if (this.returnedFrom && (!returned || returned < this.returnedFrom)) return false;
          if (this.returnedTo && (!returned || returned > this.returnedTo)) return false;
          return true;
        }
        case 'reservations': {
          const res = row.reservationDate ?? '';
          const exp = row.expiryDate ?? '';
          if (this.reservedFrom && res < this.reservedFrom) return false;
          if (this.reservedTo && res > this.reservedTo) return false;
          if (this.expiresBy && exp > this.expiresBy) return false;
          return true;
        }
      }
    });

    if (this.kind === 'copies' && this.copySort !== 'default') {
      return [...list].sort((a, b) => {
        let diff = 0;
        if (this.copySort === 'year-asc') {
          diff = (a.publicationYear ?? 0) - (b.publicationYear ?? 0);
        } else if (this.copySort === 'year-desc') {
          diff = (b.publicationYear ?? 0) - (a.publicationYear ?? 0);
        } else if (this.copySort === 'copies-asc') {
          diff = (a.bookCopyCount ?? 0) - (b.bookCopyCount ?? 0);
        } else if (this.copySort === 'copies-desc') {
          diff = (b.bookCopyCount ?? 0) - (a.bookCopyCount ?? 0);
        }
        return diff !== 0 ? diff : a.title.localeCompare(b.title);
      });
    }

    if (this.kind === 'loans' && this.loanSort !== 'default') {
      return [...list].sort((a, b) => {
        const cmpDate = (x?: string, y?: string) => (x ?? '').localeCompare(y ?? '');
        let diff = 0;
        if (this.loanSort === 'issue-asc') diff = cmpDate(a.issueDate, b.issueDate);
        else if (this.loanSort === 'issue-desc') diff = cmpDate(b.issueDate, a.issueDate);
        else if (this.loanSort === 'due-asc') diff = cmpDate(a.dueDate, b.dueDate);
        else if (this.loanSort === 'due-desc') diff = cmpDate(b.dueDate, a.dueDate);
        return diff !== 0 ? diff : a.title.localeCompare(b.title);
      });
    }

    if (this.kind === 'reservations' && this.reservationSort !== 'default') {
      return [...list].sort((a, b) => {
        const cmpDate = (x?: string, y?: string) => (x ?? '').localeCompare(y ?? '');
        let diff = 0;
        if (this.reservationSort === 'reserved-asc')
          diff = cmpDate(a.reservationDate, b.reservationDate);
        else if (this.reservationSort === 'reserved-desc')
          diff = cmpDate(b.reservationDate, a.reservationDate);
        else if (this.reservationSort === 'expiry-asc') diff = cmpDate(a.expiryDate, b.expiryDate);
        else if (this.reservationSort === 'expiry-desc')
          diff = cmpDate(b.expiryDate, a.expiryDate);
        return diff !== 0 ? diff : a.title.localeCompare(b.title);
      });
    }

    return list;
  }

  // --- Bulk multi-select delete ---

  get allVisibleSelected(): boolean {
    const visible = this.filteredRows;
    return visible.length > 0 && visible.every((r) => this.selectedIds.has(r.id));
  }

  onDeleteButtonClick(): void {
    if (!this.deleteMode) {
      this.deleteMode = true;
      return;
    }
    if (this.selectedIds.size === 0) {
      this.exitDeleteMode();
      return;
    }
    this.confirmBulkDelete = true;
  }

  toggleSelect(id: number): void {
    if (this.selectedIds.has(id)) this.selectedIds.delete(id);
    else this.selectedIds.add(id);
  }

  toggleSelectAll(): void {
    const visible = this.filteredRows;
    if (this.allVisibleSelected) {
      for (const r of visible) this.selectedIds.delete(r.id);
    } else {
      for (const r of visible) this.selectedIds.add(r.id);
    }
  }

  exitDeleteMode(): void {
    this.deleteMode = false;
    this.selectedIds.clear();
  }

  confirmDeleteSelected(): void {
    this.confirmBulkDelete = false;
    const ids = [...this.selectedIds];
    if (ids.length === 0) {
      this.exitDeleteMode();
      return;
    }

    const deleteCall = (id: number): Observable<void> => {
      switch (this.kind) {
        case 'copies':
          return this.bookCopiesService.delete(id);
        case 'members':
          return this.membersService.delete(id);
        case 'loans':
          return this.loansService.delete(id);
        case 'reservations':
          return this.reservationsService.delete(id);
      }
    };

    const requests = ids.map((id) =>
      deleteCall(id).pipe(
        map(() => ({ id, ok: true as const, message: '' })),
        catchError((err: Error) => of({ id, ok: false as const, message: err.message })),
      ),
    );

    forkJoin(requests)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (results) => {
          const errors: string[] = [];
          let anyDeleted = false;

          for (const r of results) {
            if (r.ok) {
              anyDeleted = true;
              this.selectedIds.delete(r.id);
            } else {
              errors.push(r.message || `Record #${r.id} could not be removed.`);
            }
          }

          if (this.selectedIds.size === 0) {
            this.deleteMode = false;
          }

          if (anyDeleted) {
            this.reloadCurrentKind();
          }

          if (errors.length > 0) {
            this.noticeMessage = errors.join(' ');
          }

          this.cdr.markForCheck();
        },
      });
  }

  private reloadCurrentKind(): void {
    switch (this.kind) {
      case 'copies':
        this.loadCopies();
        break;
      case 'members':
        this.loadMembers();
        break;
      case 'loans':
        this.loadLoans();
        this.loadCopies();
        break;
      case 'reservations':
        this.loadReservations();
        break;
    }
  }

  // --- Add / Edit / Return actions ---

  openAdd(): void {
    this.editingId = null;
    this.formError = null;
    switch (this.kind) {
      case 'copies':
        this.copyForm = this.emptyCopy();
        break;
      case 'members':
        this.memberForm = this.emptyMember();
        break;
      case 'loans':
        this.loanForm = this.emptyLoan();
        break;
      case 'reservations':
        this.reservationForm = this.emptyReservation();
        break;
    }
    this.showForm = true;
  }

  openEdit(id: number): void {
    this.editingId = id;
    this.formError = null;
    switch (this.kind) {
      case 'copies':
        this.bookCopiesService
          .getById(id)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (copy) => {
              this.copyForm = { ...copy };
              this.showForm = true;
              this.cdr.markForCheck();
            },
            error: (err: Error) => {
              this.noticeMessage = err.message;
              console.error(err);
              this.cdr.markForCheck();
            },
          });
        return;
      case 'members':
        this.membersService
          .getById(id)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (member) => {
              this.memberForm = { ...member };
              this.showForm = true;
              this.cdr.markForCheck();
            },
            error: (err: Error) => {
              this.noticeMessage = err.message;
              console.error(err);
              this.cdr.markForCheck();
            },
          });
        return;
      case 'loans':
        this.loansService
          .getById(id)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (loan) => {
              this.loanForm = { ...loan };
              this.showForm = true;
              this.cdr.markForCheck();
            },
            error: (err: Error) => {
              this.noticeMessage = err.message;
              console.error(err);
              this.cdr.markForCheck();
            },
          });
        return;
      case 'reservations':
        this.reservationsService
          .getById(id)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (reservation) => {
              this.reservationForm = { ...reservation };
              this.showForm = true;
              this.cdr.markForCheck();
            },
            error: (err: Error) => {
              this.noticeMessage = err.message;
              console.error(err);
              this.cdr.markForCheck();
            },
          });
        return;
    }
  }

  saveCurrentForm(): void {
    this.formError = null;

    if (this.kind === 'copies') {
      const request =
        this.editingId !== null
          ? this.bookCopiesService.update(this.editingId, this.copyForm)
          : this.bookCopiesService.create(this.copyForm);
      request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => {
          this.closeForm();
          this.loadCopies();
          this.cdr.markForCheck();
        },
        error: (err: Error) => {
          this.formError = err.message;
          console.error(err);
          this.cdr.markForCheck();
        },
      });
      return;
    }

    if (this.kind === 'members') {
      const request =
        this.editingId !== null
          ? this.membersService.update(this.editingId, this.memberForm)
          : this.membersService.create(this.memberForm);
      request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => {
          this.closeForm();
          this.loadMembers();
          this.cdr.markForCheck();
        },
        error: (err: Error) => {
          this.formError = err.message;
          console.error(err);
          this.cdr.markForCheck();
        },
      });
      return;
    }

    if (this.kind === 'loans') {
      const request =
        this.editingId !== null
          ? this.loansService.update(this.editingId, this.loanForm)
          : this.loansService.create(this.loanForm);
      request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => {
          this.closeForm();
          this.loadLoans();
          this.loadCopies();
          this.cdr.markForCheck();
        },
        error: (err: Error) => {
          this.formError = err.message;
          console.error(err);
          this.cdr.markForCheck();
        },
      });
      return;
    }

    if (this.kind === 'reservations') {
      const request =
        this.editingId !== null
          ? this.reservationsService.update(this.editingId, this.reservationForm)
          : this.reservationsService.create(this.reservationForm);
      request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => {
          this.closeForm();
          this.loadReservations();
          this.cdr.markForCheck();
        },
        error: (err: Error) => {
          this.formError = err.message;
          console.error(err);
          this.cdr.markForCheck();
        },
      });
    }
  }

  openReturn(loanId: number): void {
    const found = this.apiLoans().find((loan) => loan.loanId === loanId);
    if (!found || found.loanStatus === 'RETURNED') return;

    this.returningLoan = { ...found };
    this.returnDateInput = todayIso();
    this.returnDamaged = false;
    this.formError = null;
    this.showReturnModal = true;
  }

  confirmReturn(): void {
    if (!this.returningLoan?.loanId) return;

    const updatedLoan: Loan = {
      ...this.returningLoan,
      returnDate: this.returnDateInput,
      damaged: this.returnDamaged,
      loanStatus: 'RETURNED',
    };

    this.loansService
      .update(this.returningLoan.loanId, updatedLoan)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.closeReturnModal();
          this.loadLoans();
          this.loadCopies();
          this.cdr.markForCheck();
        },
        error: (err: Error) => {
          this.formError = err.message;
          console.error('Return loan error:', err);
          this.cdr.markForCheck();
        },
      });
  }

  closeReturnModal(): void {
    this.showReturnModal = false;
    this.returningLoan = null;
    this.formError = null;
  }

  openExtend(loanId: number): void {
    const found = this.apiLoans().find((loan) => loan.loanId === loanId);
    if (!found || found.loanStatus === 'RETURNED') return;

    this.extendingLoan = { ...found };
    this.extendDateInput = addDaysIso(found.dueDate, 7);
    this.formError = null;
    this.showExtendModal = true;
  }

  applyExtendPreset(days: number): void {
    if (!this.extendingLoan) return;
    this.extendDateInput = addDaysIso(this.extendingLoan.dueDate, days);
    this.formError = null;
  }

  confirmExtend(): void {
    if (!this.extendingLoan?.loanId) return;
    if (!this.extendDateInput) {
      this.formError = 'Please choose a new due date.';
      this.cdr.markForCheck();
      return;
    }
    if (this.extendDateInput < this.extendingLoan.issueDate) {
      this.formError = 'Due date cannot be before issue date.';
      this.cdr.markForCheck();
      return;
    }
    if (this.extendDateInput <= this.extendingLoan.dueDate) {
      this.formError = 'New due date must be after the current due date.';
      this.cdr.markForCheck();
      return;
    }

    const updatedLoan: Loan = {
      ...this.extendingLoan,
      dueDate: this.extendDateInput,
    };

    this.loansService
      .update(this.extendingLoan.loanId, updatedLoan)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.closeExtendModal();
          this.loadLoans();
          this.cdr.markForCheck();
        },
        error: (err: Error) => {
          this.formError = err.message;
          console.error('Extend loan error:', err);
          this.cdr.markForCheck();
        },
      });
  }

  closeExtendModal(): void {
    this.showExtendModal = false;
    this.extendingLoan = null;
    this.formError = null;
  }

  closeForm(): void {
    this.showForm = false;
    this.editingId = null;
    this.formError = null;
  }

  onOverlayClick(event: MouseEvent, kind: 'form' | 'return' | 'extend' | 'confirm' | 'notice'): void {
    if (event.target !== event.currentTarget) return;
    if (kind === 'form') this.closeForm();
    else if (kind === 'return') this.closeReturnModal();
    else if (kind === 'extend') this.closeExtendModal();
    else if (kind === 'confirm') this.confirmBulkDelete = false;
    else this.noticeMessage = null;
  }

  resetFilters(): void {
    this.search = '';
    this.status = 'All';
    this.shelfFilter = 'All';
    this.conditionQuery = '';
    this.copySort = 'default';
    this.joinExactDate = '';
    this.joinFrom = '';
    this.joinTo = '';
    this.joinMonth = 'All';
    this.joinDay = null;
    this.issuedFrom = '';
    this.issuedTo = '';
    this.dueBy = '';
    this.returnedFrom = '';
    this.returnedTo = '';
    this.returnState = 'All';
    this.loanSort = 'default';
    this.reservedFrom = '';
    this.reservedTo = '';
    this.expiresBy = '';
    this.reservationSort = 'default';
  }

  private nextAccessionNumber(): string {
    const existing = new Set(this.apiCopies().map((c) => c.accessionNumber));
    let maxNum = this.apiCopies().reduce((max, c) => {
      const m = /(\d+)$/.exec(c.accessionNumber);
      return m ? Math.max(max, Number(m[1])) : max;
    }, 1000);
    let candidate = `ACC-${maxNum + 1}`;
    while (existing.has(candidate)) {
      maxNum++;
      candidate = `ACC-${maxNum + 1}`;
    }
    return candidate;
  }

  private nextMembershipNumber(): string {
    const year = new Date().getFullYear();
    const existing = new Set(this.apiMembers().map((m) => m.membershipNumber));
    let next = Math.max(0, ...this.apiMembers().map((m) => m.memberId ?? 0)) + 1;
    let candidate = `MEM-${year}-${String(next).padStart(3, '0')}`;
    while (existing.has(candidate)) {
      next++;
      candidate = `MEM-${year}-${String(next).padStart(3, '0')}`;
    }
    return candidate;
  }

  private nextLoanNumber(): string {
    const year = new Date().getFullYear();
    const existing = new Set(this.apiLoans().map((loan) => loan.loanNumber));
    let next = Math.max(0, ...this.apiLoans().map((loan) => loan.loanId ?? 0)) + 1;
    let candidate = `LN-${year}-${String(next).padStart(3, '0')}`;
    while (existing.has(candidate)) {
      next++;
      candidate = `LN-${year}-${String(next).padStart(3, '0')}`;
    }
    return candidate;
  }

  private emptyCopy(): BookCopy {
    return {
      bookId: this.books[0]?.bookId ?? 0,
      accessionNumber: this.nextAccessionNumber(),
      shelfLocation: '',
      copyStatus: 'AVAILABLE',
      conditionNotes: '',
    };
  }

  private emptyMember(): Member {
    return {
      membershipNumber: this.nextMembershipNumber(),
      fullName: '',
      email: '',
      phone: '',
      joinDate: todayIso(),
      memberStatus: 'ACTIVE',
    };
  }

  private emptyLoan(): Loan {
    const today = todayIso();
    return {
      loanNumber: this.nextLoanNumber(),
      copyId: this.availableCopies[0]?.copyId ?? 0,
      memberId: this.activeMembers[0]?.memberId ?? 0,
      issueDate: today,
      dueDate: addDaysIso(today, DEFAULT_LOAN_DAYS),
      returnDate: null,
      loanStatus: 'ACTIVE',
    };
  }

  private emptyReservation(): Reservation {
    const today = todayIso();
    return {
      bookId: this.books[0]?.bookId ?? 0,
      memberId: this.activeMembers[0]?.memberId ?? 0,
      reservationDate: today,
      expiryDate: addDaysIso(today, 7),
      reservationStatus: 'ACTIVE',
    };
  }

  private formatDate(value: string): string {
    return DATE_FORMATTER.format(new Date(`${value}T00:00:00Z`));
  }

  goHome(event: MouseEvent): void {
    this.transition.navigate('/overview', event);
  }
}

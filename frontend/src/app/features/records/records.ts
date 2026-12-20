import { ChangeDetectionStrategy, ChangeDetectorRef, Component, HostListener, OnInit, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { LibraryStore, StoreResult } from '../../core/library-store';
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
import { BooksService } from '../../core/services/books.service';
import { BookCopiesService } from '../../core/services/book-copies.service';
import { MembersService } from '../../core/services/members.service';
import { LoansService } from '../../core/services/loans.service';
import { ReservationsService } from '../../core/services/reservations.service';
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
  joinDate?: string;
  issueDate?: string;
  dueDate?: string;
  returnDate?: string | null;
  reservationDate?: string;
  expiryDate?: string;
}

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
  readonly store = inject(LibraryStore);
  private readonly route = inject(ActivatedRoute);
  private readonly transition = inject(RingTransitionService);
  private readonly booksService = inject(BooksService);
  private readonly bookCopiesService = inject(BookCopiesService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly membersService = inject(MembersService);
  private readonly loansService = inject(LoansService);
  private readonly reservationsService = inject(ReservationsService);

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
        return '+ Add copy';
      case 'members':
        return '+ Add member';
      case 'loans':
        return '+ Issue loan';
      case 'reservations':
        return '+ Reserve';
    }
  }

  search = '';
  status = 'All';
  showFilters = false;

  // Granular filters
  shelfFilter = 'All';
  conditionQuery = '';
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
  reservedFrom = '';
  reservedTo = '';
  expiresBy = '';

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

  copyForm!: BookCopy;
  // Book copies fetched from backend
  private readonly apiBooks = signal<Book[]>([]);
  private readonly apiCopies = signal<BookCopy[]>([]);
  private readonly apiMembers = signal<Member[]>([]);
  private readonly apiLoans = signal<Loan[]>([]);
  private readonly apiReservations = signal<Reservation[]>([]);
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
  this.copyForm = this.emptyCopy();
  if (this.kind === 'copies') {
    this.loadCopies();
    this.loadLoans();
    this.loadMembers();
    this.loadBooks();
  }

  if (this.kind === 'members') {
    this.loadMembers();
    this.loadLoans();
    this.loadCopies();
  }

  if (this.kind === 'loans') {
    this.loadLoans();
    this.loadCopies();
    this.loadMembers();
    this.loadBooks();
  }

  if (this.kind === 'reservations') {
    this.loadReservations();
    this.loadMembers();
    this.loadBooks();
  }
}

loadBooks(): void {
  this.booksService.getAll().subscribe({
    next: (books) => {
      this.apiBooks.set(books);
      this.cdr.markForCheck();
    },
    error: (err) => {
      console.error('Error fetching books:', err);
      this.cdr.markForCheck();
    },
  });
}

loadCopies(): void {
  this.bookCopiesService.getAll().subscribe({
    next: (copies) => {
      this.apiCopies.set(copies);
      this.status = 'All';
      this.lastRowsKey = '';
      this.refreshRowsIfNeeded();
      this.cdr.markForCheck();
    },
    error: (err) => {
      console.error('Error fetching copies:', err);
      this.cdr.markForCheck();
    },
  });
}

loadMembers(): void {
  this.membersService.getAll().subscribe({
    next: (members) => {
      this.apiMembers.set(members);
      this.status = 'All';
      this.lastRowsKey = '';
      this.refreshRowsIfNeeded();
      this.cdr.markForCheck();
    },
    error: (err) => {
      console.error('Error fetching members:', err);
      this.cdr.markForCheck();
    },
  });
}

loadLoans(): void {
  this.loansService.getAll().subscribe({
    next: (loans) => {
      this.apiLoans.set(loans);
      this.status = 'All';
      this.lastRowsKey = '';
      this.refreshRowsIfNeeded();
      this.cdr.markForCheck();
    },
    error: (err) => {
      console.error('Error fetching loans:', err);
      this.cdr.markForCheck();
    },
  });
}
loadReservations(): void {
  this.reservationsService.getAll().subscribe({
    next: (reservations) => {
      this.apiReservations.set(reservations);
      this.status = 'All';
      this.lastRowsKey = '';
      this.refreshRowsIfNeeded();
      this.cdr.markForCheck();
    },
    error: (err) => {
      console.error('Error fetching reservations:', err);
      this.cdr.markForCheck();
    },
  });
}
  @HostListener('window:keydown.escape')
  onEscape(): void {
    if (this.noticeMessage) {
      this.noticeMessage = null;
    } else if (this.confirmBulkDelete) {
      this.confirmBulkDelete = false;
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
    (copy) => copy.copyStatus === 'AVAILABLE'
  );
}

get activeMembers(): Member[] {
  return this.apiMembers().filter(
    (member) => member.memberStatus === 'ACTIVE'
  );
}

  get books(): Book[] {
    return this.apiBooks();
  }

  private refreshRowsIfNeeded(): void {
    const kind = this.kind;
    //const key = `${kind}:${this.apiCopies.length}:${this.store.version()}`;
    const key = `${kind}:${this.apiCopies().length}:${this.apiMembers().length}:${this.apiLoans().length}:${this.apiReservations().length}:${this.store.version()}`;
    switch (kind) {
      case 'copies':
        this.cachedRows = this.apiCopies().map((copy) => {
          const activeLoan = this.apiLoans().find(
              (loan) =>
                loan.copyId === copy.copyId &&
                loan.returnDate == null &&
                (loan.loanStatus === 'ACTIVE' || loan.loanStatus === 'OVERDUE')
            );

        // Find the member associated with that loan
        const member = activeLoan
          ? this.apiMembers().find(
              (m) => m.memberId === activeLoan.memberId
            )
          : undefined;
          return {
            id: copy.copyId ?? 0,
            key: copy.accessionNumber,
            title: this.apiBooks().find(
              (book) => book.bookId === copy.bookId
            )?.title ?? `Book #${copy.bookId}`,
            subtitle: copy.accessionNumber,
            status: copy.copyStatus,
            shelfLocation: copy.shelfLocation,
            conditionNotes: copy.conditionNotes,
            fields: [
              { label: 'Shelf', value: copy.shelfLocation },
              { label: 'Condition', value: copy.conditionNotes || '—' },
              {
                label: 'Loaned to',
                value: activeLoan
                  ? `${member?.fullName ?? `Member #${activeLoan.memberId}`} (${this.store.loanDurationLabel(activeLoan)})`
                  : '—',
              },
            ],
          };
        });
        break;
      case 'members':
        this.cachedRows = this.apiMembers().map((member) => {
          const loans = this.apiLoans().filter(
            (loan) =>
              loan.memberId === member.memberId &&
              loan.returnDate == null &&
              (loan.loanStatus === 'ACTIVE' || loan.loanStatus === 'OVERDUE')
          );

    // Get the book titles using the loan's copyId
    const loanSummary =
      loans.length === 0
        ? 'None'
        : loans.map((loan) => {
            const copy = this.apiCopies().find(
              (c) => c.copyId === loan.copyId
            );

            const bookTitle = copy
              ? this.store.bookTitle(copy.bookId)
              : `Copy #${loan.copyId}`;

            return `${bookTitle} (${this.store.loanDurationLabel(loan)})`;
          }).join(', ');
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
    subtitle: this.store.bookTitleForCopy(loan.copyId),
    status: loan.loanStatus,
    issueDate: loan.issueDate,
    dueDate: loan.dueDate,
    returnDate: loan.returnDate,
    fields: [
      {
  label: 'Member',
  value: this.apiMembers().find(
    (member) => member.memberId === loan.memberId
  )?.fullName ?? `Member #${loan.memberId}`
},
{
  label: 'Copy',
  value: this.apiCopies().find(
    (copy) => copy.copyId === loan.copyId
  )?.accessionNumber ?? `Copy #${loan.copyId}`
},
      { label: 'Issued', value: this.formatDate(loan.issueDate) },
      { label: 'Due', value: this.formatDate(loan.dueDate) },
      { label: 'Duration', value: this.store.loanDurationLabel(loan) },
    ],
  }));
  break;
     case 'reservations':
  this.cachedRows = this.apiReservations().map((reservation) => ({
    id: reservation.reservationId ?? 0,
    key: String(reservation.reservationId),
    title: this.store.bookTitle(reservation.bookId),
    subtitle: `Reservation #${reservation.reservationId}`,
    status: reservation.reservationStatus,
    reservationDate: reservation.reservationDate,
    expiryDate: reservation.expiryDate,
    fields: [
      {
        label: 'Member',
        value: this.apiMembers().find(
          (member) => member.memberId === reservation.memberId
        )?.fullName ?? `Member #${reservation.memberId}`
      },
      { label: 'Reserved', value: this.formatDate(reservation.reservationDate) },
      { label: 'Expires', value: this.formatDate(reservation.expiryDate) },
    ],
  }));
  break;
    }

    this.cachedStatuses = ['All', ...new Set(this.cachedRows.map((row) => row.status))];
    this.cachedShelves = ['All', ...new Set(
  (kind === 'copies' ? this.apiCopies() : this.store.copies).map((c) => c.shelfLocation)
)].sort(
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
        return (this.shelfFilter !== 'All' ? 1 : 0) + (this.conditionQuery.trim() ? 1 : 0);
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
          (this.returnState !== 'All' ? 1 : 0)
        );
      case 'reservations':
        return (
          (this.reservedFrom ? 1 : 0) + (this.reservedTo ? 1 : 0) + (this.expiresBy ? 1 : 0)
        );
    }
  }

  get filteredRows(): RecordRow[] {
    const query = this.search.trim().toLowerCase();
    return this.rows.filter((row) => {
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
    const errors: string[] = [];
    for (const id of [...this.selectedIds]) {
      let res: StoreResult;
      switch (this.kind) {
        case 'copies':
          this.bookCopiesService.delete(id).subscribe({
            next: () => {
              this.selectedIds.delete(id);
              this.bookCopiesService.getAll().subscribe({
                next: (copies) => console.log('Remaining copies:', copies),
                error: (err) => console.error(err)
              });
            },
            error: (err) => {
              errors.push(`Copy #${id} could not be removed.`);
              console.error(err);
            }
          });
          continue;
        case 'members':
  this.membersService.delete(id).subscribe({
    next: () => {
      this.selectedIds.delete(id);
      this.loadMembers();

      if (this.selectedIds.size === 0) {
        this.deleteMode = false;
      }

      this.cdr.markForCheck();
    },
    error: (err) => {
      this.noticeMessage = `Member #${id} could not be removed.`;
      console.error(err);
      this.cdr.markForCheck();
    },
  });
  continue;
        case 'loans':
  this.loansService.delete(id).subscribe({
    next: () => {
      this.selectedIds.delete(id);
      this.loadLoans();

      if (this.selectedIds.size === 0) {
        this.deleteMode = false;
      }

      this.cdr.markForCheck();
    },
    error: (err) => {
      this.noticeMessage =
        err.error?.message || `Loan #${id} could not be removed.`;
      console.error(err);
      this.cdr.markForCheck();
    },
  });
  continue;
       case 'reservations':
  this.reservationsService.delete(id).subscribe({
    next: () => {
      this.selectedIds.delete(id);
      this.loadReservations();

      if (this.selectedIds.size === 0) {
        this.deleteMode = false;
      }

      this.cdr.markForCheck();
    },
    error: (err) => {
      this.noticeMessage =
        err.error?.message || `Reservation #${id} could not be removed.`;
      console.error(err);
      this.cdr.markForCheck();
    },
  });
  continue;
      }
      // if (res.ok) this.selectedIds.delete(id);
      // else errors.push(res.error ?? `Record #${id} could not be removed.`);
    }
    if (this.selectedIds.size === 0) this.deleteMode = false;
    if (errors.length > 0) this.noticeMessage = errors.join(' ');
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
      case 'copies': {
  this.bookCopiesService.getById(id).subscribe({
    next: (copy) => {
      this.copyForm = { ...copy };
      this.showForm = true;
    },
    error: (err) => {
      this.formError = 'Error fetching book copy.';
      console.error(err);
    }
  });
  return;
}
      case 'members': {
  this.membersService.getById(id).subscribe({
    next: (member) => {
      this.memberForm = { ...member };
      this.showForm = true;
      this.cdr.markForCheck();
    },
    error: (err) => {
      this.formError = 'Error fetching member.';
      console.error(err);
      this.cdr.markForCheck();
    },
  });
  return;
}
     case 'loans': {
  this.loansService.getById(id).subscribe({
    next: (loan) => {
      this.loanForm = { ...loan };
      this.showForm = true;
      this.cdr.markForCheck();
    },
    error: (err) => {
      this.formError = 'Error fetching loan.';
      console.error(err);
      this.cdr.markForCheck();
    },
  });
  return;
}
      case 'reservations': {
  this.reservationsService.getById(id).subscribe({
    next: (reservation) => {
      this.reservationForm = { ...reservation };
      this.showForm = true;
      this.cdr.markForCheck();
    },
    error: (err) => {
      this.formError = 'Error fetching reservation.';
      console.error(err);
      this.cdr.markForCheck();
    },
  });
  return;
}
    }
    this.showForm = true;
  }

  saveCurrentForm(): void {

  if (this.kind === 'copies') {

    // UPDATE existing copy
    if (this.editingId !== null) {
      this.bookCopiesService.update(this.editingId, this.copyForm).subscribe({
        next: () => {
          this.closeForm();
          this.bookCopiesService.getAll().subscribe({
            next: (copies) => console.log('Updated copies:', copies),
            error: (err) => console.error(err)
          });
        },
        error: (err) => {
          this.formError = 'Could not update book copy.';
          console.error(err);
        }
      });

    } else {

      // CREATE new copy
      this.bookCopiesService.create(this.copyForm).subscribe({
        next: (copy) => {
          console.log('Created copy:', copy);
          this.closeForm();
        },
        error: (err) => {
          this.formError = 'Could not create book copy.';
          console.error(err);
        }
      });
    }

    return;
  }
  if (this.kind === 'members') {
  if (this.editingId !== null) {
    this.membersService.update(this.editingId, this.memberForm).subscribe({
      next: () => {
        this.closeForm();
        this.loadMembers();
      },
      error: (err) => {
        console.error('Update member error:', err);
        this.formError = err.error?.message || 'Could not update member.';
        this.cdr.markForCheck();
      },
    });
  } else {
    console.log('Sending member:', this.memberForm);

    this.membersService.create(this.memberForm).subscribe({
      next: (member) => {
        console.log('Created member:', member);
        this.closeForm();
        this.loadMembers();
      },
      error: (err) => {
        console.error('Create member error:', err);
        console.error('Backend response:', err.error);
        this.formError = err.error?.message || 'Could not create member.';
        this.cdr.markForCheck();
      },
    });
  }

  return;
}

if (this.kind === 'loans') {

  if (this.editingId !== null) {

    // Update existing loan
    this.loansService.update(this.editingId, this.loanForm).subscribe({
      next: () => {
        this.closeForm();
        this.loadLoans();
      },
      error: (err) => {
        console.error('Update loan error:', err);
        this.formError = err.error?.message || 'Could not update loan.';
        this.cdr.markForCheck();
      },
    });

  } else {

    // Create new loan
    this.loansService.create(this.loanForm).subscribe({
      next: (loan) => {
        console.log('Created loan:', loan);
        this.closeForm();
        this.loadLoans();
        this.loadCopies();
      },
      error: (err) => {
        console.error('Create loan error:', err);
        this.formError = err.error?.message || 'Could not create loan.';
        this.cdr.markForCheck();
      },
    });

  }

  return;
}

  // Keep existing functionality for other sections
  if (this.kind === 'reservations') {

  if (this.editingId !== null) {

    // Update existing reservation
    this.reservationsService.update(
      this.editingId,
      this.reservationForm
    ).subscribe({
      next: () => {
        this.closeForm();
        this.loadReservations();
      },
      error: (err) => {
        console.error('Update reservation error:', err);
        this.formError =
          err.error?.message || 'Could not update reservation.';
        this.cdr.markForCheck();
      },
    });

  } else {

    // Create new reservation
    this.reservationsService.create(this.reservationForm).subscribe({
      next: (reservation) => {
        console.log('Created reservation:', reservation);
        this.closeForm();
        this.loadReservations();
      },
      error: (err) => {
        console.error('Create reservation error:', err);
        this.formError =
          err.error?.message || 'Could not create reservation.';
        this.cdr.markForCheck();
      },
    });

  }

  return;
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

  this.loansService.update(
    this.returningLoan.loanId,
    updatedLoan
  ).subscribe({
    next: () => {
      this.closeReturnModal();
      this.loadLoans();
      this.loadCopies();
    },
    error: (err) => {
      console.error('Return loan error:', err);
      this.formError =
        err.error?.message || 'Could not return loan.';
      this.cdr.markForCheck();
    },
  });
}

  closeReturnModal(): void {
    this.showReturnModal = false;
    this.returningLoan = null;
    this.formError = null;
  }

  closeForm(): void {
    this.showForm = false;
    this.editingId = null;
    this.formError = null;
  }

  onOverlayClick(event: MouseEvent, kind: 'form' | 'return' | 'confirm' | 'notice'): void {
    if (event.target !== event.currentTarget) return;
    if (kind === 'form') this.closeForm();
    else if (kind === 'return') this.closeReturnModal();
    else if (kind === 'confirm') this.confirmBulkDelete = false;
    else this.noticeMessage = null;
  }

  resetFilters(): void {
    this.search = '';
    this.status = 'All';
    this.shelfFilter = 'All';
    this.conditionQuery = '';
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
    this.reservedFrom = '';
    this.reservedTo = '';
    this.expiresBy = '';
  }

  private emptyCopy(): BookCopy {
    return {
      bookId: this.books[0]?.bookId ?? 0,
      accessionNumber: this.store.nextAccessionNumber(),
      shelfLocation: '',
      copyStatus: 'AVAILABLE',
      conditionNotes: '',
    };
  }

  private emptyMember(): Member {
    return {
      membershipNumber: this.store.nextMembershipNumber(),
      fullName: '',
      email: '',
      phone: '',
      joinDate: todayIso(),
      memberStatus: 'ACTIVE',
    };
  }

  private emptyLoan(): Loan {
  const today = todayIso();
  const year = new Date().getFullYear();

  const next = Math.max(
    0,
    ...this.apiLoans().map((loan) => loan.loanId ?? 0)
  ) + 1;

  let loanNumber = `LN-${year}-${String(next).padStart(3, '0')}`;

  // Ensure the generated number is not already in use
  const existingNumbers = new Set(
    this.apiLoans().map((loan) => loan.loanNumber)
  );

  let number = next;

  while (existingNumbers.has(loanNumber)) {
    number++;
    loanNumber = `LN-${year}-${String(number).padStart(3, '0')}`;
  }

  return {
    loanNumber,
    copyId: this.availableCopies[0]?.copyId ?? 0,
    memberId: this.activeMembers[0]?.memberId ?? 0,
    issueDate: today,
    dueDate: addDaysIso(today, 14),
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

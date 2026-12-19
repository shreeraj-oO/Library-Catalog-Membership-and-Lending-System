import { ChangeDetectionStrategy, Component, HostListener, OnInit, inject } from '@angular/core';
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
    const initialStatus = this.route.snapshot.queryParamMap.get('status');
    if (initialStatus) {
      this.status = initialStatus.toUpperCase();
    }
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
    return this.store.copies.filter(
      (c) => c.copyStatus === 'AVAILABLE' && !this.store.activeLoanForCopy(c.copyId ?? -1),
    );
  }

  get activeMembers(): Member[] {
    return this.store.members.filter((m) => m.memberStatus === 'ACTIVE');
  }

  get books(): Book[] {
    return this.store.books;
  }

  private refreshRowsIfNeeded(): void {
    const kind = this.kind;
    const key = `${kind}:${this.store.version()}:${this.store.books.length}:${this.store.copies.length}:${this.store.members.length}:${this.store.loans.length}:${this.store.reservations.length}`;
    if (key === this.lastRowsKey) return;
    this.lastRowsKey = key;

    switch (kind) {
      case 'copies':
        this.cachedRows = this.store.copies.map((copy) => {
          const activeLoan =
            copy.copyId !== undefined ? this.store.activeLoanForCopy(copy.copyId) : undefined;
          return {
            id: copy.copyId ?? 0,
            key: copy.accessionNumber,
            title: this.store.bookTitle(copy.bookId),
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
                  ? `${this.store.memberName(activeLoan.memberId)} (${this.store.loanDurationLabel(activeLoan)})`
                  : '—',
              },
            ],
          };
        });
        break;
      case 'members':
        this.cachedRows = this.store.members.map((member) => {
          const loans =
            member.memberId !== undefined ? this.store.activeLoansForMember(member.memberId) : [];
          const loanSummary =
            loans.length === 0
              ? 'None'
              : loans
                  .map(
                    (l) =>
                      `${this.store.bookTitleForCopy(l.copyId)} (${this.store.loanDurationLabel(l)})`,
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
        this.cachedRows = this.store.loans.map((loan) => ({
          id: loan.loanId ?? 0,
          key: loan.loanNumber,
          title: loan.loanNumber,
          subtitle: this.store.bookTitleForCopy(loan.copyId),
          status: loan.loanStatus,
          issueDate: loan.issueDate,
          dueDate: loan.dueDate,
          returnDate: loan.returnDate,
          fields: [
            { label: 'Member', value: this.store.memberName(loan.memberId) },
            { label: 'Copy', value: this.store.copyName(loan.copyId) },
            { label: 'Issued', value: this.formatDate(loan.issueDate) },
            { label: 'Due', value: this.formatDate(loan.dueDate) },
            { label: 'Duration', value: this.store.loanDurationLabel(loan) },
          ],
        }));
        break;
      case 'reservations':
        this.cachedRows = this.store.reservations.map((reservation) => ({
          id: reservation.reservationId ?? 0,
          key: String(reservation.reservationId),
          title: this.store.bookTitle(reservation.bookId),
          subtitle: `Reservation #${reservation.reservationId}`,
          status: reservation.reservationStatus,
          reservationDate: reservation.reservationDate,
          expiryDate: reservation.expiryDate,
          fields: [
            { label: 'Member', value: this.store.memberName(reservation.memberId) },
            { label: 'Reserved', value: this.formatDate(reservation.reservationDate) },
            { label: 'Expires', value: this.formatDate(reservation.expiryDate) },
          ],
        }));
        break;
    }

    this.cachedStatuses = ['All', ...new Set(this.cachedRows.map((row) => row.status))];
    this.cachedShelves = ['All', ...new Set(this.store.copies.map((c) => c.shelfLocation))].sort(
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
          res = this.store.removeCopy(id);
          break;
        case 'members':
          res = this.store.removeMember(id);
          break;
        case 'loans':
          res = this.store.removeLoan(id);
          break;
        case 'reservations':
          res = this.store.removeReservation(id);
          break;
      }
      if (res.ok) this.selectedIds.delete(id);
      else errors.push(res.error ?? `Record #${id} could not be removed.`);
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
        const found = this.store.copies.find((c) => c.copyId === id);
        if (!found) return;
        this.copyForm = { ...found };
        break;
      }
      case 'members': {
        const found = this.store.members.find((m) => m.memberId === id);
        if (!found) return;
        this.memberForm = { ...found };
        break;
      }
      case 'loans': {
        const found = this.store.loans.find((l) => l.loanId === id);
        if (!found) return;
        this.loanForm = { ...found };
        break;
      }
      case 'reservations': {
        const found = this.store.reservations.find((r) => r.reservationId === id);
        if (!found) return;
        this.reservationForm = { ...found };
        break;
      }
    }
    this.showForm = true;
  }

  saveCurrentForm(): void {
    let res: StoreResult;
    switch (this.kind) {
      case 'copies':
        res = this.store.saveCopy(this.copyForm);
        break;
      case 'members':
        res = this.store.saveMember(this.memberForm);
        break;
      case 'loans':
        res = this.store.saveLoan(this.loanForm);
        break;
      case 'reservations':
        res = this.store.saveReservation(this.reservationForm);
        break;
    }
    if (!res.ok) {
      this.formError = res.error ?? 'Could not save record.';
      return;
    }
    this.closeForm();
  }

  openReturn(loanId: number): void {
    const found = this.store.loans.find((l) => l.loanId === loanId);
    if (!found || found.loanStatus === 'RETURNED') return;
    this.returningLoan = found;
    this.returnDateInput = todayIso();
    this.returnDamaged = false;
    this.formError = null;
    this.showReturnModal = true;
  }

  confirmReturn(): void {
    if (!this.returningLoan?.loanId) return;
    const res = this.store.returnLoan(
      this.returningLoan.loanId,
      this.returnDateInput,
      this.returnDamaged,
    );
    if (!res.ok) {
      this.formError = res.error ?? 'Could not return loan.';
      return;
    }
    this.closeReturnModal();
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
      bookId: this.store.books[0]?.bookId ?? 1,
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
    return {
      loanNumber: this.store.nextLoanNumber(),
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
      bookId: this.store.books[0]?.bookId ?? 1,
      memberId: this.activeMembers[0]?.memberId ?? this.store.members[0]?.memberId ?? 1,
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

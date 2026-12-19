import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { LibraryStore } from '../../core/library-store';
import { RingTransitionService } from '../../core/ring-transition.service';

type RecordKind = 'copies' | 'members' | 'loans' | 'reservations';

interface RecordRow {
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

/** Shared formatter instance avoids costly Intl.DateTimeFormat construction per row */
const DATE_FORMATTER = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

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
export class Records {
  private readonly store = inject(LibraryStore);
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

  search = '';
  status = 'All';
  showFilters = false;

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

  private refreshRowsIfNeeded(): void {
    const kind = this.kind;
    const key = `${kind}:${this.store.books.length}:${this.store.copies.length}:${this.store.members.length}:${this.store.loans.length}:${this.store.reservations.length}`;
    if (key === this.lastRowsKey) return;
    this.lastRowsKey = key;

    switch (kind) {
      case 'copies':
        this.cachedRows = this.store.copies.map((copy) => ({
          key: copy.accessionNumber,
          title: this.store.bookTitle(copy.bookId),
          subtitle: copy.accessionNumber,
          status: copy.copyStatus,
          shelfLocation: copy.shelfLocation,
          conditionNotes: copy.conditionNotes,
          fields: [
            { label: 'Shelf', value: copy.shelfLocation },
            { label: 'Condition', value: copy.conditionNotes || '—' },
          ],
        }));
        break;
      case 'members':
        this.cachedRows = this.store.members.map((member) => ({
          key: member.membershipNumber,
          title: member.fullName,
          subtitle: member.membershipNumber,
          status: member.memberStatus,
          joinDate: member.joinDate,
          fields: [
            { label: 'Email', value: member.email },
            { label: 'Phone', value: member.phone },
            { label: 'Joined', value: this.formatDate(member.joinDate) },
          ],
        }));
        break;
      case 'loans':
        this.cachedRows = this.store.loans.map((loan) => ({
          key: loan.loanNumber,
          title: loan.loanNumber,
          subtitle: this.copyTitle(loan.copyId),
          status: loan.loanStatus,
          issueDate: loan.issueDate,
          dueDate: loan.dueDate,
          returnDate: loan.returnDate,
          fields: [
            { label: 'Member', value: this.store.memberName(loan.memberId) },
            { label: 'Copy', value: this.store.copyName(loan.copyId) },
            { label: 'Issued', value: this.formatDate(loan.issueDate) },
            { label: 'Due', value: this.formatDate(loan.dueDate) },
            ...(loan.returnDate
              ? [{ label: 'Returned', value: this.formatDate(loan.returnDate) }]
              : []),
          ],
        }));
        break;
      case 'reservations':
        this.cachedRows = this.store.reservations.map((reservation) => ({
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

  private copyTitle(id: number): string {
    const copy = this.store.copies.find((item) => item.copyId === id);
    return copy ? this.store.bookTitle(copy.bookId) : this.store.copyName(id);
  }

  private formatDate(value: string): string {
    return DATE_FORMATTER.format(new Date(`${value}T00:00:00Z`));
  }

  goHome(event: MouseEvent): void {
    this.transition.navigate('/overview', event);
  }
}

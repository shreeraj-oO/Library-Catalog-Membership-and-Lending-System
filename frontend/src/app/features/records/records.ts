import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { LibraryStore } from '../../core/library-store';

type RecordKind = 'copies' | 'members' | 'loans' | 'reservations';

interface RecordRow {
  key: string;
  title: string;
  subtitle: string;
  status: string;
  fields: { label: string; value: string }[];
}

@Component({
  selector: 'app-records',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './records.html',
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

  readonly kind = this.route.snapshot.data['kind'] as RecordKind;
  readonly title = this.route.snapshot.data['title'] as string;
  readonly section = this.route.snapshot.data['section'] as string;
  search = '';
  status = 'All';

  get rows(): RecordRow[] {
    switch (this.kind) {
      case 'copies':
        return this.store.copies.map((copy) => ({
          key: copy.accessionNumber,
          title: this.store.bookTitle(copy.bookId),
          subtitle: copy.accessionNumber,
          status: copy.copyStatus,
          fields: [
            { label: 'Shelf', value: copy.shelfLocation },
            { label: 'Condition', value: copy.conditionNotes || '—' },
          ],
        }));
      case 'members':
        return this.store.members.map((member) => ({
          key: member.membershipNumber,
          title: member.fullName,
          subtitle: member.membershipNumber,
          status: member.memberStatus,
          fields: [
            { label: 'Email', value: member.email },
            { label: 'Phone', value: member.phone },
            { label: 'Joined', value: this.date(member.joinDate) },
          ],
        }));
      case 'loans':
        return this.store.loans.map((loan) => ({
          key: loan.loanNumber,
          title: loan.loanNumber,
          subtitle: this.copyTitle(loan.copyId),
          status: loan.loanStatus,
          fields: [
            { label: 'Member', value: this.store.memberName(loan.memberId) },
            { label: 'Copy', value: this.store.copyName(loan.copyId) },
            { label: 'Issued', value: this.date(loan.issueDate) },
            { label: 'Due', value: this.date(loan.dueDate) },
            ...(loan.returnDate ? [{ label: 'Returned', value: this.date(loan.returnDate) }] : []),
          ],
        }));
      case 'reservations':
        return this.store.reservations.map((reservation) => ({
          key: String(reservation.reservationId),
          title: this.store.bookTitle(reservation.bookId),
          subtitle: `Reservation #${reservation.reservationId}`,
          status: reservation.reservationStatus,
          fields: [
            { label: 'Member', value: this.store.memberName(reservation.memberId) },
            { label: 'Reserved', value: this.date(reservation.reservationDate) },
            { label: 'Expires', value: this.date(reservation.expiryDate) },
          ],
        }));
    }
  }

  get statuses(): string[] {
    return ['All', ...new Set(this.rows.map((row) => row.status))];
  }

  get filteredRows(): RecordRow[] {
    const query = this.search.trim().toLowerCase();
    return this.rows.filter(
      (row) =>
        (this.status === 'All' || row.status === this.status) &&
        [row.title, row.subtitle, row.status, ...row.fields.map((field) => field.value)].some(
          (value) => value.toLowerCase().includes(query),
        ),
    );
  }

  private copyTitle(id: number): string {
    const copy = this.store.copies.find((item) => item.copyId === id);
    return copy ? this.store.bookTitle(copy.bookId) : this.store.copyName(id);
  }

  private date(value: string): string {
    return new Intl.DateTimeFormat(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${value}T00:00:00Z`));
  }
}

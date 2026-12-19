import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LibraryStore } from '../../core/library-store';

@Component({
  selector: 'app-library-home',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class LibraryHome {
  readonly store = inject(LibraryStore);
  readonly rings = Array.from({ length: 13 }, (_, index) => 19 + index * 6.5);
  readonly featuredBooks = () => this.store.books.slice(0, 3);
  readonly sections = [
    { label: 'Copies', path: '/copies', count: () => this.store.copies.length },
    { label: 'Members', path: '/members', count: () => this.store.members.length },
    { label: 'Loans', path: '/loans', count: () => this.store.loans.length },
    { label: 'Reservations', path: '/reservations', count: () => this.store.reservations.length },
  ];
}

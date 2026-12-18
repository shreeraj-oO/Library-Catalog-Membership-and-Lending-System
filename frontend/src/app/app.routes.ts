import { Component } from '@angular/core';
import { RouterLink, Routes } from '@angular/router';
import { Books } from './features/books/books';
import { Records } from './features/records/records';

@Component({
  standalone: true,
  imports: [RouterLink],
  styleUrl: './library-page.css',
  template: `
    <section class="chapter-stage">
      <span class="stage-year stage-year-start">1958</span>
      <span class="stage-year stage-year-end">2026</span>
      <h1 class="stage-site-title">Library</h1>
      <div class="stage-index">01 / 06 <i></i> COLLECTION</div>
      <a class="stage-feature-title" routerLink="/books">The Collection</a>
    </section>
  `,
})
class LibraryHome {}

export const routes: Routes = [
  { path: '', redirectTo: 'overview', pathMatch: 'full' },
  { path: 'overview', component: LibraryHome },
  { path: 'books', component: Books },
  {
    path: 'copies',
    component: Records,
    data: { kind: 'copies', title: 'Book copies', section: 'Copies' },
  },
  {
    path: 'members',
    component: Records,
    data: { kind: 'members', title: 'Members', section: 'Membership' },
  },
  {
    path: 'loans',
    component: Records,
    data: { kind: 'loans', title: 'Loans', section: 'Circulation' },
  },
  {
    path: 'reservations',
    component: Records,
    data: { kind: 'reservations', title: 'Reservations', section: 'Reservations' },
  },
  { path: '**', redirectTo: 'overview' },
];

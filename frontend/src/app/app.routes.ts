import { Routes } from '@angular/router';
import { Books } from './features/books/books';
import { Records } from './features/records/records';
import { LibraryHome } from './features/home/home';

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

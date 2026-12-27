import { Routes } from '@angular/router';
import { Books } from './features/books/books';
import { LibraryHome } from './features/home/home';
import { Records } from './features/records/records';

export const routes: Routes = [
  { path: '', redirectTo: 'overview', pathMatch: 'full' },
  { path: 'overview', component: LibraryHome },
  { path: 'books', component: Books },
  {
    path: 'batch-add',
    loadComponent: () => import('./features/batch-add/batch-add').then((m) => m.BatchAdd),
  },
  { path: 'books/batch-add', redirectTo: 'batch-add', pathMatch: 'full' },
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

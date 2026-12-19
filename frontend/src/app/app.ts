import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  readonly sections = [
    { path: '/overview', label: 'Overview' },
    { path: '/books', label: 'Catalogue' },
    { path: '/copies', label: 'Copies' },
    { path: '/members', label: 'Members' },
    { path: '/loans', label: 'Loans' },
    { path: '/reservations', label: 'Reservations' },
  ];
}

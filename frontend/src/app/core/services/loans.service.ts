
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

export type LoanStatus = 'ACTIVE' | 'RETURNED' | 'OVERDUE';

export interface Loan {
  loanId?: number;
  loanNumber: string;
  copyId: number;
  memberId: number;
  issueDate: string;
  dueDate: string;
  returnDate?: string | null;
  loanStatus: LoanStatus;
  damaged?: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class LoansService {

  private readonly http = inject(HttpClient);
  private readonly apiUrl = 'http://localhost:8080/api/loans';

  // Get all loans
  getAll(status?: LoanStatus, memberId?: number): Observable<Loan[]> {
    let params = new HttpParams();

    if (status) {
      params = params.set('status', status);
    }

    if (memberId !== undefined) {
      params = params.set('memberId', memberId);
    }

    return this.http.get<Loan[]>(this.apiUrl, { params });
  }

  // Get loan by ID
  getById(id: number): Observable<Loan> {
    return this.http.get<Loan>(`${this.apiUrl}/${id}`);
  }

  // Create loan
  create(loan: Loan): Observable<Loan> {
    return this.http.post<Loan>(this.apiUrl, loan);
  }

  // Update loan
  update(id: number, loan: Loan): Observable<Loan> {
    return this.http.put<Loan>(`${this.apiUrl}/${id}`, loan);
  }

  // Delete loan
  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }
}

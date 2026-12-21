import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Loan, LoanStatus } from '../models/library.models';
import { handleHttpError } from './http-error.util';

@Injectable({
  providedIn: 'root',
})
export class LoansService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/loans`;

  getAll(status?: LoanStatus, memberId?: number): Observable<Loan[]> {
    let params = new HttpParams();

    if (status) {
      params = params.set('status', status);
    }

    if (memberId !== undefined) {
      params = params.set('memberId', memberId);
    }

    return this.http
      .get<Loan[]>(this.baseUrl, { params })
      .pipe(catchError((err) => handleHttpError(err, 'Failed to load loans.')));
  }

  getById(id: number): Observable<Loan> {
    return this.http
      .get<Loan>(`${this.baseUrl}/${id}`)
      .pipe(catchError((err) => handleHttpError(err, `Failed to load loan #${id}.`)));
  }

  create(loan: Loan): Observable<Loan> {
    return this.http
      .post<Loan>(this.baseUrl, this.toPayload(loan))
      .pipe(catchError((err) => handleHttpError(err, 'Failed to create loan.')));
  }

  update(id: number, loan: Loan): Observable<Loan> {
    return this.http
      .put<Loan>(`${this.baseUrl}/${id}`, this.toPayload(loan))
      .pipe(catchError((err) => handleHttpError(err, `Failed to update loan #${id}.`)));
  }

  delete(id: number): Observable<void> {
    return this.http
      .delete<void>(`${this.baseUrl}/${id}`)
      .pipe(catchError((err) => handleHttpError(err, `Failed to delete loan #${id}.`)));
  }

  private toPayload(loan: Loan): Omit<Loan, 'loanId'> {
    return {
      loanNumber: loan.loanNumber.trim(),
      copyId: Number(loan.copyId),
      memberId: Number(loan.memberId),
      issueDate: loan.issueDate,
      dueDate: loan.dueDate,
      returnDate: loan.returnDate || null,
      loanStatus: loan.loanStatus,
      ...(loan.damaged !== undefined ? { damaged: loan.damaged } : {}),
    };
  }
}

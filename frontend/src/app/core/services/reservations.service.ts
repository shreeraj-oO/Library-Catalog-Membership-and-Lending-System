import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Reservation, ReservationStatus } from '../models/library.models';
import { handleHttpError } from './http-error.util';

@Injectable({
  providedIn: 'root',
})
export class ReservationsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/reservations`;

  getAll(
    status?: ReservationStatus,
    bookId?: number,
    memberId?: number,
  ): Observable<Reservation[]> {
    let params = new HttpParams();

    if (status) {
      params = params.set('status', status);
    }

    if (bookId !== undefined) {
      params = params.set('bookId', bookId);
    }

    if (memberId !== undefined) {
      params = params.set('memberId', memberId);
    }

    return this.http
      .get<Reservation[]>(this.baseUrl, { params })
      .pipe(catchError((err) => handleHttpError(err, 'Failed to load reservations.')));
  }

  getById(id: number): Observable<Reservation> {
    return this.http
      .get<Reservation>(`${this.baseUrl}/${id}`)
      .pipe(catchError((err) => handleHttpError(err, `Failed to load reservation #${id}.`)));
  }

  create(reservation: Reservation): Observable<Reservation> {
    return this.http
      .post<Reservation>(this.baseUrl, this.toPayload(reservation))
      .pipe(catchError((err) => handleHttpError(err, 'Failed to create reservation.')));
  }

  update(id: number, reservation: Reservation): Observable<Reservation> {
    return this.http
      .put<Reservation>(`${this.baseUrl}/${id}`, this.toPayload(reservation))
      .pipe(catchError((err) => handleHttpError(err, `Failed to update reservation #${id}.`)));
  }

  delete(id: number): Observable<void> {
    return this.http
      .delete<void>(`${this.baseUrl}/${id}`)
      .pipe(catchError((err) => handleHttpError(err, `Failed to delete reservation #${id}.`)));
  }

  private toPayload(reservation: Reservation): Omit<Reservation, 'reservationId'> {
    return {
      bookId: Number(reservation.bookId),
      memberId: Number(reservation.memberId),
      reservationDate: reservation.reservationDate,
      expiryDate: reservation.expiryDate,
      reservationStatus: reservation.reservationStatus,
    };
  }
}

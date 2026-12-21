import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Member, MemberStatus } from '../models/library.models';
import { handleHttpError } from './http-error.util';

@Injectable({
  providedIn: 'root',
})
export class MembersService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/members`;

  getAll(status?: MemberStatus, q?: string): Observable<Member[]> {
    let params = new HttpParams();

    if (status) {
      params = params.set('status', status);
    }

    const query = q?.trim();
    if (query) {
      params = params.set('q', query);
    }

    return this.http
      .get<Member[]>(this.baseUrl, { params })
      .pipe(catchError((err) => handleHttpError(err, 'Failed to load members.')));
  }

  getById(id: number): Observable<Member> {
    return this.http
      .get<Member>(`${this.baseUrl}/${id}`)
      .pipe(catchError((err) => handleHttpError(err, `Failed to load member #${id}.`)));
  }

  create(member: Member): Observable<Member> {
    return this.http
      .post<Member>(this.baseUrl, this.toPayload(member))
      .pipe(catchError((err) => handleHttpError(err, 'Failed to add member.')));
  }

  update(id: number, member: Member): Observable<Member> {
    return this.http
      .put<Member>(`${this.baseUrl}/${id}`, this.toPayload(member))
      .pipe(catchError((err) => handleHttpError(err, `Failed to update member #${id}.`)));
  }

  delete(id: number): Observable<void> {
    return this.http
      .delete<void>(`${this.baseUrl}/${id}`)
      .pipe(catchError((err) => handleHttpError(err, `Failed to delete member #${id}.`)));
  }

  private toPayload(member: Member): Omit<Member, 'memberId'> {
    return {
      membershipNumber: member.membershipNumber.trim(),
      fullName: member.fullName.trim(),
      email: member.email.trim(),
      phone: member.phone.trim(),
      joinDate: member.joinDate,
      memberStatus: member.memberStatus,
    };
  }
}

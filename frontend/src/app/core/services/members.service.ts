import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

export type MemberStatus = 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';

export interface Member {
  memberId?: number;
  membershipNumber: string;
  fullName: string;
  email: string;
  phone: string;
  joinDate: string;
  memberStatus: MemberStatus;
}

@Injectable({
  providedIn: 'root'
})
export class MembersService {

  private readonly http = inject(HttpClient);
  private readonly apiUrl = 'http://localhost:8080/api/members';

  // Get all members, optionally filtered by status or search query
  getAll(status?: MemberStatus, q?: string): Observable<Member[]> {
    let params = new HttpParams();

    if (status) {
      params = params.set('status', status);
    }

    if (q) {
      params = params.set('q', q);
    }

    return this.http.get<Member[]>(this.apiUrl, { params });
  }

  // Get a member by ID
  getById(id: number): Observable<Member> {
    return this.http.get<Member>(`${this.apiUrl}/${id}`);
  }

  // Add a new member
  create(member: Member): Observable<Member> {
    return this.http.post<Member>(this.apiUrl, member);
  }

  // Update an existing member
  update(id: number, member: Member): Observable<Member> {
    return this.http.put<Member>(`${this.apiUrl}/${id}`, member);
  }

  // Delete a member
  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }
}

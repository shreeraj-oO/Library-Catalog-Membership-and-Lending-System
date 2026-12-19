export type CopyStatus = 'AVAILABLE' | 'ISSUED' | 'MAINTENANCE';
export type MemberStatus = 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
export type LoanStatus = 'ACTIVE' | 'RETURNED' | 'OVERDUE';
export type ReservationStatus = 'ACTIVE' | 'FULFILLED' | 'CANCELLED' | 'EXPIRED';

export interface Book {
  bookId?: number;
  isbn: string;
  title: string;
  authorName: string;
  publisher: string;
  category: string;
  publicationYear: number;
}

export interface BookCopy {
  copyId?: number;
  bookId: number;
  accessionNumber: string;
  shelfLocation: string;
  copyStatus: CopyStatus;
  conditionNotes?: string | null;
}

export interface Member {
  memberId?: number;
  membershipNumber: string;
  fullName: string;
  email: string;
  phone: string;
  joinDate: string;
  memberStatus: MemberStatus;
}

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

export interface Reservation {
  reservationId?: number;
  bookId: number;
  memberId: number;
  reservationDate: string;
  expiryDate: string;
  reservationStatus: ReservationStatus;
}

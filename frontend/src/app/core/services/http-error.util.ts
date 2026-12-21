import { HttpErrorResponse } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';

export function handleHttpError(
  error: HttpErrorResponse,
  fallbackMessage: string,
): Observable<never> {
  const backendMessage =
    typeof error.error === 'string'
      ? error.error
      : error.error?.message || error.error?.error;

  const message = backendMessage
    ? `${fallbackMessage} (${backendMessage})`
    : `${fallbackMessage} Status: ${error.status || 'network error'}.`;

  return throwError(() => new Error(message));
}

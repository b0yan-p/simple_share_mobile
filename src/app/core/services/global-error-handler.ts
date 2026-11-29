import { ErrorHandler, inject, Injectable } from '@angular/core';
import { CrashlyticsService } from './crashlytics.service';

/** Last-resort diagnostics only; expected errors remain the caller's responsibility. */
@Injectable()
export class GlobalErrorHandler extends ErrorHandler {
  private readonly crashlytics = inject(CrashlyticsService);

  override handleError(error: unknown): void {
    // Preserve Angular's existing local diagnostics without adding logs or metadata.
    super.handleError(error);
    // The service contains reporting failures; never await diagnostics in application work.
    void this.crashlytics.recordException(error, 'Unhandled Angular exception');
  }
}

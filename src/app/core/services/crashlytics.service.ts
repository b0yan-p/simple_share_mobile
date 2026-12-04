import { Injectable, isDevMode } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { FirebaseCrashlytics, StackFrame } from '@capacitor-firebase/crashlytics';
import * as StackTrace from 'stacktrace-js';

export type CrashlyticsCustomKey =
  'screen' | 'environment' | 'network_status' | 'auth_state' | 'sync_status';

/**
 * Android-only, best-effort diagnostics. Callers must use static technical contexts,
 * logs and keys, and explicitly safe metadata values. Never pass personal or financial
 * data, identifiers, credentials, URLs, request bodies or original error messages.
 * Sanitization reduces risk; it cannot guarantee removal of all sensitive data.
 * Prefer void service.recordException(...) over awaiting diagnostics in critical operations.
 * No console capture, user identification or automatic custom keys are performed.
 */
@Injectable({ providedIn: 'root' })
export class CrashlyticsService {
  /** Supply a distinct static context per operation, especially for stackless errors. */
  async recordException(error: unknown, context?: string): Promise<void> {
    await this.runSafely(async () => {
      const message = `${this.classify(error)}: ${context?.trim() || 'JavaScript exception'}`;
      const stacktrace = await this.extractFrames(error);
      // Empty arrays clear Android's bridge stack. iOS handles empty/missing arrays
      // as NSError reports. Stackless reports may group together despite distinct messages.
      await FirebaseCrashlytics.recordException({ message, stacktrace });
    });
  }

  /** Only explicitly supplied, controlled technical messages are forwarded. */
  async log(message: string): Promise<void> {
    await this.runSafely(() => FirebaseCrashlytics.log({ message }));
  }

  /** Metadata persists for future reports. Both key and value must be safe to transmit. */
  async setCustomKey(key: CrashlyticsCustomKey, value: string): Promise<void> {
    await this.runSafely(() =>
      FirebaseCrashlytics.setCustomKey({ key, value, type: 'string' }),
    );
  }

  // Native Android and iOS best-effort diagnostics.
  private isAvailable(): boolean {
    return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('FirebaseCrashlytics');
  }

  private async runSafely(operation: () => Promise<void>): Promise<void> {
    try {
      if (this.isAvailable()) {
        await operation();
      }
    } catch {
      this.warnFailure();
    }
  }

  private warnFailure(): void {
    try {
      if (isDevMode()) {
        console.warn('[Crashlytics] Failed to report diagnostics.');
      }
    } catch {
      // Even a replaced console must not interrupt application code.
    }
  }

  private classify(error: unknown): string {
    try {
      if (typeof error === 'object' && error !== null) {
        const prototype = Object.getPrototypeOf(error);
        // Match built-ins, never arbitrary names or constructors on the supplied object.
        // Custom subclasses and cross-realm errors intentionally fall back to UnknownError.
        const builtins = globalThis as unknown as Record<
          string,
          { prototype: object } | undefined
        >;
        for (const name of [
          'Error',
          'TypeError',
          'RangeError',
          'ReferenceError',
          'SyntaxError',
          'URIError',
          'EvalError',
          'AggregateError',
        ]) {
          if (builtins[name] && prototype === builtins[name]?.prototype) {
            return name;
          }
        }
      }
    } catch {
      // Proxies may reject prototype inspection.
    }
    return 'UnknownError';
  }

  private async extractFrames(error: unknown): Promise<StackFrame[]> {
    try {
      if (typeof error !== 'object' || error === null) {
        return [];
      }
      const stack = (error as { stack?: unknown }).stack;
      if (typeof stack !== 'string' || !stack.trim()) {
        return [];
      }
      // Pass only the existing stack, not arbitrary getters, messages or HTTP payloads.
      const frames = await StackTrace.fromError({ stack } as Error, { offline: true });
      return frames
        .map((frame) => {
          const sanitized: StackFrame = {};
          if (!frame || typeof frame !== 'object') {
            return sanitized;
          }
          const fileName = this.sanitizeFileName(frame.fileName);
          if (fileName) {
            sanitized.fileName = fileName;
          }
          // Exclude eval source text, URLs and other arbitrary text in function names.
          if (
            typeof frame.functionName === 'string' &&
            frame.functionName.length <= 200 &&
            /^(?:(?:async|new) )?[\w$<>]+(?:[.][\w$<>]+)*(?: \[as [\w$]+\])?$/.test(
              frame.functionName,
            )
          ) {
            sanitized.functionName = frame.functionName;
          }
          if (
            Number.isInteger(frame.lineNumber) &&
            frame.lineNumber! >= 0 &&
            frame.lineNumber! <= 2147483647
          ) {
            sanitized.lineNumber = frame.lineNumber;
          }
          return sanitized;
        })
        .filter((frame) => frame.fileName || frame.functionName);
    } catch {
      this.warnFailure();
      return [];
    }
  }

  private sanitizeFileName(fileName?: string): string | undefined {
    if (typeof fileName !== 'string') {
      return undefined;
    }
    if (fileName.length > 2048 || /^(?:data|blob|javascript):/i.test(fileName)) {
      return undefined;
    }
    const path = fileName.split(/[?#]/, 1)[0].replace(/\\/g, '/');
    // Strip origins before taking the basename, including origin-only URLs.
    const localPath = path.replace(/^(?:[a-z][a-z\d+.-]*:)?\/\/[^/]*/i, '');
    const basename = localPath.slice(localPath.lastIndexOf('/') + 1);
    // No extension allowlist: bundles and source files can have varied names.
    return basename.length <= 255 && /^[\w@.-]+$/.test(basename) && !/^\.+$/.test(basename)
      ? basename
      : undefined;
  }
}

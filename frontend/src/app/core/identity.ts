import { HttpClient, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { firstValueFrom, tap } from 'rxjs';

export type Preferences = {
  name: string;
  zone: string;
  theme: 'light' | 'dark';
  widgets: string[];
  notifications: boolean;
};
export type Account = Preferences & {
  id: string;
  email: string;
  verified: boolean;
  aiEnabled: boolean;
};
export const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
export const zones = Array.from(new Set([localZone, 'UTC', ...Intl.supportedValuesOf('timeZone')]));

export function failure(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (typeof error.error?.detail === 'string') return error.error.detail;
    if (!error.status) return 'Cannot reach NOVA. Check your connection and try again.';
    if (error.status === 401) return 'Please check your credentials or sign in again.';
    if (error.status === 403) return 'Access denied. Refresh this page and try again.';
    if (error.status === 429) return 'Too many requests. Please try again later.';
    return `Request failed (${error.status}). Please try again.`;
  }
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

@Injectable({ providedIn: 'root' })
export class Feedback {
  readonly message = signal('');
  private timeout?: number;
  show(text: string) {
    clearTimeout(this.timeout);
    this.message.set(text);
    this.timeout = window.setTimeout(() => this.message.set(''), 6000);
  }
}

@Injectable({ providedIn: 'root' })
export class Identity {
  private http = inject(HttpClient);
  private router = inject(Router);
  private feedback = inject(Feedback);
  readonly user = signal<Account | null>(null);
  private csrf?: Promise<unknown>;
  prepare() {
    return (this.csrf ??= firstValueFrom(this.http.get('/api/auth/csrf')).catch((error) => {
      this.csrf = undefined;
      throw error;
    }));
  }
  private set(user: Account | null) {
    this.user.set(user);
    document.documentElement.dataset['theme'] = user?.theme ?? 'dark';
  }
  async restore() {
    await this.prepare();
    this.set(await firstValueFrom(this.http.get<Account>('/api/auth/me')));
  }
  async submit(action: string, data: object) {
    await this.prepare();
    const result = await firstValueFrom(this.http.post<Account>(`/api/auth/${action}`, data));
    if (action === 'login' || action === 'logout' || action === 'reset') {
      this.csrf = undefined;
      this.set(action === 'login' ? result : null);
      await this.prepare();
    } else if (action === 'verify' && this.user()) {
      await this.restore();
    }
  }
  async save(changes: Partial<Preferences>) {
    const user = this.user();
    if (!user) return;
    const { name, zone, theme, widgets, notifications } = user;
    const updated = await firstValueFrom(
      this.http.put<Account>('/api/auth/me', {
        name,
        zone,
        theme,
        widgets,
        notifications,
        ...changes,
      }),
    );
    if (this.user()?.id === updated.id) this.set(updated);
  }
  async logout() {
    try {
      await this.submit('logout', {});
      await this.router.navigateByUrl('/login');
    } catch (error) {
      this.feedback.show(failure(error));
      if (!this.user()) await this.router.navigateByUrl('/login');
    }
  }
  expire() {
    if (!this.user()) return;
    this.csrf = undefined;
    this.set(null);
    this.feedback.show('Your session ended. Sign in to continue.');
    void this.router.navigateByUrl('/login');
  }
}

export const sessionInterceptor: HttpInterceptorFn = (req, next) => {
  const identity = inject(Identity);
  return next(req).pipe(
    tap({
      error: (e: HttpErrorResponse) => {
        if (req.url.startsWith('/api/') && e.status === 401 && req.url !== '/api/auth/login')
          identity.expire();
      },
    }),
  );
};

export const signedIn: CanActivateFn = async () => {
  const identity = inject(Identity),
    router = inject(Router),
    feedback = inject(Feedback);
  if (identity.user()) return true;
  try {
    await identity.restore();
    return true;
  } catch (error) {
    if (!(error instanceof HttpErrorResponse && error.status === 401))
      feedback.show(failure(error));
    return router.parseUrl('/login');
  }
};

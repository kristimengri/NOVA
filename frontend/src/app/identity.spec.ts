import { HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { Account, Identity, sessionInterceptor } from './core/identity';
import { Auth, passwordLength } from './features/auth';
import { routes } from './app.routes';

describe('Private workspace', () => {
  let identity: Identity, http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(withInterceptors([sessionInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    identity = TestBed.inject(Identity);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify();
    document.cookie = 'XSRF-TOKEN=; Max-Age=0; Path=/';
  });

  it('redirects anonymous deep links to the sign-in form', async () => {
    vi.spyOn(identity, 'restore').mockRejectedValue(new HttpErrorResponse({ status: 401 }));
    const harness = await RouterTestingHarness.create('/tasks');
    expect(TestBed.inject(Router).url).toBe('/login');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toBe('Welcome back');
  });
  it('requires a valid name, email and password on the registration route', async () => {
    const harness = await RouterTestingHarness.create();
    const auth = await harness.navigateByUrl('/register', Auth);
    auth.form.setValue({ name: '  ', email: 'bad', password: 'x'.repeat(12) });
    expect(auth.form.invalid).toBe(true);
    auth.form.patchValue({ name: 'Nova', email: 'person@example.test' });
    expect(auth.form.valid).toBe(true);
    auth.form.patchValue({ name: 'a'.repeat(81) });
    expect(auth.form.controls.name.hasError('maxlength')).toBe(true);
  });
  it('requires 12 characters and respects the BCrypt UTF-8 byte limit', () => {
    expect(passwordLength(new FormControl('á'.repeat(5)))).not.toBeNull();
    expect(passwordLength(new FormControl('á'.repeat(6)))).not.toBeNull();
    expect(passwordLength(new FormControl('á'.repeat(12)))).toBeNull();
    expect(passwordLength(new FormControl('🚀'.repeat(18)))).toBeNull();
    expect(passwordLength(new FormControl('🚀'.repeat(19)))).not.toBeNull();
  });
  it('initializes XSRF before login and refreshes it after rotation', async () => {
    const body = { email: 'person@example.test', password: 'x'.repeat(16) };
    const account: Account = {
      id: 'id',
      email: body.email,
      name: 'User',
      theme: 'dark',
      zone: 'UTC',
      verified: true,
      notifications: true,
      widgets: [],
      aiEnabled: false,
    };
    const request = identity.submit('login', body);
    http.expectNone('/api/auth/login');
    document.cookie = 'XSRF-TOKEN=test-nonce; Path=/';
    http.expectOne('/api/auth/csrf').flush({});
    await vi
      .waitFor(() => http.expectOne('/api/auth/login'))
      .then((login) => {
        expect(login.request.headers.get('X-XSRF-TOKEN')).toBe('test-nonce');
        login.flush(account);
      });
    const rotated = await vi.waitFor(() => http.expectOne('/api/auth/csrf'));
    rotated.flush({});
    await request;
    expect(identity.user()).toEqual(account);
  });
});

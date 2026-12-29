import { Component, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Feedback, Identity, failure, localZone } from '../core/identity';
import { Icon } from '../shared/ui';

export function passwordLength(control: AbstractControl) {
  const bytes = new TextEncoder().encode(control.value).length;
  return control.value.trim() && [...control.value].length >= 12 && bytes <= 72
    ? null
    : { passwordLength: true };
}

const pages = {
  login: ['Welcome back', 'Sign in', ''],
  register: [
    'Create your workspace',
    'Create account',
    'Account created. If verification is required, verify your email before signing in.',
  ],
  forgot: [
    'Forgot your password?',
    'Send reset link',
    'Request accepted. If email delivery is enabled and the account exists, check your inbox.',
  ],
  resend: [
    'Verify your address',
    'Send verification link',
    'Check your inbox for a verification link if your email is eligible.',
  ],
  reset: ['Choose a new password', 'Reset password', 'Password changed. Please sign in.'],
  verify: ['Confirm your email', 'Verify email', 'Email verified.'],
};

@Component({
  imports: [ReactiveFormsModule, RouterLink, Icon],
  template: `
    <main class="auth">
      <section class="brand-panel">
        <div class="brand"><img src="nova.svg" alt="" width="38" />NOVA</div>
        <div>
          <div class="eyebrow">Personal workspace</div>
          <p>Make space<br />for what<br />matters.</p>
        </div>
        <div class="orbit" aria-hidden="true"></div>
      </section>
      <section class="auth-content">
        <div class="brand"><img src="nova.svg" alt="" width="32" />NOVA</div>
        <form [formGroup]="form" (ngSubmit)="submit()" class="stack roomy">
          <h1>{{ copy[0] }}</h1>
          @if (action === 'register') {
            <label
              >Your name<input formControlName="name" autocomplete="name" maxlength="80" required
            /></label>
          }
          @if (!tokenAction) {
            <label
              >Email<input
                type="email"
                formControlName="email"
                autocomplete="email"
                placeholder="you@example.com"
                required
            /></label>
          } @else if (!token) {
            <p class="error">This link is missing a token. Request a new link.</p>
            <a [routerLink]="action === 'reset' ? '/forgot' : '/resend'">Request link</a>
          }
          @if (hasPassword) {
            <label
              >Password<input
                type="password"
                formControlName="password"
                [autocomplete]="action === 'login' ? 'current-password' : 'new-password'"
                required
            /></label>
            @if (action !== 'login') {
              <small
                [class.danger]="form.controls.password.touched && form.controls.password.invalid"
                >Use at least 12 characters and no more than 72 UTF-8 bytes.</small
              >
            }
          }
          @if (error()) {
            <div role="alert" class="error">{{ error() }}</div>
          }
          <button class="primary" [disabled]="busy() || form.invalid || (tokenAction && !token)">
            {{ busy() ? 'Please wait…' : copy[1] }}<n-icon name="arrow" />
          </button>
          @if (action === 'login') {
            <div class="row between">
              <a routerLink="/forgot">Forgot password?</a
              ><a routerLink="/resend">Resend verification</a>
            </div>
            <p class="muted">
              New to NOVA? <a class="accent" routerLink="/register">Create account</a>
            </p>
          } @else {
            <a routerLink="/login">Back to sign in</a>
          }
        </form>
      </section>
    </main>
  `,
})
export class Auth {
  private route = inject(ActivatedRoute);
  private identity = inject(Identity);
  private router = inject(Router);
  private feedback = inject(Feedback);
  readonly action = this.route.snapshot.routeConfig!.path as keyof typeof pages;
  readonly copy = pages[this.action];
  readonly token = this.route.snapshot.queryParamMap.get('token');
  readonly tokenAction = ['reset', 'verify'].includes(this.action);
  readonly hasPassword = ['register', 'login', 'reset'].includes(this.action);
  readonly form = inject(FormBuilder).nonNullable.group({
    name: [
      '',
      this.action === 'register'
        ? [Validators.required, Validators.pattern(/\S/), Validators.maxLength(80)]
        : [],
    ],
    email: ['', this.tokenAction ? [] : [Validators.required, Validators.email]],
    password: [
      '',
      this.hasPassword ? (this.action === 'login' ? [Validators.required] : [passwordLength]) : [],
    ],
  });
  readonly error = signal('');
  readonly busy = signal(false);
  async submit() {
    if (this.form.invalid || this.busy() || (this.tokenAction && !this.token)) return;
    const { name, email, password } = this.form.getRawValue(),
      token = this.token;
    const data = {
      login: { email, password },
      register: { name: name.trim(), email, password, zone: localZone },
      forgot: { email },
      resend: { email },
      reset: { token, password },
      verify: { token },
    };
    this.busy.set(true);
    this.error.set('');
    try {
      await this.identity.submit(this.action, data[this.action]);
      if (this.copy[2]) this.feedback.show(this.copy[2]);
      await this.router.navigateByUrl(this.identity.user() ? '/dashboard' : '/login', {
        replaceUrl: true,
      });
    } catch (error) {
      this.error.set(failure(error));
    } finally {
      this.busy.set(false);
    }
  }
}

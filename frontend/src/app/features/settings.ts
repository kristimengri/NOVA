import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Workspace } from '../core/workspace';
import { failure, zones } from '../core/identity';
import { Icon } from '../shared/ui';

@Component({
  imports: [ReactiveFormsModule, Icon],
  template: `
    <div class="page-head">
      <div>
        <h1>Settings</h1>
        <p>Personalize your workspace.</p>
      </div>
      <button (click)="w.identity.logout()"><n-icon name="logout" />Sign out</button>
    </div>
    <div class="columns">
      <form class="card stack roomy" [formGroup]="form" (ngSubmit)="save()">
        <h2>Profile & preferences</h2>
        <label>Name<input formControlName="name" maxlength="80" autocomplete="name" /></label>
        <label
          >Time zone<select formControlName="zone">
            @for (zone of zones; track zone) {
              <option [value]="zone">{{ zone }}</option>
            }
          </select></label
        >
        <label
          >Appearance<select formControlName="theme">
            <option value="dark">Dark</option>
            <option value="light">Light</option>
          </select></label
        >
        <label class="row"
          ><input type="checkbox" formControlName="notifications" />Receive workspace
          notifications</label
        >
        @if (error()) {
          <div class="error" role="alert">{{ error() }}</div>
        }
        <div class="row end">
          <button class="primary" [disabled]="busy() || form.invalid">Save preferences</button>
        </div>
      </form>
      <section class="card stack">
        <h2>Account</h2>
        <p>{{ account.email }}</p>
        <p [class.positive]="account.verified">
          {{ account.verified ? 'Email verified' : 'Not verified' }}
        </p>
        @if (!account.verified) {
          <button [disabled]="busy()" (click)="email('resend')">Resend verification</button>
        }
        <button [disabled]="busy()" (click)="email('forgot')">Send password reset link</button>
        <h3 class="divider">Assistant</h3>
        <p class="muted">
          {{ account.aiEnabled ? 'AI provider enabled' : 'No AI provider configured' }}
        </p>
      </section>
    </div>
  `,
})
export class Settings {
  readonly w = inject(Workspace);
  readonly account = this.w.user()!;
  readonly zones = [...new Set([this.account.zone, ...zones])];
  readonly error = signal('');
  readonly busy = signal(false);
  readonly form = inject(FormBuilder).nonNullable.group({
    name: [this.account.name, [Validators.required, Validators.pattern(/\S/), Validators.maxLength(80)]],
    theme: this.account.theme,
    zone: this.account.zone,
    notifications: this.account.notifications,
  });
  async save() {
    if (this.busy() || this.form.invalid) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.w.identity.save(this.form.getRawValue());
      this.w.feedback.show('Preferences saved.');
    } catch (error) {
      this.error.set(failure(error));
    } finally {
      this.busy.set(false);
    }
  }
  async email(action: 'forgot' | 'resend') {
    this.busy.set(true);
    try {
      await this.w.identity.submit(action, { email: this.account.email });
      this.w.feedback.show('Request accepted. Check your inbox.');
    } catch (error) {
      this.w.feedback.show(failure(error));
    } finally {
      this.busy.set(false);
    }
  }
}

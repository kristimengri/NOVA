import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { Workspace } from './workspace';
import { Fields } from './models';
import { failure } from './identity';

@Injectable()
export class Timer {
  private w = inject(Workspace);
  private destroy = inject(DestroyRef);
  private fb = inject(FormBuilder).nonNullable;
  readonly form = this.fb.group({
    minutes: [
      25,
      [Validators.required, Validators.min(1), Validators.max(180), Validators.pattern(/^\d+$/)],
    ],
    kind: this.fb.control<'work' | 'break'>('work'),
    taskId: '',
  });
  readonly running = signal(false);
  readonly paused = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  private target = 0;
  private interval?: number;
  private session?: Fields<'focus'>;
  private remaining = signal(0);
  private minutes = toSignal(this.form.controls.minutes.valueChanges, { initialValue: 25 });
  readonly active = computed(
    () => this.running() || this.paused() || this.saving() || !!this.error(),
  );
  readonly display = computed(() => {
    const seconds = this.active() ? Math.ceil(this.remaining() / 1000) : (this.minutes() || 0) * 60;
    return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  });
  readonly ratio = computed(() =>
    this.active() ? 1 - this.remaining() / (this.session!.minutes * 60000) : 0,
  );
  constructor() {
    this.destroy.onDestroy(() => clearInterval(this.interval));
  }
  start() {
    if (this.running() || this.saving() || this.error() || this.form.invalid) return;
    if (!this.paused()) {
      const { kind, minutes, taskId } = this.form.getRawValue();
      this.session = { kind, minutes, taskId: taskId || null, startAt: new Date().toISOString() };
      this.remaining.set(minutes * 60000);
    }
    this.target = Date.now() + this.remaining();
    this.paused.set(false);
    this.running.set(true);
    this.interval = window.setInterval(() => {
      this.remaining.set(Math.max(0, this.target - Date.now()));
      if (this.remaining() === 0) void this.complete();
    }, 250);
  }
  pause() {
    clearInterval(this.interval);
    this.remaining.set(Math.max(0, this.target - Date.now()));
    this.running.set(false);
    this.paused.set(true);
  }
  reset() {
    clearInterval(this.interval);
    this.running.set(false);
    this.paused.set(false);
    this.error.set('');
    this.session = undefined;
  }
  async complete() {
    if (!this.session || this.saving()) return;
    clearInterval(this.interval);
    this.running.set(false);
    this.saving.set(true);
    this.error.set('');
    try {
      await this.w.save('focus', this.session);
      if (!this.destroy.destroyed)
        this.w.feedback.show('Session complete. Saved to focus history.');
      this.reset();
    } catch (error) {
      this.error.set(failure(error));
    } finally {
      this.saving.set(false);
    }
  }
}

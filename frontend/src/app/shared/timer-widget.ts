import { Component, inject, input } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Timer } from '../core/timer';
import { Workspace } from '../core/workspace';
import { Icon } from './ui';

@Component({
  selector: 'n-timer',
  imports: [Icon, ReactiveFormsModule, RouterLink],
  template: `
    <section class="card stack roomy" [class.large]="!mini()">
      <div class="row between">
        <h2>Focus timer</h2>
        @if (mini()) {
          <a routerLink="/focus" class="icon" aria-label="Configure focus timer"
            ><n-icon name="settings"
          /></a>
        }
        <small>{{ t.form.controls.kind.value === 'work' ? 'Work session' : 'Break' }}</small>
      </div>
      @if (!mini() && !t.active()) {
        <div [formGroup]="t.form" class="stack">
          <div class="pair">
            <label
              >Session<select formControlName="kind" (change)="preset()">
                <option value="work">Work</option>
                <option value="break">Break</option>
              </select></label
            >
            <label>Minutes (1–180)<input type="number" formControlName="minutes" /></label>
          </div>
          <label
            >Task<select formControlName="taskId">
              <option value="">No task</option>
              @for (task of w.tasks(); track task.id) {
                <option [value]="task.id">{{ task.title }}</option>
              }
            </select></label
          >
        </div>
      }
      <div class="dial" [style.--angle]="360 * t.ratio() + 'deg'">
        <span role="timer">{{ t.display() }}</span>
      </div>
      @if (t.form.controls.taskId.value) {
        <p class="muted center">{{ w.task(t.form.controls.taskId.value)?.title }}</p>
      }
      @if (t.error()) {
        <div role="alert" class="error">{{ t.error() }} Session not confirmed.</div>
      }
      <div class="row center">
        @if (t.saving()) {
          <span>Saving session…</span>
        } @else {
          @if (t.error()) {
            <button (click)="t.complete()">Retry save</button>
          } @else if (t.running()) {
            <button (click)="t.pause()"><n-icon name="pause" />Pause</button>
          } @else {
            <button class="primary" [disabled]="t.form.invalid" (click)="t.start()">
              <n-icon name="play" />{{ t.paused() ? 'Resume' : 'Start timer' }}
            </button>
          }
          @if (t.active()) {
            <button class="icon" aria-label="Reset timer" (click)="t.reset()">
              <n-icon name="reset" />
            </button>
          }
        }
      </div>
    </section>
  `,
  styles: `
    .dial {
      width: 140px;
      max-width: 100%;
      margin: auto;
      display: grid;
      aspect-ratio: 1;
      place-items: center;
      background: conic-gradient(var(--accent) var(--angle), var(--line) 0);
      padding: 5px;
      border-radius: 50%;
    }
    .dial span {
      display: grid;
      place-items: center;
      background: var(--surface);
      height: 100%;
      width: 100%;
      font-size: 31px;
      font-weight: 650;
      border-radius: 50%;
      letter-spacing: -0.045em;
    }
    .large .dial {
      width: 260px;
    }
    .large .dial span {
      font-size: clamp(36px, 6vw, 58px);
    }
  `,
})
export class TimerWidget {
  readonly t = inject(Timer);
  readonly w = inject(Workspace);
  readonly mini = input(false);
  preset() {
    this.t.form.controls.minutes.setValue(this.t.form.controls.kind.value === 'work' ? 25 : 5);
  }
}

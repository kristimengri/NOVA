import { Component, computed, inject } from '@angular/core';
import { TimerWidget } from '../shared/timer-widget';
import { Workspace } from '../core/workspace';
import { Empty } from '../shared/ui';

@Component({
  imports: [TimerWidget, Empty],
  template: `
    <div class="page-head">
      <div>
        <h1>Focus</h1>
        <p>Keep NOVA open to record the session. You can switch pages.</p>
      </div>
    </div>
    <div class="columns">
      <n-timer />
      <section class="card stack">
        @if (w.ready('focus')) {
          <div class="eyebrow">Focused today</div>
          <strong class="metric">{{ minutes() }} min</strong>
          <small>{{ today().length }} work sessions</small>
        }
        <h2 class="divider">Session history</h2>
        @for (s of w.list('focus'); track s.id) {
          <div class="row list-item">
            <div class="grow">
              <strong>{{
                w.task(s.taskId)?.title || (s.kind === 'work' ? 'Work' : 'Break')
              }}</strong>
              <p class="small">{{ w.date.stamp(s.startAt) }} · {{ s.kind }}</p>
            </div>
            <span class="tag">{{ s.minutes }} min</span>
          </div>
        } @empty {
          @if (w.ready('focus')) {
            <n-empty
              icon="focus"
              title="No finished sessions yet"
              hint="Completed work sessions and breaks will appear here."
            />
          }
        }
      </section>
    </div>
  `,
})
export class Focus {
  readonly w = inject(Workspace);
  readonly today = computed(() =>
    this.w
      .list('focus')
      .filter((f) => f.kind === 'work' && this.w.date.day(f.startAt) === this.w.date.today()),
  );
  readonly minutes = computed(() => this.today().reduce((sum, f) => sum + f.minutes, 0));
  constructor() {
    this.w.load('tasks', 'focus');
  }
}

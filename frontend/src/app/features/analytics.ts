import { Component, computed, inject, signal } from '@angular/core';
import { Measure, Reports } from '../core/reports';
import { Workspace, Editor } from '../core/workspace';
import { Empty, Icon } from '../shared/ui';
import { Trend } from '../shared/trend';

@Component({
  imports: [Empty, Icon, Trend],
  providers: [Reports],
  template: `
    <div class="page-head">
      <div>
        <h1>Analytics</h1>
        <p>Weekly patterns and current progress.</p>
      </div>
      <div class="row">
        <button class="icon" aria-label="Previous week" (click)="move(-1)">
          <n-icon name="prev" />
        </button>
        <strong
          >{{ date.label(r.week()[0]) }} –
          {{ date.label(r.week()[6], { day: 'numeric', month: 'short', year: 'numeric' }) }}</strong
        >
        <button class="icon" aria-label="Next week" [disabled]="!r.offset()" (click)="move(1)">
          <n-icon name="next" />
        </button>
      </div>
    </div>
    @if (w.ready('tasks', 'completions', 'projects', 'habits', 'goals', 'focus', 'activity')) {
      <div class="stack roomy">
        <div class="stats">
          @for (metric of metrics; track metric.key) {
            <button
              class="card stack measure"
              [class.chosen]="metric.key === measure()"
              (click)="measure.set(metric.key)"
            >
              <small>{{ metric.title }}</small><span class="metric">{{ r.total(metric.key) }}</span>
            </button>
          }
        </div>
        <div class="columns">
          <section class="card">
            <div class="card-head">
              <h2>{{ title() }} by day</h2>
              <small>Mon – Sun</small>
            </div>
            <n-trend [measure]="measure()" [caption]="title()" />
          </section>
          <section class="card">
            <h2>Habit consistency</h2>
            @for (h of w.list('habits'); track h.id) {
              <div class="list-item">
                <div class="row between">
                  <span class="grow">{{ h.title }}</span
                  ><small>{{ checks(h.dates) }} / {{ elapsed().length }} days</small>
                </div>
                <progress
                  [max]="elapsed().length"
                  [value]="checks(h.dates)"
                  [attr.aria-label]="h.title"
                ></progress>
              </div>
            } @empty {
              <n-empty icon="habits" title="No habits tracked" />
            }
          </section>
        </div>
        <details class="card">
          <summary>Completion history this week</summary>
          @for (entry of completions(); track entry.id) {
            <div class="row between list-item">
              <span class="grow">{{ entry.title }}</span>
              <small>{{ date.stamp(entry.createdAt) }}</small>
            </div>
          } @empty {
            <p class="muted">No tasks completed in this week.</p>
          }
        </details>
        <h2>Current workspace</h2>
        <div class="grid">
          <section class="card">
            <h3>Overdue · {{ w.overdue().length }}</h3>
            @for (t of w.overdue(); track t.id) {
              <div class="row between list-item">
                <button class="link grow" (click)="editor.open('tasks', t)">{{ t.title }}</button
                ><small class="danger">{{ t.dueDate }}</small>
              </div>
            } @empty {
              <n-empty icon="done" title="No overdue tasks" />
            }
          </section>
          <section class="card">
            <h3>Project progress</h3>
            @for (p of w.projects(); track p.id) {
              <div class="list-item">
                <div class="row between">
                  <span class="grow">{{ p.title }}</span
                  ><small>{{ w.progress(p.id) }}%</small>
                </div>
                <progress
                  max="100"
                  [value]="w.progress(p.id)"
                  [attr.aria-label]="p.title"
                ></progress>
              </div>
            } @empty {
              <n-empty icon="projects" title="No projects tracked" />
            }
          </section>
          <section class="card">
            <h3>Goal progress</h3>
            @for (g of w.list('goals'); track g.id) {
              <div class="list-item">
                <div class="row between">
                  <span class="grow">{{ g.title }}</span
                  ><small>{{ g.progress }} / {{ g.target }}</small>
                </div>
                <progress
                  [max]="g.target"
                  [value]="g.progress"
                  [attr.aria-label]="g.title"
                ></progress>
              </div>
            } @empty {
              <n-empty icon="goals" title="No goals tracked" />
            }
          </section>
        </div>
      </div>
    }
  `,
  styles: `
    .measure {
      align-items: start;
      font: inherit;
      min-height: 106px;
    }
    .measure.chosen {
      border-color: var(--accent);
      background: color-mix(in srgb, var(--accent) 5%, var(--surface));
    }
  `,
})
export class Analytics {
  readonly w = inject(Workspace);
  readonly editor = inject(Editor);
  readonly r = inject(Reports);
  readonly date = this.w.date;
  readonly metrics = [
    { key: 'tasks', title: 'Tasks completed' },
    { key: 'minutes', title: 'Focus minutes' },
    { key: 'habits', title: 'Habit check-ins' },
    { key: 'activity', title: 'Activity entries' },
  ] as const;
  readonly measure = signal<Measure>('tasks');
  readonly title = computed(() => this.metrics.find((m) => m.key === this.measure())!.title);
  readonly elapsed = computed(() => this.r.week().filter((d) => d <= this.date.today()));
  readonly completions = computed(() =>
    this.w.list('completions').filter((entry) => this.r.week().includes(this.date.day(entry.createdAt))),
  );
  constructor() {
    this.w.load('tasks', 'completions', 'projects', 'habits', 'goals', 'focus', 'activity');
  }
  checks(dates: string[]) {
    return this.elapsed().filter((d) => dates.includes(d)).length;
  }
  move(step: number) {
    this.r.offset.update((n) => n + step);
  }
}

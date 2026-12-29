import { Component, computed, inject, signal } from '@angular/core';
import { Editor, Workspace } from '../core/workspace';
import { days, label, monday, shift } from '../core/dates';
import { Icon, Empty } from '../shared/ui';

export function streak(entries: string[], today: string) {
  const set = new Set(entries);
  let date = set.has(today) ? today : shift(today, -1),
    length = 0;
  while (set.has(date)) {
    length++;
    date = shift(date, -1);
  }
  return length;
}

@Component({
  imports: [Icon, Empty],
  template: `
    <div class="page-head">
      <div>
        <h1>Habits</h1>
        <p>Check off each day you showed up.</p>
      </div>
      <button class="primary" (click)="editor.open('habits')">
        <n-icon name="plus" />New habit
      </button>
    </div>
    <div class="tools">
      <button class="icon" aria-label="Previous week" (click)="move(-1)">
        <n-icon name="prev" />
      </button>
      <h2>
        {{ label(week()[0]) }} –
        {{ label(week()[6], { day: 'numeric', month: 'short', year: 'numeric' }) }}
      </h2>
      <button class="icon" aria-label="Next week" [disabled]="!offset()" (click)="move(1)">
        <n-icon name="next" />
      </button>
      <button (click)="offset.set(0)">This week</button>
    </div>
    <div class="stack roomy">
      @for (h of w.list('habits'); track h.id) {
        <article class="card stack">
          <div class="row">
            <h2 class="grow">{{ h.title }}</h2>
            <span class="row accent"
              ><n-icon name="habits" />{{ streak(h.dates, w.date.today()) }} day streak</span
            >
            <button
              class="icon"
              [attr.aria-label]="'Edit ' + h.title"
              (click)="editor.open('habits', h)"
            >
              <n-icon name="edit" />
            </button>
          </div>
          <div class="week">
            @for (day of week(); track day) {
              @let checked = h.dates.includes(day);
              <button
                class="stack"
                [attr.aria-label]="h.title + ' ' + day"
                [attr.aria-pressed]="checked"
                [class.positive]="checked"
                [class.today]="day === w.date.today()"
                [disabled]="day > w.date.today() || w.busy(h.id)"
                (click)="mark(h.id, day, !checked)"
              >
                <small>{{ label(day, { weekday: 'short' }) }}</small>{{ +day.slice(-2)
                }}<n-icon [name]="checked ? 'done' : 'circle'" />
              </button>
            }
          </div>
          <small
            >{{ h.dates.length }} {{ h.dates.length === 1 ? 'day' : 'days' }} logged in total</small
          >
        </article>
      } @empty {
        @if (w.ready('habits')) {
          <div class="card">
            <n-empty
              icon="habits"
              title="Pick one small daily action"
              hint="Start a habit to see your streak and weekly history."
            />
          </div>
        }
      }
    </div>
  `,
  styles: `
    .week {
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      gap: 5px;
    }
    .week button {
      align-items: center;
      padding: 10px 0;
    }
    .today {
      border-color: var(--accent);
    }
    .positive {
      background: color-mix(in srgb, var(--green) 10%, transparent);
    }
  `,
})
export class Habits {
  readonly w = inject(Workspace);
  readonly editor = inject(Editor);
  readonly offset = signal(0);
  readonly week = computed(() => days(shift(monday(this.w.date.today()), 7 * this.offset()), 7));
  readonly label = label;
  readonly streak = streak;
  constructor() {
    this.w.load('habits');
  }
  move(step: number) {
    this.offset.update((n) => n + step);
  }
  mark(id: string, date: string, done: boolean) {
    void this.w.run(id, () => this.w.habit(id, date, done));
  }
}

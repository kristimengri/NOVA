import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Editor, Workspace } from '../core/workspace';
import { days, label, monday, shift } from '../core/dates';
import { Icon, Empty } from '../shared/ui';

type Entry = {
  kind: string;
  title: string;
  start: string;
  end: string;
  time: string;
  open: () => void;
};
const filters = ['Everything', 'Events', 'Tasks', 'Projects', 'Reminders'];

@Component({
  imports: [Icon, Empty],
  template: `
    <div class="page-head">
      <div>
        <h1>Calendar</h1>
        <p>{{ date.zone() }} · Your local schedule</p>
      </div>
      <button class="primary" (click)="add(cursor())"><n-icon name="plus" />New event</button>
    </div>
    <div class="tools">
      <div class="row">
        <button class="icon" aria-label="Previous" (click)="move(-1)">
          <n-icon name="prev" />
        </button>
        <h2>{{ heading() }}</h2>
        <button class="icon" aria-label="Next" (click)="move(1)"><n-icon name="next" /></button>
      </div>
      <button (click)="cursor.set(date.today())">Today</button>
      <div class="grow"></div>
      <select #show aria-label="Show" (change)="filter.set(show.value)">
        @for (type of filters; track type) {
          <option [selected]="type === filter()">{{ type }}</option>
        }
      </select>
      <div class="tabs">
        @for (tab of ['Month', 'Week', 'Day']; track tab) {
          <button [class.selected]="view() === tab" (click)="view.set(tab)">{{ tab }}</button>
        }
      </div>
    </div>
    @if (view() !== 'Day') {
      <div class="calendar" [class.week]="view() === 'Week'">
        @for (name of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']; track name) {
          <div class="eyebrow center">{{ name }}</div>
        }
        @for (day of dates(); track day) {
          @let rows = on(day);
          <div
            class="day"
            [class.faded]="view() === 'Month' && day.slice(0, 7) !== cursor().slice(0, 7)"
            [class.selected]="cursor() === day"
          >
            <button
              class="number ghost tiny"
              [attr.aria-label]="day"
              [class.now]="date.today() === day"
              (click)="cursor.set(day)"
            >
              {{ +day.slice(-2) }}
            </button>
            @for (e of rows.slice(0, view() === 'Month' ? 3 : rows.length); track $index) {
              <button
                class="entry truncate"
                [attr.data-kind]="e.kind"
                [title]="e.title"
                (click)="e.open()"
              >
                {{ e.time }} {{ e.title }}
              </button>
            }
            @if (rows.length > 3 && view() === 'Month') {
              <button class="link small more" (click)="cursor.set(day)">
                +{{ rows.length - 3 }} more
              </button>
            }
            @if (rows.length) {
              <button class="compact-day link" (click)="cursor.set(day)">{{ rows.length }}</button>
            }
          </div>
        }
      </div>
    }
    <div class="card agenda">
      <div class="row between">
        <h2>{{ label(cursor(), { weekday: 'long', day: 'numeric', month: 'short' }) }}</h2>
        <button (click)="add(cursor())">Add event</button>
      </div>
      @for (e of on(cursor()); track $index) {
        <div class="row list-item">
          <small>{{ e.time || 'All day' }}</small><button class="grow link" (click)="e.open()">
            {{ e.title }}</button
          ><span class="tag">{{ e.kind }}</span>
        </div>
      } @empty {
        @if (w.ready('events', 'tasks', 'projects')) {
          <n-empty
            icon="calendar"
            title="Nothing scheduled"
            hint="Add an event or change the calendar filter."
          />
        }
      }
    </div>
  `,
  styles: `
    .calendar {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: 1px;
      border-radius: var(--radius);
      overflow: hidden;
      border: 1px solid var(--line);
      background: var(--line);
    }
    .day,
    .eyebrow {
      background: var(--surface);
      padding: 7px;
    }
    .day {
      min-height: 114px;
    }
    .day.faded {
      background: var(--rail);
      color: var(--dim);
    }
    .week .day {
      min-height: 220px;
    }
    .day.selected {
      box-shadow: inset 0 0 0 1px var(--accent);
    }
    .now {
      background: var(--button);
      color: #201610;
      border-radius: 50%;
    }
    .entry {
      display: block;
      text-align: left;
      min-height: 0;
      margin: 3px 0;
      padding: 4px 6px;
      width: 100%;
      font-size: 11px;
      border: none;
      border-radius: 5px;
      color: var(--blue);
      background: color-mix(in srgb, currentColor 10%, transparent);
    }
    [data-kind='Tasks'] {
      color: var(--green);
    }
    [data-kind='Projects'] {
      color: var(--violet);
    }
    [data-kind='Reminders'] {
      color: var(--accent);
    }
    .compact-day {
      display: none;
    }
    .agenda {
      margin-top: 18px;
    }
    .number {
      width: 31px;
    }
    @media (max-width: 760px) {
      .entry,
      .more {
        display: none;
      }
      .day,
      .week .day {
        min-height: 64px;
        text-align: center;
        padding: 3px;
      }
      .compact-day {
        display: block;
        text-align: center;
        color: var(--accent);
        width: 100%;
        font-size: 11px;
      }
      .eyebrow {
        font-size: 9px;
        padding: 7px 0;
      }
    }
  `,
})
export class Calendar {
  readonly w = inject(Workspace);
  readonly editor = inject(Editor);
  readonly date = this.w.date;
  readonly label = label;
  readonly cursor = signal(this.date.today());
  readonly view = signal('Month');
  readonly filters = filters;
  private initial = inject(ActivatedRoute).snapshot.queryParamMap.get('filter');
  readonly filter = signal(filters.find((x) => x === this.initial) ?? filters[0]);
  readonly heading = computed(() => label(this.cursor(), { month: 'long', year: 'numeric' }));
  readonly dates = computed(() => {
    const day = this.cursor(),
      first = day.slice(0, 7) + '-01';
    return this.view() === 'Week' ? days(monday(day), 7) : days(monday(first), 42);
  });
  readonly entries = computed(() => {
    const result: Entry[] = [];
    const add = (
      kind: string,
      title: string,
      start: string | null,
      open: () => void,
      end = start,
      time = '',
    ) => {
      if (start && end && (this.filter() === 'Everything' || this.filter() === kind))
        result.push({ kind, title, start, end, time, open });
    };
    for (const t of this.w.tasks()) {
      const open = () => this.editor.open('tasks', t);
      add('Tasks', t.title, t.dueDate, open);
      if (t.reminderAt)
        add(
          'Reminders',
          t.title,
          this.date.day(t.reminderAt),
          open,
          undefined,
          this.date.time(t.reminderAt),
        );
    }
    for (const p of this.w.projects()) {
      if (p.status !== 'archived')
        add(
          'Projects',
          p.title,
          p.startDate || p.dueDate,
          () => this.editor.open('projects', p),
          p.dueDate || p.startDate,
        );
    }
    for (const e of this.w.list('events')) {
      const open = () => this.editor.open('events', e);
      add(
        'Events',
        e.title,
        this.date.day(e.startAt),
        open,
        this.date.day(Date.parse(e.endAt) - 1),
        this.date.time(e.startAt) + '–' + this.date.time(e.endAt),
      );
      if (e.reminderAt)
        add(
          'Reminders',
          e.title,
          this.date.day(e.reminderAt),
          open,
          undefined,
          this.date.time(e.reminderAt),
        );
    }
    return result.sort((a, b) => a.time.localeCompare(b.time));
  });
  on(day: string) {
    return this.entries().filter((e) => e.start <= day && e.end >= day);
  }
  constructor() {
    this.w.load('events', 'projects', 'tasks');
  }
  move(step: number) {
    if (this.view() === 'Month') {
      const first = new Date(this.cursor().slice(0, 7) + '-01T00:00:00Z');
      first.setUTCMonth(first.getUTCMonth() + step);
      this.cursor.set(first.toISOString().slice(0, 10));
    } else this.cursor.update((day) => shift(day, step * (this.view() === 'Week' ? 7 : 1)));
  }
  add(day: string) {
    this.editor.open('events', undefined, {
      startAt: this.date.instant(day + 'T09:00')!,
      endAt: this.date.instant(day + 'T10:00')!,
    });
  }
}

import { Injectable, computed, inject, signal } from '@angular/core';
import { Workspace } from './workspace';
import { days, label, shift } from './dates';

export type Measure = 'tasks' | 'minutes' | 'activity' | 'habits';
export type DaySummary = Record<Measure, number> & { day: string; name: string };

@Injectable()
export class Reports {
  readonly w = inject(Workspace);
  readonly offset = signal(0);
  readonly week = computed(() => days(shift(this.w.date.week()[0], this.offset() * 7), 7));
  readonly weekly = computed(() => {
    const week = this.week();
    const result = new Map<string, DaySummary>(
      week.map((day) => [
        day,
        {
          day,
          name: label(day, { weekday: 'short' }),
          tasks: 0,
          minutes: 0,
          activity: 0,
          habits: 0,
        },
      ]),
    );
    const add = (day: string, key: Measure, n = 1) => {
      const point = result.get(day);
      if (point) point[key] += n;
    };
    for (const t of this.w.list('completions')) add(this.w.date.day(t.createdAt), 'tasks');
    for (const f of this.w.list('focus'))
      if (f.kind === 'work') add(this.w.date.day(f.startAt), 'minutes', f.minutes);
    for (const item of this.w.list('activity')) add(this.w.date.day(item.createdAt), 'activity');
    for (const h of this.w.list('habits')) for (const day of h.dates) add(day, 'habits');
    return [...result.values()];
  });
  total(key: Measure) {
    return this.weekly().reduce((sum, d) => sum + d[key], 0);
  }
  readonly active = computed(() => this.w.projects().filter((p) => p.status === 'active'));
  readonly goals = computed(() => this.w.list('goals').filter((g) => g.progress < g.target));
  readonly priorities = computed(() => {
    const today = this.w.date.today(),
      weights = { high: 0, medium: 1, low: 2 };
    return this.w
      .open()
      .filter(
        (t) => t.startDate === today || (t.dueDate && t.dueDate <= today) || t.status === 'doing',
      )
      .sort(
        (a, b) =>
          weights[a.priority] - weights[b.priority] ||
          (a.dueDate ?? '~').localeCompare(b.dueDate ?? '~'),
      );
  });
  readonly upcoming = computed(() =>
    this.w
      .open()
      .filter((t) => t.dueDate && t.dueDate > this.w.date.today())
      .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!)),
  );
  readonly agenda = computed(() =>
    this.w
      .list('events')
      .filter((e) => this.w.date.day(e.endAt) >= this.w.date.today())
      .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt)),
  );
}

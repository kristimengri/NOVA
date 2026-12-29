import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Editor, Workspace } from '../core/workspace';
import { Priority } from '../core/models';
import { shift } from '../core/dates';
import { TaskRow } from '../shared/task-row';
import { Empty, Icon } from '../shared/ui';

export function parseTask(line: string, today: string) {
  let priority: Priority = 'medium',
    dueDate: string | null = null;
  const tags: string[] = [];
  const title = line
    .replace(/(?:^|\s)#([\w-]+)/g, (_, tag) => {
      tags.push(tag);
      return '';
    })
    .replace(/\b(high|low|medium) priority\b/i, (_, level: string) => {
      priority = level.toLowerCase() as Priority;
      return '';
    })
    .replace(
      /\b(?:(?:due|by) )?(today|tomorrow|next week|\d{4}-\d{2}-\d{2})\b/i,
      (match, day: string) => {
        const offset = ({ today: 0, tomorrow: 1, 'next week': 7 } as Record<string, number>)[
          day.toLowerCase()
        ];
        if (offset !== undefined) dueDate = shift(today, offset);
        else if (!Number.isNaN(Date.parse(day)) && shift(day, 0) === day) dueDate = day;
        else return match;
        return '';
      },
    )
    .replace(/\s+/g, ' ')
    .trim();
  return { title, dueDate, priority, tags };
}

@Component({
  imports: [ReactiveFormsModule, TaskRow, Icon, Empty, RouterLink],
  template: `
    <div class="page-head">
      <div>
        <h1>Tasks</h1>
        <p>Capture the next step. Press N to add a task.</p>
      </div>
      <a routerLink="/assistant" [queryParams]="{ prompt: 'task' }" class="btn"
        ><n-icon name="assistant" />Ask NOVA</a
      >
    </div>
    <form class="row card" (submit)="$event.preventDefault(); quick()">
      <input
        class="grow"
        aria-label="Quick task"
        placeholder="Review launch tomorrow high priority #work"
        [formControl]="line"
      />
      <button [disabled]="!line.value.trim()">Review<n-icon name="arrow" /></button>
    </form>
    <div class="tools divider">
      <div class="tabs grow">
        @for (tab of tabs; track tab) {
          <button [class.selected]="filter() === tab" (click)="filter.set(tab)">{{ tab }}</button>
        }
      </div>
      <input
        type="search"
        aria-label="Filter tasks"
        placeholder="Filter by title or tag"
        [formControl]="search"
      />
      <select aria-label="Filter by project" [formControl]="project">
        <option value="">All projects</option>
        @for (p of w.projects(); track p.id) {
          <option [value]="p.id">{{ p.title }}</option>
        }
      </select>
    </div>
    <div class="card">
      @for (t of visible(); track t.id) {
        <n-task [task]="t" />
      } @empty {
        @if (w.ready('tasks')) {
          <n-empty
            icon="tasks"
            title="No tasks here"
            hint="Try another filter or capture something new."
          >
            <button (click)="editor.open('tasks')">Add task</button>
          </n-empty>
        }
      }
    </div>
  `,
})
export class Tasks {
  readonly w = inject(Workspace);
  readonly editor = inject(Editor);
  readonly tabs = ['All tasks', 'Inbox', 'Today', 'Upcoming', 'Overdue', 'Completed'];
  readonly filter = signal('All tasks');
  readonly line = new FormControl('', { nonNullable: true });
  readonly project = new FormControl('', { nonNullable: true });
  readonly search = new FormControl('', { nonNullable: true });
  private readonly query = toSignal(this.search.valueChanges, { initialValue: '' });
  private readonly selected = toSignal(this.project.valueChanges, { initialValue: '' });
  readonly visible = computed(() => {
    const today = this.w.date.today(),
      tab = this.filter(),
      q = this.query().toLowerCase().trim();
    return this.w.tasks().filter((t) => {
      if (this.selected() && t.projectId !== this.selected()) return false;
      if (q && ![t.title, t.description, ...t.tags].join(' ').toLowerCase().includes(q))
        return false;
      if (tab === 'All tasks') return true;
      if (tab === 'Completed') return t.status === 'done';
      if (t.status === 'done') return false;
      if (tab === 'Inbox') return !t.projectId;
      if (tab === 'Today') return t.startDate === today || t.dueDate === today;
      return t.dueDate && (tab === 'Upcoming' ? t.dueDate > today : t.dueDate < today);
    });
  });
  constructor() {
    this.w.load('tasks', 'projects');
  }
  quick() {
    if (!this.line.value.trim()) return;
    this.editor.open('tasks', undefined, {
      ...parseTask(this.line.value, this.w.date.today()),
      projectId: this.selected() || null,
    });
    this.line.reset();
  }
}

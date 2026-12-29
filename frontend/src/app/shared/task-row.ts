import { Component, inject, input } from '@angular/core';
import { Task } from '../core/models';
import { Editor, Workspace } from '../core/workspace';
import { Icon } from './ui';

@Component({
  selector: 'n-task',
  imports: [Icon],
  host: { class: 'row list-item' },
  template: `
    @let t = task();
    @let done = t.status === 'done';
    <button
      class="icon"
      [class.positive]="done"
      [disabled]="w.busy(t.id)"
      [attr.aria-label]="(done ? 'Reopen ' : 'Complete ') + t.title"
      (click)="w.toggle(t)"
    >
      <n-icon [name]="done ? 'done' : 'circle'" [size]="20" />
    </button>
    <button class="grow link stack tight" (click)="editor.open('tasks', t)">
      <span [class.strike]="done">{{ t.title }}</span>
      <small class="row wrap">
        @if (t.parentId) {
          <span>↳ {{ w.task(t.parentId)?.title }}</span>
        }
        @if (t.projectId) {
          <span>{{ w.project(t.projectId)?.title }}</span>
        }
        @if (t.status === 'doing') {
          <span class="medium">In progress</span>
        }
        @if (done && t.completedAt) {
          <span>Done {{ w.date.stamp(t.completedAt) }}</span>
        }
        @if (t.estimateMinutes) {
          <span>{{ t.actualMinutes }} / {{ t.estimateMinutes }} min</span>
        }
        @for (tag of t.tags; track tag) {
          <span>#{{ tag }}</span>
        }
      </small>
    </button>
    <div class="stack tight right">
      @if (t.dueDate) {
        <small [class.danger]="!done && t.dueDate < w.date.today()">{{
          t.dueDate === w.date.today() ? 'Today' : w.date.label(t.dueDate)
        }}</small>
      }
      <small [class]="t.priority">{{ t.priority }}</small>
    </div>
  `,
  styles: `
    .strike {
      text-decoration: line-through;
      color: var(--dim);
    }
    .right {
      text-align: right;
    }
    .link {
      align-items: start;
    }
    .link span {
      max-width: 100%;
    }
  `,
})
export class TaskRow {
  readonly w = inject(Workspace);
  readonly editor = inject(Editor);
  readonly task = input.required<Task>();
}

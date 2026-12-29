import { Component, computed, inject, signal } from '@angular/core';
import { Editor, Workspace } from '../core/workspace';
import { Goal } from '../core/models';
import { Empty, Icon } from '../shared/ui';

@Component({
  imports: [Icon, Empty],
  template: `
    <div class="page-head">
      <div>
        <h1>Goals</h1>
        <p>Set a measurable target and mark the steps along the way.</p>
      </div>
      <button class="primary" (click)="editor.open('goals')"><n-icon name="plus" />New goal</button>
    </div>
    <div class="tabs tools">
      @for (period of ['All', 'Daily', 'Weekly', 'Monthly', 'Long term']; track period) {
        <button [class.selected]="filter() === period" (click)="filter.set(period)">
          {{ period }}
        </button>
      }
    </div>
    <div class="grid">
      @for (g of goals(); track g.id) {
        <article class="card stack">
          <div class="row between">
            <span class="tag">{{ g.period === 'long' ? 'Long term' : g.period }}</span
            ><small>{{ g.dueDate }}</small>
          </div>
          <h2>
            <button class="link" (click)="editor.open('goals', g)">{{ g.title }}</button>
          </h2>
          <p class="muted">{{ g.description }}</p>
          <div class="row wrap">
            @if (w.project(g.projectId); as p) {
              <button class="tiny" (click)="editor.open('projects', p)">{{ p.title }}</button>
            }
            @if (w.task(g.taskId); as t) {
              <button class="tiny" (click)="editor.open('tasks', t)">{{ t.title }}</button>
            }
          </div>
          <div class="row between">
            <strong>{{ g.progress }} / {{ g.target }}</strong>
            <button
              class="tiny"
              [disabled]="g.progress >= g.target || w.busy(g.id)"
              (click)="increment(g)"
            >
              {{ g.progress >= g.target ? 'Achieved' : '+ 1' }}
            </button>
          </div>
          <progress [value]="g.progress" [max]="g.target" aria-label="Goal progress"></progress>
          <details>
            <summary>Progress history</summary>
            @for (change of g.history; track change.id) {
              <div class="row between list-item">
                <small>{{ w.date.stamp(change.at) }}</small>
                <span>{{ change.progress }} / {{ change.target }}</span>
              </div>
            }
          </details>
          @for (m of w.list('milestones'); track m.id) {
            @if (m.goalId === g.id) {
              <button class="link" (click)="editor.open('milestones', m)">
                <n-icon [name]="m.done ? 'done' : 'circle'" />{{ m.title }}
              </button>
            }
          }
          <div class="row wrap between">
            <button
              class="tiny ghost"
              (click)="editor.open('milestones', undefined, { goalId: g.id })"
            >
              Add milestone
            </button>
            <button class="tiny" (click)="editor.open('goals', g)">Edit goal</button>
          </div>
        </article>
      } @empty {
        @if (w.ready('goals')) {
          <div class="card">
            <n-empty
              icon="goals"
              title="No goals in this period"
              hint="Create a goal to track progress toward a specific outcome."
            />
          </div>
        }
      }
    </div>
  `,
})
export class Goals {
  readonly editor = inject(Editor);
  readonly w = inject(Workspace);
  readonly filter = signal('All');
  readonly goals = computed(() =>
    this.w
      .list('goals')
      .filter((g) => this.filter() === 'All' || this.filter().toLowerCase().startsWith(g.period)),
  );
  constructor() {
    this.w.load('goals', 'projects', 'tasks', 'milestones');
  }
  increment(g: Goal) {
    const { id, createdAt, history, ...fields } = g;
    void this.w.run(id, () => this.w.save('goals', { ...fields, progress: g.progress + 1 }, id));
  }
}

import { Component, computed, inject, signal } from '@angular/core';
import { CdkDrag, CdkDropList, CdkDropListGroup } from '@angular/cdk/drag-drop';
import { RouterLink } from '@angular/router';
import { Editor, Workspace } from '../core/workspace';
import { Project } from '../core/models';
import { Icon, Empty } from '../shared/ui';
import { TaskRow } from '../shared/task-row';

@Component({
  imports: [Icon, Empty, TaskRow, CdkDrag, CdkDropList, CdkDropListGroup, RouterLink],
  template: `
    <div class="page-head">
      <div>
        <h1>Projects</h1>
        <p>From first idea to final milestone.</p>
      </div>
      <button class="primary" (click)="editor.open('projects')">
        <n-icon name="plus" />New project
      </button>
    </div>
    <div class="tools">
      <div class="tabs grow">
        @for (tab of ['Overview', 'List', 'Kanban', 'Timeline']; track tab) {
          <button [class.selected]="view() === tab" (click)="view.set(tab)">{{ tab }}</button>
        }
        <a routerLink="/calendar" class="btn ghost" [queryParams]="{ filter: 'Projects' }"
          >Calendar</a
        >
      </div>
      <button [class.selected]="archived()" (click)="archived.set(!archived()); selection.set('')">
        <n-icon name="archive" />Archived
      </button>
    </div>
    @if (w.ready('projects') && !projects().length) {
      <div class="card">
        <n-empty
          icon="projects"
          [title]="archived() ? 'No archived projects' : 'Start your first project'"
          hint="Group related tasks, deadlines, milestones and files."
        >
          @if (!archived()) {
            <button (click)="editor.open('projects')">Create a project</button>
          }
        </n-empty>
      </div>
    } @else if (view() === 'Kanban') {
      <div class="board" cdkDropListGroup>
        @for (status of archived() ? archive : statuses; track status) {
          <section
            class="lane stack"
            cdkDropList
            (cdkDropListDropped)="move($event.item.data, status)"
          >
            <h3>{{ status }}</h3>
            @for (p of projects(); track p.id) {
              @if (p.status === status) {
                <div
                  class="card stack"
                  cdkDrag
                  [cdkDragData]="p"
                  [cdkDragStartDelay]="{ touch: 250, mouse: 0 }"
                >
                  <button class="link" (click)="editor.open('projects', p)">
                    <strong>{{ p.title }}</strong>
                  </button>
                  <small>{{ p.dueDate || 'No deadline' }} · {{ w.progress(p.id) }}%</small>
                  <progress
                    max="100"
                    [value]="w.progress(p.id)"
                    aria-label="Tasks completed"
                  ></progress>
                </div>
              }
            }
          </section>
        }
      </div>
    } @else if (view() === 'Timeline') {
      <section class="card stack">
        @if (range(); as r) {
          <div class="row between">
            <small>{{ r.first }}</small
            ><small>{{ r.last }}</small>
          </div>
          @for (p of scheduled(); track p.id) {
            <button class="link" (click)="editor.open('projects', p)">
              {{ p.title }} · {{ p.startDate || 'No start' }} → {{ p.dueDate || 'No deadline' }}
            </button>
            <div class="track">
              <div
                class="interval"
                [style.left.%]="r.offset(p.startDate || p.dueDate!)"
                [style.width.%]="r.width(p)"
              ></div>
            </div>
          }
        } @else {
          <n-empty
            icon="calendar"
            title="No dated projects"
            hint="Set start dates or deadlines in project details."
          />
        }
        @for (p of projects(); track p.id) {
          @if (!p.startDate && !p.dueDate) {
            <button class="link" (click)="editor.open('projects', p)">
              {{ p.title }} · Unscheduled
            </button>
          }
        }
      </section>
    } @else {
      <div [class]="view() === 'List' ? 'stack' : 'grid'">
        @for (p of projects(); track p.id) {
          <article class="card stack" [class.chosen]="selection() === p.id">
            <div class="row between">
              <span class="tag">{{ p.status }}</span><span [class]="p.priority" class="small">{{
                p.priority
              }}</span>
              <div class="grow"></div>
              <button
                class="icon"
                [attr.aria-label]="'Edit ' + p.title"
                (click)="editor.open('projects', p)"
              >
                <n-icon name="edit" />
              </button>
            </div>
            <h2>
              <button class="link" (click)="selection.set(selection() === p.id ? '' : p.id)">
                {{ p.title }}
              </button>
            </h2>
            @if (p.description) {
              <p class="muted">{{ p.description }}</p>
            }
            <div class="row wrap">
              @for (tag of p.tags; track tag) {
                <span class="tag">#{{ tag }}</span>
              }
            </div>
            <progress max="100" [value]="w.progress(p.id)" aria-label="Task progress"></progress>
            <div class="row between">
              <small
                >{{ w.completed(w.projectTasks(p.id)) }} /
                {{ w.projectTasks(p.id).length }} tasks</small
              ><small>{{ p.dueDate || 'No deadline' }}</small>
            </div>
            <div class="row between">
              <button class="tiny ghost" (click)="editor.open('projects', p)">
                Details & files<n-icon name="next" />
              </button>
              <button class="tiny" (click)="selection.set(selection() === p.id ? '' : p.id)">
                {{ selection() === p.id ? 'Hide tasks' : 'View tasks' }}
              </button>
            </div>
            @if (selection() === p.id) {
              <div class="divider">
                @for (t of w.projectTasks(p.id); track t.id) {
                  <n-task [task]="t" />
                }
                <button (click)="editor.open('tasks', undefined, { projectId: p.id })">
                  Add task
                </button>
              </div>
            }
          </article>
        }
      </div>
    }
  `,
  styles: `
    .board {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr));
      gap: 14px;
    }
    .lane {
      background: var(--rail);
      padding: 14px;
      border-radius: var(--radius);
      min-height: 140px;
    }
    .lane h3 {
      text-transform: capitalize;
    }
    .card.chosen {
      border-color: var(--accent);
    }
    .track {
      position: relative;
      border-radius: 5px;
      height: 14px;
      background: var(--raised);
      margin-bottom: 10px;
    }
    .interval {
      position: absolute;
      height: 100%;
      background: var(--blue);
      border-radius: 5px;
    }
  `,
})
export class Projects {
  readonly w = inject(Workspace);
  readonly editor = inject(Editor);
  readonly view = signal('Overview');
  readonly archived = signal(false);
  readonly selection = signal('');
  readonly statuses = ['planned', 'active', 'completed'] as const;
  readonly archive = ['archived'] as const;
  readonly projects = computed(() =>
    this.w.projects().filter((p) => (p.status === 'archived') === this.archived()),
  );
  readonly scheduled = computed(() =>
    this.projects()
      .filter((p) => p.startDate || p.dueDate)
      .sort((a, b) => (a.startDate || a.dueDate!).localeCompare(b.startDate || b.dueDate!)),
  );
  readonly range = computed(() => {
    const values = this.scheduled()
      .flatMap((p) => [p.startDate, p.dueDate])
      .filter((s): s is string => !!s)
      .sort();
    if (!values.length) return null;
    const first = values[0],
      last = values.at(-1)!,
      day = 86400000;
    const duration = Date.parse(last) - Date.parse(first) + day;
    return {
      first,
      last,
      offset: (s: string) => (100 * (Date.parse(s) - Date.parse(first))) / duration,
      width: (p: Project) =>
        (100 *
          (Date.parse(p.dueDate || p.startDate!) - Date.parse(p.startDate || p.dueDate!) + day)) /
        duration,
    };
  });
  constructor() {
    this.w.load('projects', 'tasks');
  }
  move(p: Project, status: Project['status']) {
    const { id, createdAt, ...fields } = p;
    if (status !== p.status)
      void this.w.run(id, () => this.w.save('projects', { ...fields, status }, id));
  }
}

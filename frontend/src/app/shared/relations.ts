import { Component, computed, inject, input, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Editor, Workspace } from '../core/workspace';
import { failure } from '../core/identity';
import { Icon } from './ui';

@Component({
  selector: 'n-relations',
  imports: [Icon, ReactiveFormsModule],
  template: `
    @if (kind() !== 'tasks') {
      <div class="divider stack">
        <div class="row between">
          <h3>Milestones</h3>
          <button
            class="tiny"
            (click)="
              editor.open(
                'milestones',
                undefined,
                kind() === 'goals' ? { goalId: id() } : { projectId: id() }
              )
            "
          >
            Add milestone
          </button>
        </div>
        @for (m of milestones(); track m.id) {
          <button class="ghost row" (click)="editor.open('milestones', m)">
            <n-icon [name]="m.done ? 'done' : 'circle'" /><span class="grow">{{ m.title }}</span
            ><small>{{ m.dueDate }}</small>
          </button>
        }
      </div>
    }
    @if (kind() !== 'goals') {
      <div class="divider stack">
        <div class="row between">
          <h3>
            {{ kind() === 'tasks' ? 'Subtasks' : 'Tasks' }} · {{ w.completed(tasks()) }} /
            {{ tasks().length }}
          </h3>
          <button
            class="tiny"
            (click)="
              editor.open(
                'tasks',
                undefined,
                kind() === 'tasks'
                  ? { parentId: id(), projectId: w.task(id())?.projectId }
                  : { projectId: id() }
              )
            "
          >
            Add {{ kind() === 'tasks' ? 'subtask' : 'task' }}
          </button>
        </div>
        @for (t of tasks(); track t.id) {
          <button class="ghost row" (click)="editor.open('tasks', t)">
            <n-icon [name]="t.status === 'done' ? 'done' : 'circle'" /><span class="grow">{{
              t.title
            }}</span
            ><small>{{ t.dueDate }}</small>
          </button>
        }
      </div>
      <div class="divider stack">
        <h3>Attachments</h3>
        @for (f of files(); track f.id) {
          <div class="row">
            <n-icon name="file" /><a
              class="grow"
              [href]="'/api/attachments/' + f.id"
              [download]="f.name"
              >{{ f.name }}</a
            >
            <small>{{ f.size }} B</small
            ><button class="icon" aria-label="Remove file" (click)="remove('attachments', f.id)">
              <n-icon name="delete" />
            </button>
          </div>
        }
        <input
          #file
          type="file"
          aria-label="Attach file"
          [disabled]="busy()"
          (change)="upload(file)"
        />
      </div>
      <div class="divider stack">
        <h3>Comments</h3>
        @for (c of comments(); track c.id) {
          <div class="row">
            <div class="grow">
              <p class="pre">{{ c.body }}</p>
              <small>{{ w.date.stamp(c.createdAt) }}</small>
            </div>
            <button class="icon" aria-label="Delete comment" (click)="remove('comments', c.id)">
              <n-icon name="delete" />
            </button>
          </div>
        }
        <form class="row" (submit)="$event.preventDefault(); comment()">
          <input
            class="grow"
            [formControl]="text"
            placeholder="Write a comment…"
            aria-label="Comment"
          />
          <button [disabled]="busy() || !text.value.trim()">Post</button>
        </form>
      </div>
      @if (error()) {
        <div role="alert" class="error">{{ error() }}</div>
      }
    }
  `,
})
export class Relations {
  readonly id = input.required<string>();
  readonly kind = input.required<'goals' | 'projects' | 'tasks'>();
  readonly w = inject(Workspace);
  readonly editor = inject(Editor);
  readonly text = new FormControl('', { nonNullable: true });
  readonly busy = signal(false);
  readonly error = signal('');
  readonly parent = computed(() => (this.kind() === 'projects' ? 'projectId' : 'taskId'));
  readonly tasks = computed(() =>
    this.w
      .tasks()
      .filter((t) => (this.kind() === 'tasks' ? t.parentId : t.projectId) === this.id()),
  );
  readonly files = computed(() =>
    this.w.list('attachments').filter((f) => f[this.parent()] === this.id()),
  );
  readonly comments = computed(() =>
    this.w.list('comments').filter((c) => c[this.parent()] === this.id()),
  );
  readonly milestones = computed(() =>
    this.w
      .list('milestones')
      .filter((m) => (this.kind() === 'goals' ? m.goalId : m.projectId) === this.id()),
  );
  ngOnInit() {
    if (this.kind() !== 'goals') this.w.load('comments', 'attachments');
    if (this.kind() !== 'tasks') this.w.load('milestones');
  }
  private async run(action: () => Promise<unknown>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await action();
    } catch (error) {
      this.error.set(failure(error));
    } finally {
      this.busy.set(false);
    }
  }
  remove(key: 'comments' | 'attachments', id: string) {
    const item = this.w.list(key).find((x) => x.id === id);
    if (item) void this.run(() => this.w.remove(key, item));
  }
  comment() {
    const body = this.text.value.trim();
    if (body)
      void this.run(async () => {
        await this.w.save('comments', {
          body,
          projectId: null,
          taskId: null,
          [this.parent()]: this.id(),
        });
        this.text.reset();
      });
  }
  upload(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (file)
      void this.run(async () => {
        await this.w.upload(file, this.parent(), this.id());
        input.value = '';
      });
  }
}

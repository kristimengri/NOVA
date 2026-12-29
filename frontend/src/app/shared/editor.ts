import { Component, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Draft, Editor, Workspace } from '../core/workspace';
import { failure } from '../core/identity';
import { Automation, Goal, Note, Priority, Project, Task, actions, triggers } from '../core/models';
import { Icon, Modal } from './ui';
import { Relations } from './relations';

const names = {
  tasks: 'task',
  projects: 'project',
  events: 'event',
  notes: 'note',
  folders: 'folder',
  goals: 'goal',
  habits: 'habit',
  milestones: 'milestone',
  automations: 'rule',
};

@Component({
  selector: 'n-editor',
  imports: [ReactiveFormsModule, Icon, Modal, Relations],
  templateUrl: './editor.html',
})
export class RecordEditor {
  readonly draft = input.required<Draft>();
  readonly editor = inject(Editor);
  readonly w = inject(Workspace);
  readonly date = this.w.date;
  readonly busy = signal(false);
  readonly error = signal('');
  readonly names = names;
  readonly triggers = Object.entries(triggers);
  readonly actions = Object.entries(actions);
  readonly body = viewChild<ElementRef<HTMLElement>>('body');
  private fb = inject(FormBuilder).nonNullable;
  readonly form = this.fb.group({
    title: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(160)]],
    description: '',
    priority: this.fb.control<Priority>('medium'),
    status: this.fb.control<Task['status']>('todo'),
    projectStatus: this.fb.control<Project['status']>('active'),
    startDate: '',
    dueDate: '',
    tags: '',
    projectId: '',
    parentId: '',
    dependencyIds: this.fb.control<string[]>([]),
    estimateMinutes: 0,
    actualMinutes: 0,
    recurrence: this.fb.control<Task['recurrence']>('none'),
    reminderAt: '',
    startAt: '',
    endAt: '',
    folderId: '',
    kind: this.fb.control<Note['kind']>('note'),
    favorite: false,
    archived: false,
    period: this.fb.control<Goal['period']>('weekly'),
    target: 1,
    progress: 0,
    taskId: '',
    done: false,
    goalId: '',
    trigger: this.fb.control<Automation['trigger']>('task_overdue'),
    condition: this.fb.control<Automation['condition']>('always'),
    action: this.fb.control<Automation['action']>('notify'),
    enabled: true,
  });
  initialBody = '';
  get key() {
    return this.draft().key;
  }
  get item() {
    return this.draft().item;
  }
  ngOnInit() {
    const { key, item, defaults } = this.draft();
    if (['tasks', 'events', 'goals', 'notes'].includes(key)) this.w.load('projects');
    if (['tasks', 'projects', 'goals'].includes(key)) this.w.load('tasks');
    if (key === 'notes') this.w.load('folders');
    const source = { ...defaults, ...item };
    const { title = '', ...rest } = source;
    this.form.patchValue({
      title,
      ...rest,
      status: 'todo',
      tags: '',
      startDate: '',
      dueDate: '',
      reminderAt: '',
      startAt: '',
      endAt: '',
      projectId: 'projectId' in source ? (source.projectId ?? '') : '',
      taskId: 'taskId' in source ? (source.taskId ?? '') : '',
      goalId: 'goalId' in source ? (source.goalId ?? '') : '',
      folderId: 'folderId' in source ? (source.folderId ?? '') : '',
      parentId: 'parentId' in source ? (source.parentId ?? '') : '',
    });
    const now = Date.now();
    if (key === 'notes' && 'body' in source) this.initialBody = source.body ?? '';
    const status = 'status' in source ? source.status : null;
    this.form.patchValue({
      projectStatus: key === 'projects' && status ? (status as Project['status']) : 'active',
      status: key === 'tasks' && status ? (status as Task['status']) : 'todo',
      tags: 'tags' in source ? (source.tags?.join(', ') ?? '') : '',
      startDate: 'startDate' in source ? (source.startDate ?? '') : '',
      dueDate: 'dueDate' in source ? (source.dueDate ?? '') : '',
      reminderAt: 'reminderAt' in source ? this.date.local(source.reminderAt ?? null) : '',
      startAt: this.date.local('startAt' in source ? (source.startAt ?? now) : now),
      endAt: this.date.local('endAt' in source ? (source.endAt ?? now + 3600000) : now + 3600000),
    });
  }
  format(command: string) {
    this.body()?.nativeElement.focus();
    document.execCommand(command);
  }
  paste(event: ClipboardEvent) {
    event.preventDefault();
    document.execCommand('insertText', false, event.clipboardData?.getData('text/plain') ?? '');
  }
  private persist() {
    const v = this.form.getRawValue();
    const title = v.title.trim(),
      id = this.item?.id,
      description = v.description.trim();
    const tags = [
      ...new Set(
        v.tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      ),
    ];
    const projectId = v.projectId || null,
      dueDate = v.dueDate || null;
    const work = {
      title,
      description,
      tags,
      dueDate,
      startDate: v.startDate || null,
      priority: v.priority,
    };
    if (
      (this.key === 'tasks' || this.key === 'projects') &&
      work.startDate &&
      dueDate &&
      work.startDate > dueDate
    ) {
      throw new Error('Due date must be on or after the start date.');
    }
    switch (this.key) {
      case 'projects':
        return this.w.save('projects', { ...work, status: v.projectStatus }, id);
      case 'tasks':
        return this.w.save(
          'tasks',
          {
            ...work,
            projectId,
            status: v.status,
            parentId: v.parentId || null,
            dependencyIds: v.dependencyIds,
            estimateMinutes: v.estimateMinutes,
            actualMinutes: v.actualMinutes,
            recurrence: v.recurrence,
            reminderAt: this.date.instant(v.reminderAt),
          },
          id,
        );
      case 'notes':
        return this.w.save(
          'notes',
          {
            title,
            projectId,
            tags,
            body: this.body()!.nativeElement.innerHTML,
            kind: v.kind,
            folderId: v.folderId || null,
            favorite: v.favorite,
            archived: v.archived,
          },
          id,
        );
      case 'goals':
        return this.w.save(
          'goals',
          {
            title,
            description,
            dueDate,
            projectId,
            taskId: v.taskId || null,
            period: v.period,
            target: v.target,
            progress: v.progress,
          },
          id,
        );
      case 'events': {
        const startAt = this.date.instant(v.startAt),
          endAt = this.date.instant(v.endAt);
        if (!startAt || !endAt || endAt <= startAt)
          throw new Error('Choose an end time after the start.');
        return this.w.save(
          'events',
          {
            title,
            description,
            projectId,
            startAt,
            endAt,
            reminderAt: this.date.instant(v.reminderAt),
          },
          id,
        );
      }
      case 'milestones':
        return this.w.save(
          'milestones',
          { title, projectId, goalId: v.goalId || null, done: v.done, dueDate },
          id,
        );
      case 'folders':
        return this.w.save('folders', { title }, id);
      case 'habits':
        return this.w.save('habits', { title }, id);
      case 'automations':
        return this.w.save(
          'automations',
          {
            title,
            trigger: v.trigger,
            condition: v.condition,
            action: v.action,
            enabled: v.enabled,
          },
          id,
        );
    }
  }
  async submit(remove = false) {
    if (this.busy() || (!remove && this.form.invalid)) return;
    this.error.set('');
    this.busy.set(true);
    try {
      if (remove && this.item) {
        if (!(await this.w.remove(this.key, this.item))) return;
      } else {
        await this.persist();
      }
      this.editor.close();
    } catch (error) {
      this.error.set(failure(error));
    } finally {
      this.busy.set(false);
    }
  }
}

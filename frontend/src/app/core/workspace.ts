import { HttpClient } from '@angular/common/http';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { EMPTY, expand, firstValueFrom, reduce } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Editable, Entities, Fields, Key, RecordMeta, Task } from './models';
import { Feedback, Identity, failure } from './identity';
import { Dates } from './dates';

interface Collection<T> {
  items: T[];
  loading: boolean;
  error: string;
}

@Injectable()
export class Workspace {
  private http = inject(HttpClient);
  private destroy = inject(DestroyRef);
  readonly feedback = inject(Feedback);
  readonly identity = inject(Identity);
  readonly date = inject(Dates);
  readonly user = this.identity.user;
  private data = signal<Partial<{ [K in Key]: Collection<Entities[K]> }>>({});
  private version = new Map<Key, number>();
  readonly loading = computed(() => Object.values(this.data()).some((c) => c.loading));
  readonly errors = computed(() =>
    Object.entries(this.data())
      .filter(([, c]) => c.error)
      .map(([key, c]) => ({ key: key as Key, error: c.error })),
  );
  list<K extends Key>(key: K): Entities[K][] {
    return this.data()[key]?.items ?? [];
  }
  ready(...keys: Key[]) {
    return keys.every((k) => this.data()[k] && !this.data()[k]?.loading && !this.data()[k]?.error);
  }
  load(...keys: Key[]) {
    keys.forEach((k) => {
      if (!this.version.has(k)) this.refresh(k);
    });
  }
  refresh<K extends Key>(key: K) {
    if (this.destroy.destroyed) return;
    const version = (this.version.get(key) ?? 0) + 1;
    this.version.set(key, version);
    const update = (state: Partial<Collection<Entities[K]>>) => {
      if (this.version.get(key) === version)
        this.data.update((all) => ({ ...all, [key]: { ...all[key], ...state } }));
    };
    update({ loading: true, error: '' });
    const page = (number: number) =>
      this.http.get<Entities[K][]>(`/api/${key}`, { params: { page: number, size: 100 } });
    page(0)
      .pipe(
        expand((items, index) => (items.length === 100 ? page(index + 1) : EMPTY)),
        reduce(
          (all, items) => {
            all.push(...items);
            return all;
          },
          [] as Entities[K][],
        ),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe({
        next: (items) => update({ items, loading: false }),
        error: (error) => update({ loading: false, error: failure(error) }),
      });
  }
  refreshLoaded(...keys: Key[]) {
    (keys.length ? keys : [...this.version.keys()]).forEach((k) => {
      if (this.version.has(k)) this.refresh(k);
    });
  }
  readonly tasks = computed(() => this.list('tasks'));
  readonly projects = computed(() => this.list('projects'));
  readonly open = computed(() => this.tasks().filter((t) => t.status !== 'done'));
  readonly overdue = computed(() =>
    this.open().filter((t) => t.dueDate && t.dueDate < this.date.today()),
  );
  readonly unread = computed(() => this.list('notifications').filter((n) => !n.read).length);
  project = (id: string | null) => this.projects().find((x) => x.id === id);
  task = (id: string | null) => this.tasks().find((x) => x.id === id);
  projectTasks = (id: string) => this.tasks().filter((x) => x.projectId === id);
  completed = (tasks: Task[]) => tasks.filter((t) => t.status === 'done').length;
  progress(id: string) {
    const tasks = this.projectTasks(id);
    return tasks.length ? Math.round((100 * this.completed(tasks)) / tasks.length) : 0;
  }
  async save<K extends Editable | 'comments' | 'focus'>(key: K, fields: Fields<K>, id?: string) {
    const request = id
      ? this.http.put<Entities[K]>(`/api/${key}/${id}`, fields)
      : this.http.post<Entities[K]>(`/api/${key}`, fields);
    const saved = await firstValueFrom(request);
    this.refresh(key);
    this.refreshLoaded('activity', 'notifications', 'executions');
    if (key === 'focus') this.refreshLoaded('tasks');
    if (key === 'tasks') this.refreshLoaded('projects', 'completions');
    return saved;
  }
  async remove(key: Editable | 'comments' | 'attachments', item: RecordMeta) {
    if (!confirm('Delete this item? This action cannot be undone.')) return false;
    await firstValueFrom(this.http.delete(`/api/${key}/${item.id}`));
    this.refreshLoaded();
    return true;
  }
  async upload(file: File, key: 'projectId' | 'taskId', id: string) {
    const data = new FormData();
    data.append('file', file);
    data.append(key, id);
    await firstValueFrom(this.http.post('/api/attachments', data));
    this.refresh('attachments');
    this.refreshLoaded('activity');
  }
  async mark(id: string, read: boolean) {
    await firstValueFrom(this.http.patch(`/api/notifications/${id}`, { read }));
    this.refresh('notifications');
  }
  async habit(id: string, date: string, done: boolean) {
    await firstValueFrom(this.http.put(`/api/habits/${id}/entries/${date}`, { done }));
    this.refresh('habits');
    this.refreshLoaded('activity');
  }
  private pending = signal(new Set<string>());
  busy = (id: string) => this.pending().has(id);
  async run(id: string, action: () => Promise<unknown>) {
    if (this.busy(id)) return;
    this.pending.update((ids) => new Set(ids).add(id));
    try {
      await action();
    } catch (error) {
      this.feedback.show(failure(error));
    } finally {
      this.pending.update((ids) => {
        const copy = new Set(ids);
        copy.delete(id);
        return copy;
      });
    }
  }
  toggle(task: Task, status: Task['status'] = task.status === 'done' ? 'todo' : 'done') {
    const { id, createdAt, completedAt, ...fields } = task;
    return this.run(id, () => this.save('tasks', { ...fields, status }, id));
  }
  connect() {
    let socket: WebSocket | undefined;
    let retry: number;
    const connect = () => {
      if (this.destroy.destroyed || !this.user()) return;
      socket = new WebSocket(
        `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/api/live`,
      );
      socket.onopen = () => this.refresh('notifications');
      socket.onmessage = (message) => {
        if (message.data === 'refresh') this.refresh('notifications');
      };
      socket.onclose = () => {
        if (!this.destroy.destroyed) retry = window.setTimeout(connect, 10000);
      };
    };
    this.load('notifications');
    connect();
    this.destroy.onDestroy(() => {
      clearTimeout(retry);
      socket?.close();
    });
  }
}

export interface Draft<K extends Editable = Editable> {
  key: K;
  item?: Entities[K];
  defaults?: Partial<Fields<K>>;
}

@Injectable()
export class Editor {
  readonly stack = signal<Draft[]>([]);
  readonly draft = computed(() => this.stack().at(-1));
  open<K extends Editable>(key: K, item?: Entities[K], defaults?: Partial<Fields<K>>) {
    this.stack.update((stack) => [...stack, { key, item, defaults }]);
  }
  close() {
    this.stack.update((stack) => stack.slice(0, -1));
  }
}

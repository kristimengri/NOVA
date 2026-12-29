import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Dates, instant, monday, wallTime } from './dates';
import { Task } from './models';
import { Editor, Workspace } from './workspace';
import { TaskRow } from '../shared/task-row';
import { RecordEditor } from '../shared/editor';
import { Relations } from '../shared/relations';
import { Modal } from '../shared/ui';
import { Timer } from './timer';
import { vi } from 'vitest';
import { Reports } from './reports';
import { parseTask } from '../features/tasks';
import { streak } from '../features/habits';

describe('Workspace projections', () => {
  let w: Workspace, http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        Dates,
        Workspace,
        Reports,
        Editor,
        Timer,
      ],
    });
    w = TestBed.inject(Workspace);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('posts a linked comment without navigating away from the open editor', async () => {
    const fixture = TestBed.createComponent(Relations);
    fixture.componentRef.setInput('kind', 'tasks');
    fixture.componentRef.setInput('id', 'task-a');
    fixture.detectChanges();
    http.expectOne('/api/comments?page=0&size=100').flush([]);
    http.expectOne('/api/attachments?page=0&size=100').flush([]);
    fixture.componentInstance.text.setValue(' Ready to publish ');
    const submit = new Event('submit', { bubbles: true, cancelable: true });
    fixture.nativeElement.querySelector('form').dispatchEvent(submit);
    expect(submit.defaultPrevented).toBe(true);
    const request = http.expectOne({ method: 'POST', url: '/api/comments' });
    expect(request.request.body).toEqual({
      taskId: 'task-a',
      projectId: null,
      body: 'Ready to publish',
    });
    request.flush({ ...request.request.body, id: 'c' });
    await Promise.resolve();
    http.expectOne('/api/comments?page=0&size=100').flush([]);
  });

  it('waits for all pages and ignores slower stale refreshes', () => {
    w.load('projects');
    const stale = http.expectOne('/api/projects?page=0&size=100');
    w.refresh('projects');
    http
      .expectOne('/api/projects?page=0&size=100')
      .flush(Array.from({ length: 100 }, (_, id) => ({ id })));
    expect(w.ready('projects')).toBe(false);
    http.expectOne('/api/projects?page=1&size=100').flush([{ id: 100 }]);
    stale.flush([]);
    expect(w.projects()).toHaveLength(101);
    expect(w.ready('projects')).toBe(true);
  });
  it('does not equate a failed request with zero activity', () => {
    w.load('activity');
    http
      .expectOne('/api/activity?page=0&size=100')
      .flush({ detail: 'Unavailable' }, { status: 503, statusText: 'Unavailable' });
    expect(w.errors()).toEqual([{ key: 'activity', error: 'Unavailable' }]);
    expect(w.ready('activity')).toBe(false);
  });
  it('updates only writable fields when completing a task', async () => {
    const task: Task = {
      id: 'abc',
      createdAt: '2026-05-20T08:00:00Z',
      completedAt: null,
      title: 'Review',
      description: '',
      status: 'doing',
      priority: 'high',
      startDate: null,
      dueDate: null,
      projectId: null,
      parentId: null,
      dependencyIds: [],
      estimateMinutes: 0,
      actualMinutes: 0,
      recurrence: 'none',
      reminderAt: null,
      tags: [],
    };
    const save = w.toggle(task);
    const request = http.expectOne({ url: '/api/tasks/abc', method: 'PUT' });
    expect(request.request.body.status).toBe('done');
    expect(request.request.body).not.toHaveProperty('id');
    expect(request.request.body).not.toHaveProperty('completedAt');
    request.flush({ ...task, status: 'done' });
    await save;
    http.expectOne('/api/tasks?page=0&size=100').flush([{ ...task, status: 'done' }]);
    expect(w.open()).toHaveLength(0);
  });
  it('counts only work sessions and completions within the account week', () => {
    const report = TestBed.inject(Reports),
      day = report.week()[0],
      startAt = instant(day + 'T12:00', w.date.zone());
    w.load('completions', 'focus');
    http
      .expectOne('/api/completions?page=0&size=100')
      .flush([
        { createdAt: startAt, taskId: null },
        { createdAt: '2001-01-01T12:00:00Z', taskId: 'old' },
      ]);
    http.expectOne('/api/focus?page=0&size=100').flush([
      { kind: 'work', minutes: 25, startAt },
      { kind: 'break', minutes: 5, startAt },
    ]);
    expect(report.total('tasks')).toBe(1);
    expect(report.total('minutes')).toBe(25);
  });
  it('opens the selected task in the shared editor without toggling completion', () => {
    const fixture = TestBed.createComponent(TaskRow);
    const task = {
      id: 'a',
      title: 'Review launch',
      tags: ['release'],
      status: 'doing',
      priority: 'high',
    };
    fixture.componentRef.setInput('task', task);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('#release');
    element.querySelector<HTMLButtonElement>('button.link')!.click();
    expect(TestBed.inject(Editor).draft()).toEqual({
      key: 'tasks',
      item: task,
      defaults: undefined,
    });
  });
  it('validates dates before saving a linked task with normalized writable fields', async () => {
    // jsdom lacks the native HTMLDialogElement.showModal method.
    const show = vi.spyOn(Modal.prototype, 'ngAfterViewInit').mockImplementation(() => {});
    try {
      const fixture = TestBed.createComponent(RecordEditor);
      fixture.componentRef.setInput('draft', {
        key: 'tasks',
        defaults: { projectId: 'project-id' },
      });
      fixture.detectChanges();
      http
        .expectOne('/api/projects?page=0&size=100')
        .flush([{ id: 'project-id', title: 'Launch' }]);
      http.expectOne('/api/tasks?page=0&size=100').flush([]);
      const editor = fixture.componentInstance;
      editor.form.patchValue({
        title: '  Outline  ',
        startDate: '2026-08-03',
        dueDate: '2026-08-02',
        tags: 'launch, web, launch',
      });
      await editor.submit();
      expect(editor.error()).toContain('Due date');
      http.expectNone('/api/tasks');
      editor.form.patchValue({ dueDate: '' });
      const saved = editor.submit();
      const req = http.expectOne({ method: 'POST', url: '/api/tasks' });
      expect(req.request.body).toMatchObject({
        title: 'Outline',
        projectId: 'project-id',
        dueDate: null,
        tags: ['launch', 'web'],
        dependencyIds: [],
        reminderAt: null,
      });
      expect(req.request.body).not.toHaveProperty('goalId');
      req.flush({ ...req.request.body, id: 't' });
      await saved;
      http.expectOne('/api/tasks?page=0&size=100').flush([]);
      http.expectOne('/api/projects?page=0&size=100').flush([]);
    } finally {
      show.mockRestore();
    }
  });
  it('saves a completed timer only once and excludes paused time', async () => {
    vi.useFakeTimers();
    try {
      const timer = TestBed.inject(Timer);
      timer.form.patchValue({ minutes: 1, taskId: 'abc' });
      timer.start();
      vi.advanceTimersByTime(30000);
      timer.pause();
      vi.advanceTimersByTime(60000);
      http.expectNone('/api/focus');
      expect(timer.display()).toBe('00:30');
      timer.start();
      vi.advanceTimersByTime(31000);
      const request = http.expectOne({ url: '/api/focus', method: 'POST' });
      expect(request.request.body).toMatchObject({ kind: 'work', minutes: 1, taskId: 'abc' });
      request.flush({ id: 'session' });
      await vi.advanceTimersByTimeAsync(0);
      http.expectOne('/api/focus?page=0&size=100').flush([]);
      expect(timer.active()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
describe('Calendar and capture', () => {
  it('round-trips non-hour offsets and rejects missing DST times', () => {
    const date = '2026-05-01T00:15';
    expect(instant(date, 'Asia/Kathmandu')).toBe('2026-04-30T18:30:00.000Z');
    expect(wallTime(instant(date, 'Asia/Kathmandu')!, 'Asia/Kathmandu')).toBe(date);
    expect(() => instant('2026-03-08T02:30', 'America/New_York')).toThrow('does not exist');
    expect(monday('2027-01-03')).toBe('2026-12-28');
  });
  it('interprets quick task dates, tags and priority for review', () => {
    expect(parseTask('Review documents tomorrow high priority #launch', '2026-12-31')).toEqual({
      title: 'Review documents',
      priority: 'high',
      tags: ['launch'],
      dueDate: '2027-01-01',
    });
    expect(parseTask('Check 2026-02-30', '2026-02-27').title).toBe('Check 2026-02-30');
  });
  it('keeps a streak until today ends, but not through an earlier missed day', () => {
    expect(streak(['2026-02-28', '2026-03-01'], '2026-03-02')).toBe(2);
    expect(streak(['2026-02-28'], '2026-03-02')).toBe(0);
  });
});

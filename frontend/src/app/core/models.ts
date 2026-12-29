export type Ref = string | null;
export type Priority = 'low' | 'medium' | 'high';
export interface RecordMeta {
  id: string;
  createdAt: string;
}
export interface Titled extends RecordMeta {
  title: string;
}
interface Work extends Titled {
  description: string;
  priority: Priority;
  startDate: Ref;
  dueDate: Ref;
  tags: string[];
}
export interface Project extends Work {
  status: 'planned' | 'active' | 'completed' | 'archived';
}
export interface Task extends Work {
  status: 'todo' | 'doing' | 'done';
  projectId: Ref;
  parentId: Ref;
  dependencyIds: string[];
  estimateMinutes: number;
  actualMinutes: number;
  recurrence: 'none' | 'daily' | 'weekly' | 'monthly';
  reminderAt: Ref;
  completedAt: Ref;
}
export interface Milestone extends Titled {
  projectId: Ref;
  goalId: Ref;
  dueDate: Ref;
  done: boolean;
}
export interface Linked extends RecordMeta {
  projectId: Ref;
  taskId: Ref;
}
export interface CalendarEvent extends Titled {
  description: string;
  startAt: string;
  endAt: string;
  reminderAt: Ref;
  projectId: Ref;
}
export interface Note extends Titled {
  body: string;
  kind: 'note' | 'document' | 'idea' | 'research' | 'link' | 'meeting';
  folderId: Ref;
  projectId: Ref;
  tags: string[];
  favorite: boolean;
  archived: boolean;
}
export interface Goal extends Titled {
  history: { id: string; at: string; progress: number; target: number }[];
  description: string;
  period: 'daily' | 'weekly' | 'monthly' | 'long';
  target: number;
  progress: number;
  dueDate: Ref;
  projectId: Ref;
  taskId: Ref;
}
export interface Habit extends Titled {
  dates: string[];
}
export interface FocusSession extends RecordMeta {
  taskId: Ref;
  kind: 'work' | 'break';
  startAt: string;
  minutes: number;
}
export interface Automation extends Titled {
  trigger: 'task_overdue' | 'task_done' | 'project_completed' | 'reminder_due';
  condition: 'always' | 'high';
  action: 'notify' | 'complete_project';
  enabled: boolean;
}
export const triggers = {
  task_overdue: 'Task becomes overdue',
  task_done: 'Task completed',
  project_completed: 'Project completed',
  reminder_due: 'Reminder due',
};
export const actions = { notify: 'Send notification', complete_project: 'Complete project' };
export interface Entities {
  projects: Project;
  tasks: Task;
  completions: Titled & { taskId: Ref; actualMinutes: number };
  milestones: Milestone;
  comments: Linked & { body: string };
  attachments: Linked & { name: string; size: number };
  events: CalendarEvent;
  notes: Note;
  folders: Titled;
  goals: Goal;
  habits: Habit;
  focus: FocusSession;
  notifications: Titled & { body: string; read: boolean };
  activity: Titled;
  automations: Automation;
  executions: Titled & { status: string; detail: string };
}
export type Key = keyof Entities;
export type Editable = Exclude<
  Key,
  'comments' | 'attachments' | 'focus' | 'notifications' | 'activity' | 'executions' | 'completions'
>;
export type Fields<K extends Key> = Omit<Entities[K], keyof RecordMeta | 'dates' | 'completedAt' | 'history'>;
export interface Conversation extends Titled {}
export interface Message extends RecordMeta {
  role: string;
  content: string;
  proposal: Pick<Task, 'title' | 'description' | 'priority' | 'dueDate' | 'projectId'> | null;
  confirmed: boolean;
}

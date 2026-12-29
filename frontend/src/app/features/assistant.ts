import { Component, DestroyRef, effect, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Chat } from '../core/chat';
import { Workspace } from '../core/workspace';
import { failure } from '../core/identity';
import { Conversation, Message } from '../core/models';
import { Icon, Empty } from '../shared/ui';

const suggestions = [
  'Organize my day based on my deadlines.',
  'Which overdue tasks should I prioritize?',
  'Help me break down a project into milestones.',
  'Suggest a plan for my goals this week.',
];

@Component({
  providers: [Chat],
  imports: [Icon, Empty, ReactiveFormsModule],
  templateUrl: './assistant.html',
  styles: `
    .chat {
      display: grid;
      grid-template-columns: minmax(160px, 24%) minmax(0, 1fr);
      gap: var(--gap);
      align-items: start;
    }
    .threads {
      max-height: 72dvh;
      overflow: auto;
    }
    .threads button {
      justify-content: start;
      text-align: left;
    }
    .conversation {
      min-height: 64dvh;
      max-height: calc(100dvh - 208px);
    }
    .messages {
      overflow: auto;
      flex: 1;
      overscroll-behavior: contain;
      padding: 4px 8px;
    }
    .messages article {
      padding: 14px 0;
    }
    .messages article + article {
      border-top: 1px solid var(--line);
    }
    .messages p {
      line-height: 1.75;
    }
    .proposal {
      background: var(--raised);
    }
    .composer {
      margin-top: auto;
      border-top: 1px solid var(--line);
      padding-top: 14px;
    }
    textarea {
      min-height: 72px;
      max-height: 24dvh;
    }
    @media (max-width: 760px) {
      .chat {
        grid-template-columns: 1fr;
      }
      .threads {
        max-height: 120px;
      }
      .conversation {
        max-height: none;
      }
      .messages {
        max-height: 60dvh;
        flex: auto;
      }
    }
  `,
})
export class Assistant {
  readonly w = inject(Workspace);
  private chat = inject(Chat);
  private destroy = inject(DestroyRef);
  private params = inject(ActivatedRoute).snapshot.queryParamMap;
  private controller?: AbortController;
  readonly suggestions = suggestions;
  readonly input = new FormControl('', { nonNullable: true });
  readonly threads = signal<Conversation[]>([]);
  readonly id = signal<string | null>(null);
  readonly messages = signal<Message[]>([]);
  readonly draft = signal('');
  readonly response = signal('');
  readonly loading = signal(false);
  readonly sending = signal(false);
  readonly confirming = signal('');
  readonly error = signal('');
  readonly notePending = signal(false);
  constructor() {
    this.destroy.onDestroy(() => this.controller?.abort());
    this.w.load('projects');
    const prompt = this.params.get('prompt'),
      noteId = this.params.get('note');
    if (prompt === 'day') this.input.setValue(suggestions[0]);
    if (prompt === 'task') this.input.setValue('Propose a task for me: ');
    if (noteId) {
      this.notePending.set(true);
      this.w.load('notes');
      effect(() => {
        if (!this.notePending() || !this.w.ready('notes')) return;
        const note = this.w.list('notes').find((n) => n.id === noteId);
        if (note) {
          const content = note.body
            .replace(/<[^>]*>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          const command = prompt === 'category' ? 'Suggest categories and tags for' : 'Summarize';
          this.input.setValue(`${command} this note: ${note.title}\n\n${content.slice(0, 3000)}`);
        } else this.error.set('This note is not available.');
        this.notePending.set(false);
      });
    }
    void this.history();
    const thread = this.params.get('thread');
    if (thread) void this.open(thread);
  }
  async history() {
    try {
      this.threads.set(await this.chat.history());
    } catch (error) {
      this.error.set(failure(error));
    }
  }
  async open(id: string | null) {
    if (this.sending() || this.loading() || this.confirming()) return;
    this.notePending.set(false);
    this.id.set(id);
    this.input.reset();
    this.messages.set([]);
    this.error.set('');
    if (!id) return;
    this.loading.set(true);
    try {
      this.messages.set(await this.chat.messages(id));
      this.scroll();
    } catch (error) {
      this.error.set(failure(error));
    } finally {
      this.loading.set(false);
    }
  }
  private scroll() {
    requestAnimationFrame(() => {
      const area = document.getElementById('thread');
      if (area && !this.destroy.destroyed) area.scrollTop = area.scrollHeight;
    });
  }
  async send() {
    const text = this.input.value.trim();
    if (!text || this.sending() || this.loading() || this.confirming() || !this.w.user()?.aiEnabled)
      return;
    this.error.set('');
    this.sending.set(true);
    this.draft.set(text);
    this.response.set('');
    this.input.reset();
    this.controller = new AbortController();
    try {
      for await (const e of this.chat.send(this.id(), text, this.controller.signal)) {
        if (e.kind === 'thread') this.id.set(e.id);
        if (e.kind === 'token') this.response.update((value) => value + e.text);
        this.scroll();
      }
      if (!this.id()) throw new Error('The server did not return a conversation.');
    } catch (error) {
      this.error.set(
        this.controller.signal.aborted
          ? 'Response stopped. Check history before retrying.'
          : failure(error),
      );
      if (!this.response()) this.input.setValue(text);
    } finally {
      if (!this.destroy.destroyed) {
        const id = this.id();
        if (id) {
          try {
            this.messages.set(await this.chat.messages(id));
          } catch (error) {
            this.error.set('Unable to refresh history. ' + failure(error));
          }
        }
        await this.history();
        this.sending.set(false);
        this.scroll();
      }
    }
  }
  stop() {
    this.controller?.abort();
  }
  async confirm(message: Message) {
    const id = this.id();
    if (!id || !message.proposal || message.confirmed || this.confirming()) return;
    this.confirming.set(message.id);
    this.error.set('');
    try {
      const task = await this.chat.confirm(message.id);
      this.messages.update((all) =>
        all.map((m) => (m.id === message.id ? { ...m, confirmed: true } : m)),
      );
      this.w.refresh('tasks');
      this.w.refreshLoaded('notifications', 'activity', 'projects');
      this.w.feedback.show(`Task created: ${task.title}`);
      this.messages.set(await this.chat.messages(id));
    } catch (error) {
      this.error.set(failure(error));
    } finally {
      this.confirming.set('');
    }
  }
}

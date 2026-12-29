import { HttpClient, HttpXsrfTokenExtractor } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Conversation, Message, Task } from './models';
import { Identity } from './identity';

export type ChatEvent = { kind: 'thread' | 'done'; id: string } | { kind: 'token'; text: string };

function decode(block: string): ChatEvent | null {
  const lines = block.split(/\r?\n/);
  const kind = lines
    .find((line) => line.startsWith('event:'))
    ?.slice(6)
    .trim();
  const data = lines
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trimStart())
    .join('\n');
  if (!kind || !data) return null;
  const parsed = JSON.parse(data);
  switch (kind) {
    case 'token':
      if (typeof parsed.text === 'string') return { kind, text: parsed.text };
      break;
    case 'thread':
    case 'done':
      if (typeof parsed.id === 'string') return { kind, id: parsed.id };
      break;
    case 'error':
      throw new Error(
        typeof parsed.detail === 'string'
          ? parsed.detail
          : 'The assistant could not finish this response.',
      );
  }
  return null;
}

export async function* events(stream: ReadableStream<Uint8Array>): AsyncGenerator<ChatEvent> {
  const reader = stream.getReader(),
    decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = done ? '' : blocks.pop()!;
      for (const block of blocks) {
        const event = decode(block);
        if (event) yield event;
        if (event?.kind === 'done') return;
      }
      if (done)
        throw new Error('The response ended early. Reopen the conversation to check its history.');
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

@Injectable()
export class Chat {
  private http = inject(HttpClient);
  private xsrf = inject(HttpXsrfTokenExtractor);
  private identity = inject(Identity);
  history() {
    return firstValueFrom(this.http.get<Conversation[]>('/api/ai/conversations'));
  }
  messages(id: string) {
    return firstValueFrom(
      this.http.get<Message[]>(`/api/ai/conversations/${encodeURIComponent(id)}`),
    );
  }
  confirm(id: string) {
    return firstValueFrom(
      this.http.post<Task>(`/api/ai/messages/${encodeURIComponent(id)}/confirm`, {}),
    );
  }
  async *send(conversationId: string | null, message: string, signal: AbortSignal) {
    await this.identity.prepare();
    const token = this.xsrf.getToken();
    if (!token) throw new Error('Your session needs refreshing. Reload NOVA before sending.');
    const response = await fetch('/api/ai/chat', {
      method: 'POST',
      credentials: 'same-origin',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream, application/json',
        'X-XSRF-TOKEN': token,
      },
      body: JSON.stringify({ conversationId, message }),
    });
    if (response.status === 401) this.identity.expire();
    if (!response.ok || !response.body) {
      const error = await response.json().catch(() => null);
      throw new Error(error?.detail ?? `Assistant unavailable (${response.status}).`);
    }
    yield* events(response.body);
  }
}

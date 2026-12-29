import { events } from './chat';

async function consume(payload: string) {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const byte of new TextEncoder().encode(payload)) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  });
  const frames = [];
  for await (const event of events(stream)) frames.push(event);
  return frames;
}
describe('Assistant streaming', () => {
  it('preserves UTF-8 across chunk and CRLF boundaries, ignoring keepalives', async () => {
    const frames = await consume(
      ':tick\r\n\r\nevent: thread\r\ndata: {"id":"thread"}\r\n\r\nevent: token\ndata: {"text":"🌅"}\n\nevent: done\ndata: {"id":"message"}\n\n',
    );
    expect(frames).toEqual([
      { kind: 'thread', id: 'thread' },
      { kind: 'token', text: '🌅' },
      { kind: 'done', id: 'message' },
    ]);
  });
  it('distinguishes explicit provider failures and interrupted responses from completion', async () => {
    await expect(consume('event: error\ndata: {"detail":"Quota exceeded"}\n\n')).rejects.toThrow(
      'Quota exceeded',
    );
    await expect(consume('event: thread\ndata: {"id":"thread"}\n\n')).rejects.toThrow(
      'ended early',
    );
  });
});

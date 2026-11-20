import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { Chat } from '@ai-sdk/vue'
import type { UIMessage, UIMessageChunk } from 'ai'
import { completeResponseStream } from './complete-response'
import { createChatResponseStream } from './response-stream'

for (const recover of [false, true]) {
  test(`STAGING TEST Vue chat displays one answer after early research progress${recover ? ' and recovery' : ''}`, async () => {
    const answer = 'STAGING TEST Divine care accompanies watchfulness. [care.txt:L10-16]'
    let saved: UIMessage[] = []
    const stream = createChatResponseStream({
      execute: ({ writer }) => {
        writer.write({ type: 'data-research', id: 'research', data: { stage: 'discover', message: 'Screening potential works' } })
        writer.write({ type: 'data-research', id: 'research', data: { stage: 'retrieve', message: 'Searching selected local files' } })
        writer.write({ type: 'data-research-selection', id: 'selection', data: { passes: [] } })
        const chunks: UIMessageChunk[] = [
          { type: 'start' },
          { type: 'text-start', id: 'answer' },
          { type: 'text-delta', id: 'answer', delta: recover ? 'Verified 11 passages from 6 selected texts' : answer },
          { type: 'text-end', id: 'answer' },
          { type: 'finish', finishReason: 'stop' },
        ]
        writer.merge(completeResponseStream({
          stream: new ReadableStream({ start(controller) {
            for (const chunk of chunks) controller.enqueue(chunk)
            controller.close()
          } }),
          finalAnswerOnly: true,
          recover: () => Promise.resolve(answer),
          onError: error => {
            throw error
          },
        }))
      },
      onFinish: ({ messages }) => {
        saved = messages
      },
    })
    const chunks: UIMessageChunk[] = []
    const observed = stream.pipeThrough(new TransformStream({ transform(chunk, controller) {
      chunks.push(chunk)
      controller.enqueue(chunk)
    } }))
    const chat = new Chat<UIMessage>({
      id: 'STAGING TEST client stream',
      messages: [{ id: 'STAGING TEST question', role: 'user', parts: [{ type: 'text', text: 'What do the texts say about divine care?' }] }],
      transport: { sendMessages: () => Promise.resolve(observed), reconnectToStream: () => Promise.resolve(null) },
    })
    await chat.regenerate()
    assert.equal(chat.status, 'ready')
    assert.equal(chunks[0]?.type, 'start')
    assert.equal(chunks.filter(chunk => chunk.type === 'start').length, 1)
    const assistants = chat.messages.filter(message => message.role === 'assistant')
    assert.equal(assistants.length, 1)
    assert.equal(assistants[0]?.id, saved[0]?.id)
    assert.equal(JSON.stringify(assistants[0]?.parts), JSON.stringify(saved[0]?.parts))
    assert.equal(assistants.flatMap(message => message.parts.filter(part => part.type === 'text').map(part => part.text)).join(''), answer)
  })
}

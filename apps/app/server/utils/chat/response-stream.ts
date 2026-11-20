import { createUIMessageStream } from 'ai'

/** Establish the assistant identity before progress can create a client message. */
export function createChatResponseStream({ execute, ...options }: Parameters<typeof createUIMessageStream>[0]) {
  const messageId = crypto.randomUUID()
  return createUIMessageStream({
    ...options,
    generateId: () => messageId,
    execute: async ({ writer }) => {
      writer.write({ type: 'start', messageId })
      await execute({ writer: {
        ...writer,
        merge: stream => writer.merge(stream.pipeThrough(new TransformStream({
          transform(chunk, controller) {
            if (chunk.type === 'start') {
              if (chunk.messageMetadata !== undefined && chunk.messageMetadata !== null) controller.enqueue({ type: 'message-metadata', messageMetadata: chunk.messageMetadata })
              return
            }
            controller.enqueue(chunk)
          },
        }))),
      } })
    },
  })
}

import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'

/** Ask a question on the terminal; `hidden` mutes the echoed characters (passwords). */
export function ask(question: string, hidden = false): Promise<string> {
  let muted = false
  const output = new Writable({
    write(chunk: Buffer, _enc, cb) {
      if (!muted) process.stdout.write(chunk)
      cb()
    },
  })
  const rl = createInterface({ input: process.stdin, output, terminal: true })
  return new Promise((resolve) => {
    process.stdout.write(question)
    muted = hidden
    rl.question('', (answer) => {
      muted = false
      rl.close()
      if (hidden) process.stdout.write('\n')
      resolve(answer)
    })
  })
}

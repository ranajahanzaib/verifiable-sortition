import { createServer } from 'node:net'

const requested = process.argv[2] ? Number(process.argv[2]) : 0
if (!Number.isInteger(requested) || requested < 0 || requested > 65535) throw Error('Invalid port')
const server = createServer()
server.on('error', (error) => {
  console.error(error.message)
  process.exitCode = 1
})
server.listen(requested, '127.0.0.1', () => {
  process.stdout.write(String(server.address().port) + '\n')
  server.close()
})

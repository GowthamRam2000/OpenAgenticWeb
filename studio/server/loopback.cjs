// Pin TCP listeners even when an entry point accepts PORT but ignores HOST.
const { Server } = require('node:net')
const listen = Server.prototype.listen
Server.prototype.listen = function (...args) {
  const cb = typeof args.at(-1) === 'function' ? args.pop() : undefined
  const options = typeof args[0] === 'object' ? args[0] : { port: args[0] }
  if (
    Number(options.port) !== Number(process.env.PORT) ||
    options.path ||
    options.fd != null
  )
    throw Error('Unexpected listener')
  return listen.call(
    this,
    { ...options, host: '127.0.0.1' },
    ...(cb ? [cb] : []),
  )
}

export async function connectCdp(webSocketUrl, { timeoutMs = 10000 } = {}) {
  const socket = new WebSocket(webSocketUrl)
  const pending = new Map()
  const listeners = new Set()
  let nextId = 1

  const opened = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('连接 Chrome DevTools 超时')), timeoutMs)
    socket.addEventListener('open', () => {
      clearTimeout(timer)
      resolve()
    }, { once: true })
    socket.addEventListener('error', () => {
      clearTimeout(timer)
      reject(new Error('无法连接 Chrome DevTools'))
    }, { once: true })
  })

  socket.addEventListener('message', (event) => {
    const payload = JSON.parse(typeof event.data === 'string' ? event.data : Buffer.from(event.data).toString())
    if (payload.id) {
      const request = pending.get(payload.id)
      if (!request) return
      pending.delete(payload.id)
      clearTimeout(request.timer)
      if (payload.error) request.reject(new Error(`${request.method}: ${payload.error.message}`))
      else request.resolve(payload.result)
      return
    }
    listeners.forEach((listener) => listener(payload))
  })

  socket.addEventListener('close', () => {
    pending.forEach((request) => {
      clearTimeout(request.timer)
      request.reject(new Error(`Chrome DevTools 已断开：${request.method}`))
    })
    pending.clear()
  })

  await opened

  return {
    close() {
      socket.close()
    },
    onMessage(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    send(method, params = {}, sessionId) {
      const id = nextId
      nextId += 1
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id)
          reject(new Error(`${method}: 等待响应超时`))
        }, timeoutMs)
        pending.set(id, { method, reject, resolve, timer })
        socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }))
      })
    },
  }
}

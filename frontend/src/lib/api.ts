export async function* streamAgent(url: string, body?: object): AsyncGenerator<any> {
  const res = await fetch(url, {
    method: body ? 'POST' : 'GET',
    credentials: 'include',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })

  if (!res.ok || !res.body) throw new Error('Stream failed')

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const parts = buffer.split('\n\n')
    buffer = parts.pop() ?? ''
    for (const part of parts) {
      if (part.startsWith('data: ')) {
        try { yield JSON.parse(part.slice(6)) } catch { /* skip */ }
      }
    }
  }
}

export async function connectDemo(): Promise<string> {
  const res = await fetch('/auth/intacct/demo', { credentials: 'include' })
  const data = await res.json()
  return data.org_id
}

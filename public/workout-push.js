self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))
self.addEventListener('push', event => {
  let payload = {}
  try { payload = event.data?.json() || {} } catch { /* Always show a visible notification. */ }
  event.waitUntil(self.registration.showNotification(payload.title || 'Homebase', {
    body: payload.body || 'Open Homebase to see your workout.',
    tag: payload.date ? `homebase-workout-${payload.date}` : 'homebase-workout-test',
    data: { date: payload.date, owner: payload.owner }
  }))
})
self.addEventListener('notificationclick', event => {
  event.notification.close()
  const data = event.notification.data || {}
  const params = new URLSearchParams()
  if (/^\d{4}-\d{2}-\d{2}$/.test(data.date || '') && data.owner) {
    params.set('workout', data.date)
    params.set('owner', data.owner)
  }
  const url = new URL('/' + (params.size ? '?' + params.toString() : '') + '#/training/train', self.location.origin).href
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const existing = windows.find(client => new URL(client.url).origin === self.location.origin)
    if (existing) {
      // Let an open app retain any edits while handling the notification.
      existing.postMessage({ type: 'homebase-workout', ...data })
      return existing.focus()
    }
    return self.clients.openWindow(url)
  })())
})

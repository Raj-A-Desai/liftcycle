import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { plannedName } from '../supabase/functions/workout-reminders/plan.ts'

function state() {
  return { activeCycleId: 'cycle', cycles: [{ id: 'cycle', startDate: '2026-12-01', weeks: 2, days: ['', '', 'push', '', 'pull', '', ''], splits: [{ id: 'push', name: 'Push' }, { id: 'pull', name: 'Pull' }] }], history: [] }
}
test('reminders follow actual weekdays, cycle limits, moves, and completed or skipped sessions', () => {
  const data = state()
  assert.equal(plannedName(data, '2026-12-01'), 'Push')
  assert.equal(plannedName(data, '2026-12-02'), undefined)
  assert.equal(plannedName(data, '2026-12-03'), 'Pull')
  assert.equal(plannedName(data, '2026-12-15'), null)
  assert.equal(plannedName(data, '2026-11-26'), null)
  data.trainingMoves = [{ fromDate: '2026-12-01', date: '2026-12-02', splitId: 'push', cycleId: 'cycle' }]
  assert.equal(plannedName(data, '2026-12-01'), null)
  assert.equal(plannedName(data, '2026-12-02'), 'Push')
  for (const status of [undefined, 'completed', 'skipped']) {
    data.history = [{ date: '2026-12-02', status }]
    assert.equal(plannedName(data, '2026-12-02'), null)
  }
  data.history = [{ date: '2026-12-02', kind: 'freeform' }]
  assert.equal(plannedName(data, '2026-12-02'), 'Push')
})

test('notification clicks preserve date and account and reuse an existing app', async () => {
  const listeners = {}
  let shown, opened, posted, focused = false, existing = null
  const self = {
    location: { origin: 'https://homebase.example' },
    addEventListener: (name, callback) => { listeners[name] = callback },
    registration: { showNotification: async (title, options) => { shown = { title, ...options } } },
    clients: { matchAll: async () => existing ? [existing] : [], openWindow: async url => { opened = url } }
  }
  runInNewContext(readFileSync(new URL('../public/workout-push.js', import.meta.url), 'utf8'), { self, URL, URLSearchParams })
  let pending
  const waitUntil = promise => { pending = promise }
  const data = { title: 'Push workout', date: '2026-12-01', owner: 'account' }
  listeners.push({ data: { json: () => data }, waitUntil })
  await pending
  assert.equal(shown.tag, 'homebase-workout-2026-12-01')
  const event = { notification: { data: shown.data, close() {} }, waitUntil }
  listeners.notificationclick(event)
  await pending
  assert.equal(new URL(opened).searchParams.get('workout'), '2026-12-01')
  assert.equal(new URL(opened).searchParams.get('owner'), 'account')
  existing = { url: 'https://homebase.example/#/today', postMessage: value => { posted = value }, focus: async () => { focused = true } }
  listeners.notificationclick(event)
  await pending
  assert.equal(posted.date, '2026-12-01')
  assert.equal(focused, true)
})

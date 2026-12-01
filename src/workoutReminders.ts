import { supabase } from './supabase'

interface ReminderResponse { key?: string; enabled?: boolean; time?: string; sent?: boolean; error?: string }
export async function reminderRequest(body: Record<string, unknown>): Promise<ReminderResponse> {
  const { data, error } = await supabase.functions.invoke('workout-reminders', { body })
  if (error || data?.error) throw new Error(data?.error || 'Could not connect to reminders. Check your connection and try again.')
  return data
}

export function reminderRegistration() {
  return navigator.serviceWorker.register('/workout-push.js', { scope: '/' })
}

export async function currentSubscription() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null
  return (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription() ?? null
}

export function applicationKey(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4)
  return Uint8Array.from(atob(padded), char => char.charCodeAt(0))
}

export async function removeReminders() {
  const subscription = await currentSubscription()
  if (!subscription) return
  await reminderRequest({ action: 'remove', endpoint: subscription.endpoint })
  await subscription.unsubscribe()
}

import { supabase } from './supabase'

export const originalHomebase = 'https://homebase-radesais-projects.vercel.app'
export const publicHomebase = 'https://homebase-six-eta.vercel.app'

export function accountLinkOrigin(origin = window.location.origin) {
  // Vercel protects the team alias even when the public production site is open.
  return origin === originalHomebase ? publicHomebase : origin
}

export function captureDeviceLink() {
  const fragment = new URLSearchParams(location.hash.slice(1))
  const ticket = fragment.get('homebase-device')
  if (!ticket) return
  sessionStorage.setItem('homebase-device-invite', ticket)
  const page = fragment.get('page')
  const path = page === 'train' || page === 'history' ? '#/training/'+page : '#/rhythm'
  history.replaceState(history.state, '', location.pathname + location.search + path)
}

export async function openDeviceLink() {
  const ticket = sessionStorage.getItem('homebase-device-invite')
  if (!ticket) return
  const {error} = await supabase.auth.verifyOtp({ type:'email', token_hash:ticket })
  if (error) throw new Error('Could not open this device link. Check your connection or get a fresh link from your other device.')
  sessionStorage.removeItem('homebase-device-invite')
}

export async function otherDeviceLink() {
  const {data} = await supabase.auth.getSession()
  if (!data.session) throw Error('Open this option on your synced device.')
  const response = await fetch('/api/device-link', {method:'POST', headers:{Authorization:'Bearer '+data.session.access_token}})
  if (!response.ok) throw Error('Could not create a device link. Please try again.')
  const {ticket} = await response.json()
  return accountLinkOrigin() + '/#homebase-device=' + encodeURIComponent(ticket)
}

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useLiftStore } from '../store'
import { applicationKey, currentSubscription, reminderRegistration, reminderRequest, removeReminders } from '../workoutReminders'

const store = useLiftStore()
const time = ref('18:00')
const enabled = ref(false)
const busy = ref(false)
const ready = ref(false)
const message = ref('')
const failure = ref('')
const permission = ref('Notification' in window ? Notification.permission : 'default')
const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const installed = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone
const needsInstall = ios && !installed
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
const canEnable = computed(() => supported && !needsInstall && !!store.userId && ready.value && !busy.value)

async function refresh() {
  ready.value = false
  enabled.value = false
  if (!supported || needsInstall || !store.userId) return
  const owner = store.userId
  try {
    await reminderRegistration()
    const subscription = await currentSubscription()
    const status = subscription ? await reminderRequest({ action: 'status', endpoint: subscription.endpoint }) : null
    if (owner !== store.userId) return
    enabled.value = !!status?.enabled
    time.value = status?.time || time.value
    failure.value = ''
    ready.value = true
  } catch (error) { failure.value = (error as Error).message }
}

async function save() {
  busy.value = true
  failure.value = ''
  message.value = ''
  try {
    // iOS requires the permission prompt directly inside the button gesture.
    permission.value = await Notification.requestPermission()
    if (permission.value !== 'granted') throw new Error('Allow notifications in your iPhone notification settings, then try again.')
    const { key } = await reminderRequest({ action: 'key' })
    if (!key) throw new Error('Reminders are unavailable. Please try again.')
    await reminderRegistration()
    const registration = await navigator.serviceWorker.ready
    const subscription = await registration.pushManager.getSubscription() || await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: applicationKey(key) })
    await reminderRequest({ action: 'save', endpoint: subscription.endpoint, subscription: subscription.toJSON(), time: time.value, zone })
    enabled.value = true
    message.value = 'Reminder saved for this device.'
  } catch (error) { failure.value = (error as Error).message }
  finally { busy.value = false }
}

async function test() {
  busy.value = true
  failure.value = ''
  message.value = ''
  try {
    const subscription = await currentSubscription()
    if (!subscription) throw new Error('Enable reminders again to reconnect this device.')
    const result = await reminderRequest({ action: 'test', endpoint: subscription.endpoint })
    if (!result.sent) throw new Error('This subscription expired. Enable reminders again.')
    message.value = 'Test sent. Check your notifications and tap the Homebase alert.'
  } catch (error) { failure.value = (error as Error).message }
  finally { busy.value = false }
}

async function disable() {
  busy.value = true
  failure.value = ''
  try {
    await removeReminders()
    enabled.value = false
    message.value = 'Reminders turned off on this device.'
  } catch (error) { failure.value = (error as Error).message }
  finally { busy.value = false }
}
onMounted(refresh)
watch(() => store.userId, refresh)
</script>

<template>
  <details class="workout-reminders">
    <summary>Workout reminders <span>{{ enabled ? 'On for this device' : 'Set up' }}</span></summary>
    <p v-if="needsInstall">On your iPhone, open Homebase in Safari, tap Share → Add to Home Screen, then open Homebase from its icon.</p>
    <p v-else-if="!supported">Open Homebase in a browser that supports push notifications.</p>
    <p v-else-if="!store.userId">{{ store.authReady ? 'Open your private Homebase link once on this device to enable reminders for your plan.' : 'Connecting to your workout plan…' }}</p>
    <form v-else @submit.prevent="save">
      <p>One reminder on days with a planned workout. Completed and skipped sessions are excluded using your latest synced plan.</p>
      <label>Reminder time <input v-model="time" type="time" required :disabled="busy" /></label>
      <p class="reminder-note">{{ zone }} · Checked every 10 minutes. Delivery can follow your chosen time by about 10 minutes.</p>
      <div class="reminder-actions">
        <button type="submit" :disabled="!canEnable">{{ busy ? 'Working…' : enabled ? 'Save time' : 'Enable reminders' }}</button>
        <button v-if="enabled" type="button" class="ghost" :disabled="busy" @click="test">Send test</button>
        <button v-if="enabled" type="button" class="ghost" :disabled="busy" @click="disable">Turn off</button>
        <button v-if="!ready && failure" type="button" class="ghost" :disabled="busy" @click="refresh">Retry connection</button>
      </div>
    </form>
    <p v-if="message" role="status">{{ message }}</p>
    <p v-if="failure" role="alert">{{ failure }}</p>
  </details>
</template>

<style scoped>
.workout-reminders { margin: 16px 0; padding: 16px 20px; border: 1px solid var(--border, #51455c); border-radius: 18px; }
summary { cursor: pointer; font-weight: 600; }
summary span { margin-left: 12px; font-size: .85rem; font-weight: 400; opacity: .75; }
p { line-height: 1.5; max-width: 65ch; }
label { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
input { width: auto; min-height: 44px; }
.reminder-note { font-size: .85rem; opacity: .8; }
.reminder-actions { display: flex; flex-wrap: wrap; gap: 10px; }
button { min-height: 44px; }
[role=alert] { color: #ffb5ac; }
</style>

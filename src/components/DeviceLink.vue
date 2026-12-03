<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { otherDeviceLink } from '../deviceAccess'
import { useLiftStore } from '../store'
const store = useLiftStore()
const email = ref('')
async function recover() {
  busy.value = true
  try { await store.signIn(email.value.trim()); message.value = 'Check your email for a one-time link to your saved Homebase.' }
  catch { message.value = 'Could not send a recovery link. Try again later.' }
  finally { busy.value = false }
}
const busy = ref(false), message = ref(''), link = ref('')
const field = ref<HTMLInputElement | null>(null)
async function share() {
  busy.value = true
  message.value = ''; link.value = ''
  try {
    const url = await otherDeviceLink()
    try {
      await navigator.clipboard.writeText(url)
      message.value = 'Private link copied. Open it on your other device before it expires.'
    } catch {
      link.value = url
      message.value = 'Copy this private link and open it on your other device before it expires.'
      await nextTick(); field.value?.select()
    }
  } catch (error) { message.value = (error as Error).message }
  finally { busy.value = false }
}
</script>
<template>
  <div class="device-link-control">
    <details v-if="!store.userId"><summary>Recover saved data</summary><form @submit.prevent="recover"><label>Homebase email<input type="email" v-model="email" required autocomplete="email" /></label><button class="ghost" :disabled="busy">Send recovery link</button></form></details>
    <button v-else type="button" class="ghost small" :disabled="busy" @click="share">{{ busy ? 'Creating link…' : 'Link another device' }}</button>
    <span v-if="message" role="status">{{ message }}</span>
    <input v-if="link" ref="field" aria-label="One-time device link" readonly :value="link" @focus="field?.select()" />
  </div>
</template>
<style scoped>
.device-link-control { display: grid; align-items: center; justify-items: start; gap: .4rem; max-width: 22rem; }
.device-link-control span { font-size: .9rem; color: var(--text-muted); }
.device-link-control input { min-width: 0; width: 100%; font-size: 1rem; }
</style>

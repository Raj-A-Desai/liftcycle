<script setup lang="ts">
import { formatDate } from '../rhythm'
import type { Goal } from '../rhythm'

defineProps<{ goal: Goal & { index: number }; position?: number; last?: boolean }>()
const emit = defineEmits<{
  update: [index: number, change: Partial<Pick<Goal, 'text' | 'done'>>]
  editing: [index: number | null]
  move: [index: number, direction: -1 | 1]
  remove: [index: number]
}>()
</script>

<template>
  <div class="rhythm-goal" :class="{ done: goal.done }">
    <div v-if="position" class="goal-priority">
      <span class="goal-index">{{ String(position).padStart(2, '0') }}</span>
      <div class="goal-order-controls">
        <button type="button" :disabled="position === 1" :aria-label="'Move weekly goal ' + position + ' up'"
          title="Move up" @click="emit('move', goal.index, -1)">↑</button>
        <button type="button" :disabled="last" :aria-label="'Move weekly goal ' + position + ' down'"
          title="Move down" @click="emit('move', goal.index, 1)">↓</button>
      </div>
    </div>
    <div class="goal-copy">
      <textarea :value="goal.text" :aria-label="position ? 'Weekly goal ' + position : 'Completed weekly goal'"
        rows="2" maxlength="4000" @focus="emit('editing', goal.index)" @blur="emit('editing', null)"
        @input="emit('update', goal.index, { text: ($event.target as HTMLTextAreaElement).value })"></textarea>
      <small v-if="goal.carriedFrom" class="goal-origin">From {{ formatDate(goal.carriedFrom, { month: 'short', day: 'numeric' }) }}</small>
    </div>
    <button type="button" :class="goal.done ? 'text-btn' : 'rhythm-check'" :disabled="!goal.text.trim()"
      :aria-label="(goal.done ? 'Reopen ' : 'Complete ') + goal.text"
      @click="emit('update', goal.index, { done: !goal.done })">{{ goal.done ? 'Reopen' : '' }}</button>
    <button type="button" class="goal-delete" :aria-label="'Delete ' + goal.text" title="Delete goal"
      @click="emit('remove', goal.index)">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6m4-6v6"/></svg>
    </button>
  </div>
</template>

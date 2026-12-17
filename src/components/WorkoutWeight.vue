<script setup lang="ts">
const weight = defineModel<number>({ required: true })
const props = defineProps<{ label: string; step: number; unit: string; disabled: boolean; readOnly: boolean }>()

function adjust(direction: -1 | 1) {
  if (props.disabled || props.readOnly) return
  const current = Number(weight.value) || 0
  weight.value = Math.max(0, Number((current + direction * props.step).toFixed(10)))
}

function update(event: Event) {
  const input = event.target as HTMLInputElement
  if (Number.isFinite(input.valueAsNumber) && input.valueAsNumber >= 0) weight.value = input.valueAsNumber
}

function restore(event: FocusEvent) {
  const input = event.target as HTMLInputElement
  if (!Number.isFinite(input.valueAsNumber) || input.valueAsNumber < 0) input.value = String(weight.value ?? 0)
}
</script>

<template>
  <div class="weight-stepper" :class="{'weight-stepper-readonly':readOnly}">
    <button v-if="!readOnly" type="button" :disabled="disabled" :aria-label="`Decrease ${label} by ${step} ${unit}`" @click="adjust(-1)">−</button>
    <input :value="weight" :aria-label="label" type="number" min="0" step="any" inputmode="decimal" :disabled="disabled || readOnly"
      @input="update" @focus="($event.target as HTMLInputElement).select()" @blur="restore" @keydown.up.prevent="adjust(1)" @keydown.down.prevent="adjust(-1)" />
    <button v-if="!readOnly" type="button" :disabled="disabled" :aria-label="`Increase ${label} by ${step} ${unit}`" @click="adjust(1)">+</button>
  </div>
</template>

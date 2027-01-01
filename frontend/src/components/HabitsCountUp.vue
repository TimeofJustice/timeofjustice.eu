<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";

/** A number that runs up to itself once, when it comes onto the screen. */
interface HabitsCountUpProps {
  value: number;
  format: (value: number) => string;
  still?: boolean;
}

const { value, format, still = false } = defineProps<HabitsCountUpProps>();

const DURATION = 1100;

const shown = ref(still ? value : 0);

let frame = 0;

onMounted(() => {
  if (still) return;

  const began = performance.now();

  const tick = (now: number) => {
    const progress = Math.min(1, Math.max(0, now - began) / DURATION);

    // Quick at first and slow at the end, where it is being read.
    shown.value =
      progress === 1 ? value : Math.round(value * (1 - (1 - progress) ** 4));

    if (progress < 1) frame = requestAnimationFrame(tick);
  };

  frame = requestAnimationFrame(tick);
});

onBeforeUnmount(() => cancelAnimationFrame(frame));
</script>

<template>
  <!-- The running number is for the eye. Read aloud, it is simply the number. -->
  <span>
    <span class="sr-only">{{ format(value) }}</span>
    <span aria-hidden="true">{{ format(shown) }}</span>
  </span>
</template>

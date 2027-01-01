<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import {
  formatNumber,
  goalLabel,
  isMet,
  isOver,
  roundValue,
  targetMessage,
  type HabitReading,
} from "@composables/habits";
import type { Habit } from "@/types/Habit.ts";

interface HabitsQuickRowProps {
  habit: Habit;
  /** What is logged for the day this row stands for. */
  value: number;
  /** The last reading of a measurement, for a day that has none yet. */
  last?: HabitReading | null;
}

const { habit, value, last = null } = defineProps<HabitsQuickRowProps>();

const emit = defineEmits<{ update: [value: number]; open: [] }>();

const i18n = useI18n();

const format = (number: number) => formatNumber(number, i18n.locale.value);

const percentage = computed(() =>
  habit.goal > 0 ? Math.min(100, Math.round((value / habit.goal) * 100)) : 0,
);

const reached = computed(() => isMet(value, habit.goal, habit.goalMax));

/** Full, but past the top of the zone: not a success and not a near miss. */
const over = computed(() => isOver(value, habit.goalMax));

/** One number, or the two ends of the zone. */
const goalText = computed(() => goalLabel(habit, i18n.locale.value));

const isMeasure = computed(() => habit.kind === "measure");

/**
 * The reading today could simply repeat: a measurement that has not been taken
 * yet today, but has been before.
 */
const repeatable = computed(() =>
  isMeasure.value && value <= 0 ? last : null,
);

/**
 * What the buttons step from. A weight is not counted up from nothing, so the
 * first tap of the day starts at the last reading.
 */
const base = computed(() => repeatable.value?.value ?? value);

const withUnit = (number: number) => `${format(number)} ${habit.unit}`.trim();

/** The distance to the target, or what was last read while today has nothing. */
const hint = computed(() => {
  if (repeatable.value) {
    return i18n.t("habits.day.last", {
      value: withUnit(repeatable.value.value),
    });
  }

  const { key, params } = targetMessage(habit, value, i18n.locale.value);

  return i18n.t(key, params);
});
</script>

<template>
  <div class="flex min-w-0 flex-col gap-1.5">
    <div class="flex items-center gap-2">
      <span
        class="size-3 shrink-0 rounded-full"
        :style="{ backgroundColor: habit.color }"
      />

      <button
        type="button"
        class="min-w-0 grow cursor-pointer truncate text-left"
        @click="emit('open')"
      >
        {{ habit.name }}
      </button>

      <!-- A measurement is not a fraction of anything: showing "82,4 / 75" would
           read as four-fifths of a goal rather than as five kilos to go. -->
      <span
        v-if="isMeasure"
        class="shrink-0 text-sm whitespace-nowrap text-accent"
      >
        <span :class="value > 0 && 'text-light'">
          {{ value > 0 ? format(value) : "—" }}
        </span>
        {{ habit.unit }}
      </span>

      <span v-else class="shrink-0 text-sm whitespace-nowrap text-accent">
        <iconify-icon
          v-if="reached"
          icon="fa6-solid:check"
          class="mr-1 align-[-0.1em] text-success-bright"
        />
        <span
          :class="
            over ? 'text-warning' : reached ? 'text-success-bright' : undefined
          "
        >
          {{ format(value) }}
        </span>
        / {{ goalText }} {{ habit.unit }}
      </span>
    </div>

    <div class="flex items-center gap-2">
      <!-- No bar for a measurement, because there is no meter to fill. How far
           it is from the target sits there instead, which is what is kept. -->
      <span
        v-if="isMeasure"
        class="line-clamp-2 min-w-0 grow text-sm leading-tight text-accent"
      >
        {{ hint }}
      </span>

      <UiProgress v-else class="h-2 grow">
        <!-- In the habit's own colour, like its squares below. Except once the
             zone has been overshot: the bar is full either way, so the colour
             is what tells the two apart. -->
        <UiProgressBar
          :value="percentage"
          :variant="over ? 'warning' : undefined"
          :style="over ? undefined : { backgroundColor: habit.color }"
        />
      </UiProgress>

      <!-- First in the row, so that it goes without moving the others. -->
      <UiButton
        v-if="repeatable"
        variant="secondary"
        size="sm"
        square
        :title="
          $t('habits.day.repeat_value', { value: withUnit(repeatable.value) })
        "
        @click="emit('update', repeatable.value)"
      >
        <iconify-icon icon="fa6-solid:equals" />
      </UiButton>

      <!-- One tap is a whole step: this is the fastest way to log a day. -->
      <UiButton
        variant="secondary"
        size="sm"
        square
        :disabled="base <= 0"
        :title="$t('habits.day.subtract', { step: format(habit.step) })"
        @click="emit('update', Math.max(0, roundValue(base - habit.step)))"
      >
        <iconify-icon icon="fa6-solid:minus" />
      </UiButton>

      <UiButton
        variant="success"
        size="sm"
        square
        :title="$t('habits.day.add', { step: format(habit.step) })"
        @click="emit('update', roundValue(base + habit.step))"
      >
        <iconify-icon icon="fa6-solid:plus" />
      </UiButton>

      <UiButton
        variant="tertiary"
        size="sm"
        square
        :title="$t('habits.day.exact_value')"
        @click="emit('open')"
      >
        <iconify-icon icon="fa6-solid:pen" />
      </UiButton>
    </div>
  </div>
</template>

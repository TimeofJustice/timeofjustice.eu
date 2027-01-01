<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { fromIsoDate, shiftDay } from "@composables/calendar";
import { goalOn, isMet, levelColor, mondayOf } from "@composables/habits";
import type { Habit } from "@/types/Habit.ts";

interface HabitsWeekStripProps {
  habit: Habit;
  /** The picked day, as "YYYY-MM-DD". The strip shows the week around it. */
  date: string;
  /** "YYYY-MM-DD" -> value, for at least the days of that week. */
  values: Record<string, number>;
  firstDate: string;
  /** Today. Nothing past it can be picked. */
  lastDate: string;
}

const { habit, date, values, firstDate, lastDate } =
  defineProps<HabitsWeekStripProps>();

const emit = defineEmits<{ navigate: [date: string] }>();

const i18n = useI18n();

const monday = computed(() => mondayOf(date));

const heading = computed(() =>
  fromIsoDate(date).toLocaleDateString(i18n.locale.value, {
    month: "long",
    year: "numeric",
  }),
);

/**
 * The mark under a day that has something logged. Full once the goal was met,
 * faint while it was only begun; a reading is there or it is not.
 */
const markOf = (day: string) => {
  const value = values[day] ?? 0;

  if (value <= 0) return null;
  if (habit.kind === "measure") return habit.color;

  const { goal, goalMax } = goalOn(habit, day);

  return isMet(value, goal, goalMax) ? habit.color : levelColor(habit.color, 2);
};

const days = computed(() =>
  Array.from({ length: 7 }, (_, index) => {
    const day = shiftDay(monday.value, index);
    const mark = markOf(day);
    const name = fromIsoDate(day).toLocaleDateString(i18n.locale.value, {
      dateStyle: "full",
    });

    return {
      day,
      mark,
      weekday: i18n.t(`habits.weekdays.${index}`),
      number: Number(day.slice(8)),
      title: mark ? `${name}, ${i18n.t("habits.day.logged")}` : name,
      picked: day === date,
      disabled: day < firstDate || day > lastDate,
    };
  }),
);

const hasPrevious = computed(() => monday.value > firstDate);
const hasNext = computed(() => shiftDay(monday.value, 6) < lastDate);

/** The same weekday a week on, or as close to it as there are days. */
const turn = (direction: number) => {
  const next = shiftDay(date, direction * 7);

  if (next < firstDate) emit("navigate", firstDate);
  else emit("navigate", next > lastDate ? lastDate : next);
};
</script>

<template>
  <div class="flex flex-col gap-1">
    <div class="flex items-center gap-1">
      <UiButton
        variant="tertiary"
        square
        :disabled="!hasPrevious"
        :title="$t('habits.day.previous_week')"
        @click="turn(-1)"
      >
        <iconify-icon icon="fa6-solid:chevron-left" />
      </UiButton>

      <!-- The whole calendar, for a day that is further off than an arrow. -->
      <UiDatePicker
        class="min-w-0 grow"
        plain
        :model-value="date"
        :min="firstDate"
        :max="lastDate"
        :today="lastDate"
        :label="$t('habits.day.pick')"
        @update:model-value="$event && emit('navigate', $event)"
      >
        {{ heading }}
      </UiDatePicker>

      <UiButton
        variant="tertiary"
        square
        :disabled="!hasNext"
        :title="$t('habits.day.next_week')"
        @click="turn(1)"
      >
        <iconify-icon icon="fa6-solid:chevron-right" />
      </UiButton>
    </div>

    <div class="grid grid-cols-7 gap-0.5">
      <button
        v-for="entry in days"
        :key="entry.day"
        type="button"
        class="flex cursor-pointer flex-col items-center rounded-md pt-1 pb-1.5 transition-colors duration-100 focus-visible:shadow-[0_0_0_0.2rem_var(--color-focus-ring)] focus-visible:outline-none disabled:cursor-default disabled:opacity-30"
        :class="[
          entry.picked ? 'bg-success text-white' : 'enabled:hover:bg-light/10',
          entry.day === lastDate &&
            !entry.picked &&
            'ring-1 ring-light/40 ring-inset',
        ]"
        :disabled="entry.disabled"
        :aria-label="entry.title"
        :aria-pressed="entry.picked"
        :aria-current="entry.day === lastDate ? 'date' : undefined"
        @click="emit('navigate', entry.day)"
      >
        <span
          class="text-xs"
          :class="entry.picked ? 'text-white/80' : 'text-accent'"
        >
          {{ entry.weekday }}
        </span>
        <span class="leading-snug font-semibold tabular-nums">
          {{ entry.number }}
        </span>

        <!-- Always there, so a day does not grow when it is logged. White on
             the picked one, where a green habit would vanish. -->
        <span
          class="mt-0.5 size-1.5 rounded-full"
          :class="entry.picked && entry.mark && 'bg-white'"
          :style="
            entry.mark && !entry.picked
              ? { backgroundColor: entry.mark }
              : undefined
          "
        />
      </button>
    </div>
  </div>
</template>

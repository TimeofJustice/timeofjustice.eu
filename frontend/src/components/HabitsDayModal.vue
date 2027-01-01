<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { fromIsoDate } from "@composables/calendar";
import {
  formatNumber,
  goalLabel,
  isMet,
  isOver,
  parseDecimal,
  roundValue,
  targetMessage,
  type HabitReading,
} from "@composables/habits";
import HabitsWeekStrip from "@components/HabitsWeekStrip.vue";
import type { Habit } from "@/types/Habit.ts";

interface HabitsDayModalProps {
  habit: Habit | null;
  /** The day being edited, as "YYYY-MM-DD". */
  date: string | null;
  /** Currently logged value, kept in sync with the page's optimistic state. */
  value: number;
  /** Everything known to be logged around that day, to mark it in the week. */
  values: Record<string, number>;
  /**
   * What to offer on a day that has nothing logged: the reading in force
   * around it. Only measurements have one; a missed daily goal is a zero.
   */
  suggestion?: HabitReading | null;
  /** Whether this day falls on one of the habit's days off. Goals only. */
  rest: boolean;
  /** The days that may be picked, so the past stays reachable and the future does not. */
  firstDate: string;
  lastDate: string;
}

const {
  habit,
  date,
  value,
  values,
  suggestion = null,
  rest,
  firstDate,
  lastDate,
} = defineProps<HabitsDayModalProps>();

const show = defineModel<boolean>({ default: false });

const emit = defineEmits<{
  update: [value: number];
  navigate: [date: string];
}>();

const i18n = useI18n();

const isMeasure = computed(() => habit?.kind === "measure");

/** Thousands separators make a step count readable at a glance. */
const format = (number: number) => formatNumber(number, i18n.locale.value);

/** A number as it is typed: the reader's own comma, and nothing to group it. */
const typeable = (number: number) =>
  number.toLocaleString(i18n.locale.value, {
    maximumFractionDigits: 2,
    useGrouping: false,
  });

/**
 * What the field starts on. A day with nothing logged offers the reading in
 * force around it, so correcting a gap in the past means nudging a real number
 * rather than typing one from scratch.
 */
const startingPoint = () => {
  if (value > 0) return typeable(value);
  if (suggestion) return typeable(suggestion.value);

  return isMeasure.value ? "" : "0";
};

/**
 * The number on screen, which is also the field it is typed into. Held as text,
 * not as a number, so a half-typed "7," survives long enough to become "7,5".
 */
const draft = ref(startingPoint());

/** Whether it was typed in since the last save. An offer alone is never saved. */
const typed = ref(false);

const reset = () => {
  draft.value = startingPoint();
  typed.value = false;
};

watch(
  [() => value, () => date, () => habit?.id, () => suggestion?.value],
  reset,
);

const parsed = computed(() => parseDecimal(draft.value));

const unreadable = computed(() => typed.value && Number.isNaN(parsed.value));

/** What the field says right now, saved or not. Everything here follows it. */
const current = computed(() =>
  Number.isNaN(parsed.value) ? 0 : Math.max(0, roundValue(parsed.value)),
);

/** Nothing logged, nothing typed: the number is only what it was last time. */
const offering = computed(() => value <= 0 && !typed.value && !!suggestion);

const percentage = computed(() =>
  habit && habit.goal > 0
    ? Math.min(100, Math.round((current.value / habit.goal) * 100))
    : 0,
);

const reached = computed(
  () =>
    !!habit &&
    !isMeasure.value &&
    isMet(current.value, habit.goal, habit.goalMax),
);

/** Full, but past the top of the zone. */
const over = computed(
  () => !!habit && !isMeasure.value && isOver(current.value, habit.goalMax),
);

/** The line under the number: what it is measured against, or where it is from. */
const caption = computed(() => {
  if (!habit) return "";
  if (over.value) return i18n.t("habits.over_limit");

  if (offering.value && suggestion) {
    return i18n.t("habits.day.as_of", {
      date: fromIsoDate(suggestion.date).toLocaleDateString(i18n.locale.value, {
        day: "numeric",
        month: "long",
      }),
    });
  }

  if (isMeasure.value) {
    const { key, params } = targetMessage(
      habit,
      current.value,
      i18n.locale.value,
    );

    return i18n.t(key, params);
  }

  return i18n.t("habits.trend.target", {
    value: goalLabel(habit, i18n.locale.value),
    unit: habit.unit,
  });
});

/** What the button at the bottom is about to do. */
const action = computed(() => {
  // A day before the first reading borrows a later one, which it cannot repeat.
  if (offering.value && suggestion && date && suggestion.date <= date) {
    return "habits.day.repeat";
  }

  return offering.value || typed.value ? "habits.day.log" : "habits.day.done";
});

const commit = (next: number) => {
  const clamped = Math.max(0, roundValue(next));

  if (clamped !== value) emit("update", clamped);

  // Spelled out rather than left to the watcher, which has nothing to see when
  // the value stays what it was. What was saved arrives through it.
  draft.value = clamped > 0 ? typeable(clamped) : startingPoint();
  typed.value = false;
};

/** Saves what was typed, or puts the old value back if it is not a number. */
const flush = () => {
  if (!typed.value) return;

  if (Number.isNaN(parsed.value)) reset();
  else commit(parsed.value);
};

// However it is closed, Escape included, what was typed is kept.
watch(show, (open) => {
  if (open) reset();
  else flush();
});

const bump = (direction: number) => {
  if (habit) commit(current.value + direction * habit.step);
};

const finish = () => {
  if (unreadable.value) return;

  if (offering.value) commit(current.value);

  // Saves whatever was typed on its way out.
  show.value = false;
};

const navigate = (next: string) => {
  flush();
  emit("navigate", next);
};

/** One tap on the number and the next key replaces it. */
const selectAll = (event: FocusEvent) =>
  (event.target as HTMLInputElement).select();
</script>

<template>
  <UiModal v-if="habit" v-model="show" size="sm" centered>
    <template #header>
      <div class="flex min-w-0 items-center gap-2">
        <span
          class="size-3 shrink-0 rounded-full"
          :style="{ backgroundColor: habit.color }"
        />
        <h2 class="m-0 truncate text-h6">{{ habit.name }}</h2>
      </div>
    </template>

    <div class="flex flex-col gap-3">
      <!-- Any day, not just the one that was clicked. On a line there is no
           square to aim at, so this is how a day that was never logged gets
           reached at all. -->
      <HabitsWeekStrip
        v-if="date"
        :habit="habit"
        :date="date"
        :values="values"
        :first-date="firstDate"
        :last-date="lastDate"
        @navigate="navigate"
      />

      <div class="flex flex-col gap-2">
        <!-- The number is the field. A second one beside it could only ever
             lag behind what is being typed. -->
        <div class="relative">
          <!-- Text, not `number`: a comma is what a German keyboard types, and
               a number field silently throws it away. -->
          <UiInput
            v-model="draft"
            type="text"
            inputmode="decimal"
            enterkeyhint="done"
            autocomplete="off"
            placeholder="0"
            class="px-16 text-center text-h3 leading-tight tabular-nums"
            :class="{
              'text-accent': offering,
              'text-warning': over,
              'text-success-bright': reached && !over,
            }"
            :aria-label="$t('habits.day.exact_value')"
            @update:model-value="typed = true"
            @focus="selectAll"
            @blur="flush"
            @keydown.enter="finish"
          />

          <span
            class="pointer-events-none absolute inset-y-0 right-3 flex max-w-14 items-center text-sm text-accent"
          >
            <span class="truncate">{{ habit.unit }}</span>
          </span>
        </div>

        <!-- No bar for a measurement, because there is no meter to fill. -->
        <UiProgress v-if="!isMeasure">
          <UiProgressBar
            :value="percentage"
            :variant="over ? 'warning' : undefined"
            :style="over ? undefined : { backgroundColor: habit.color }"
          />
        </UiProgress>

        <p
          class="m-0 text-center text-sm"
          :class="over ? 'text-warning' : 'text-accent'"
        >
          {{ caption }}
        </p>
      </div>

      <!-- The fast path: one tap per step, no keyboard, no saving. -->
      <div class="flex items-center gap-2">
        <UiButton
          variant="secondary"
          class="grow basis-0"
          :disabled="current <= 0"
          :title="$t('habits.day.subtract', { step: format(habit.step) })"
          @click="bump(-1)"
        >
          −{{ format(habit.step) }}
        </UiButton>

        <UiButton
          variant="secondary"
          class="grow basis-0"
          :title="$t('habits.day.add', { step: format(habit.step) })"
          @click="bump(1)"
        >
          +{{ format(habit.step) }}
        </UiButton>

        <UiButton
          variant="tertiary"
          square
          :disabled="value <= 0"
          :title="$t('habits.day.clear')"
          @click="commit(0)"
        >
          <iconify-icon icon="fa6-solid:eraser" />
        </UiButton>
      </div>

      <!-- A day the goal was never going to be asked for. Said here, not set
           here: which weekdays are days off is a standing arrangement, and it
           is changed where the rest of the habit is. Logging on one is still
           allowed, and still counts. -->
      <p
        v-if="rest"
        class="m-0 flex items-center justify-center gap-2 rounded-md border border-hairline p-2 text-sm text-accent"
      >
        <iconify-icon icon="fa6-solid:mug-hot" class="shrink-0" />
        {{ $t("habits.day.rest_hint") }}
      </p>

      <UiButton variant="success" :disabled="unreadable" @click="finish">
        {{ $t(action) }}
      </UiButton>
    </div>
  </UiModal>
</template>

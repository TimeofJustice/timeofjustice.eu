<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useToast } from "@composables/toast";
import { api, formatNumber, parseDecimal } from "@composables/habits";
import type { Habit, HabitKind } from "@/types/Habit.ts";
import { FOCUS_RING } from "@components/ui/focus";

interface HabitsHabitModalProps {
  /** The habit being edited, or null to create a new one. */
  habit: Habit | null;
  /** The colours the backend accepts; anything else is rejected there. */
  colors: string[];
}

const { habit, colors } = defineProps<HabitsHabitModalProps>();

const show = defineModel<boolean>({ default: false });

const emit = defineEmits<{ saved: [habit: Habit]; deleted: [id: number] }>();

const i18n = useI18n();
const { create } = useToast();

// `goal` and `step` are held as text so a half-typed "0," survives; they are
// turned into numbers once, on submit.
const form = reactive({
  kind: "goal" as HabitKind,
  name: "",
  unit: "",
  goal: "1",
  goalMax: "",
  step: "1",
  color: colors[0],
  restDays: [] as number[],
  archived: false,
});

/** Monday first, the way the grid reads a week. */
const WEEK = [0, 1, 2, 3, 4, 5, 6];

/** The largest number the backend will take. */
const MAX_VALUE = 1_000_000_000;

const pending = ref(false);
const confirmingDelete = ref(false);

/**
 * Whether the settings below the fold are open.
 *
 * Nearly every visit to this dialog is to change a name or a goal. The
 * ceiling, the quick step, the days off, the colour and what kind of habit
 * this is at all are set once and then left alone. They are all still here,
 * one tap away, and shut again on every opening.
 */
const showMore = ref(false);

/**
 * What a changed goal should do to the days already behind it.
 *
 * "future" writes the old goal down and goes on judging those days by it, so a
 * bar raised today cannot cost a run that was earned under the old one. "all"
 * is the other answer to the same question: the goal was wrong rather than
 * outgrown, and every day there has ever been is to be read against the new one.
 */
const goalScope = ref<"future" | "all">("future");

const GOAL_SCOPES = ["future", "all"] as const;

// Reset on every opening: the same dialog serves "new" and "edit", and a
// leftover name from the previous habit would be worse than an empty field.
watch(show, (open) => {
  if (!open) return;

  confirmingDelete.value = false;
  showMore.value = false;
  // The answer that cannot cost a run is the one the dialog opens on.
  goalScope.value = "future";

  Object.assign(form, {
    kind: habit?.kind ?? "goal",
    name: habit?.name ?? "",
    unit: habit?.unit ?? "",
    goal: String(habit?.goal ?? 1),
    goalMax: habit?.goalMax === null ? "" : String(habit?.goalMax ?? ""),
    step: String(habit?.step ?? 1),
    color: habit?.color ?? colors[0],
    restDays: [...(habit?.restDays ?? [])],
    archived: habit?.archived ?? false,
  });
});

const nameState = computed(() =>
  form.name.length === 0 ? null : form.name.trim().length > 0,
);

const isMeasure = computed(() => form.kind === "measure");

/** Both kinds ask for the same numbers; only the words around them change. */
const KINDS: HabitKind[] = ["goal", "measure"];

/**
 * Turns one weekday on or off.
 *
 * The last remaining day cannot be given away: a goal that is never asked for
 * on any day of the week is not a goal, and the backend refuses it too.
 */
const toggleRestDay = (day: number) => {
  const at = form.restDays.indexOf(day);

  if (at !== -1) form.restDays.splice(at, 1);
  else if (form.restDays.length < WEEK.length - 1) form.restDays.push(day);
};

const isPositive = (input: string) => {
  const number = parseDecimal(input);

  // 0.01 is the floor the backend rounds to; below it a goal stores as zero.
  return !Number.isNaN(number) && number >= 0.01 && number <= MAX_VALUE;
};

const goalState = computed(() =>
  form.goal.length === 0 ? null : isPositive(form.goal),
);

const stepState = computed(() =>
  form.step.length === 0 ? null : isPositive(form.step),
);

/**
 * The top of the goal zone. Empty is the ordinary case and perfectly valid: it
 * says more is always better. Given, it has to be a number the goal fits under.
 */
const hasMax = computed(() => form.goalMax.trim().length > 0);

const maxState = computed(() => {
  // A measurement has no zone, and no field to correct a bad one in.
  if (!hasMax.value || isMeasure.value) return null;

  return (
    isPositive(form.goalMax) &&
    parseDecimal(form.goalMax) >= parseDecimal(form.goal)
  );
});

/**
 * Whether a setting below the fold is what keeps the form from being saved.
 *
 * Raising a goal past the top of its zone is enough to do it, and that is typed
 * above the fold. Shut, all there would be to see is a save button that does
 * nothing. A goal still being typed does not count: there is nothing to compare
 * the top of the zone with yet.
 */
const foldInvalid = computed(
  () =>
    !isPositive(form.step) ||
    (isPositive(form.goal) && maxState.value === false),
);

watch(foldInvalid, (invalid) => {
  if (invalid) showMore.value = true;
});

/**
 * Whether this edit moves the goal of a habit that already has days behind it.
 *
 * Only then is there a question to ask: a new habit has nothing to re-judge,
 * and a measurement's goal is a target to steer towards rather than a bar a day
 * either clears or does not.
 */
const goalMoved = computed(() => {
  if (!habit || habit.kind === "measure" || isMeasure.value) return false;
  if (!isPositive(form.goal) || maxState.value === false) return false;

  const max = hasMax.value ? parseDecimal(form.goalMax) : null;

  return parseDecimal(form.goal) !== habit.goal || max !== habit.goalMax;
});

/** What the number fields ask for, spelled out for the tooltip. */
const numberError = computed(() =>
  i18n.t("habits.form.number_invalid", {
    min: formatNumber(0.01, i18n.locale.value),
    max: formatNumber(MAX_VALUE, i18n.locale.value),
  }),
);

const isValid = computed(
  () =>
    form.name.trim().length > 0 &&
    isPositive(form.goal) &&
    isPositive(form.step) &&
    maxState.value !== false &&
    form.unit.length <= 16,
);

const fail = (error: unknown) => {
  const key =
    (error as { response?: { data?: { error?: string } } })?.response?.data
      ?.error ?? "habits.errors.unknown";

  create({ body: i18n.t(key), variant: "danger", position: "bottom-start" });
};

const submit = () => {
  if (!isValid.value || pending.value) return;

  pending.value = true;

  const payload = {
    ...form,
    name: form.name.trim(),
    unit: form.unit.trim(),
    goal: parseDecimal(form.goal),
    // Null, not an empty string: null is how the backend is told to take an
    // upper bound off again.
    goalMax:
      hasMax.value && !isMeasure.value ? parseDecimal(form.goalMax) : null,
    step: parseDecimal(form.step),
    // Ignored by the backend unless the goal actually moved, so it can be sent
    // every time without the form having to decide whether it matters.
    goalScope: goalScope.value,
  };
  const request = habit ? api.update(habit.id, payload) : api.create(payload);

  request
    .then((saved) => {
      emit("saved", saved);
      show.value = false;
    })
    .catch(fail)
    .finally(() => {
      pending.value = false;
    });
};

const remove = () => {
  if (!habit || pending.value) return;

  // Two clicks: deleting a habit takes its whole history with it.
  if (!confirmingDelete.value) {
    confirmingDelete.value = true;
    return;
  }

  pending.value = true;

  api
    .remove(habit.id)
    .then(() => {
      emit("deleted", habit.id);
      show.value = false;
    })
    .catch(fail)
    .finally(() => {
      pending.value = false;
    });
};
</script>

<template>
  <UiModal v-model="show" centered body-class="flex flex-col gap-3">
    <template #header>
      <h2 class="m-0 text-h5">
        {{ habit ? $t("habits.form.edit_title") : $t("habits.form.new_title") }}
      </h2>
    </template>

    <form class="flex flex-col gap-3" @submit.prevent="submit">
      <!-- The one choice that decides what the card becomes: a year of squares,
           or a line. Everything below reads slightly differently for each. -->
      <UiFormGroup v-if="!habit" :label="$t('habits.form.kind')">
        <div class="grid gap-2 sm:grid-cols-2">
          <UiButton
            v-for="option in KINDS"
            :key="option"
            variant="secondary"
            :active="form.kind === option"
            class="flex flex-col items-start gap-0.5 text-left"
            @click="form.kind = option"
          >
            <span class="flex items-center gap-2">
              <iconify-icon
                :icon="
                  option === 'goal'
                    ? 'fa6-solid:table-cells'
                    : 'fa6-solid:chart-line'
                "
              />
              {{ $t(`habits.form.kind_${option}`) }}
            </span>
            <span class="text-sm opacity-75">
              {{ $t(`habits.form.kind_${option}_hint`) }}
            </span>
          </UiButton>
        </div>
      </UiFormGroup>

      <UiFormGroup
        id="habit-name-group"
        label-for="habit-name"
        :label="$t('habits.form.name')"
      >
        <UiInput
          id="habit-name"
          v-model="form.name"
          :placeholder="
            $t(
              isMeasure
                ? 'habits.form.name_placeholder_measure'
                : 'habits.form.name_placeholder',
            )
          "
          :state="nameState"
          :error="$t('habits.form.name_invalid')"
          maxlength="40"
          required
        />
      </UiFormGroup>

      <div class="flex gap-3">
        <UiFormGroup
          class="grow"
          label-for="habit-goal"
          :label="$t(isMeasure ? 'habits.form.target' : 'habits.form.goal')"
        >
          <!-- Text, not `number`: a comma is what a German keyboard types, and
               a number field silently throws it away. -->
          <UiInput
            id="habit-goal"
            v-model="form.goal"
            type="text"
            inputmode="decimal"
            :state="goalState"
            :error="numberError"
          />
        </UiFormGroup>

        <UiFormGroup
          class="grow"
          label-for="habit-unit"
          :label="$t('habits.form.unit')"
        >
          <UiInput
            id="habit-unit"
            v-model="form.unit"
            :placeholder="
              $t(
                isMeasure
                  ? 'habits.form.unit_placeholder_measure'
                  : 'habits.form.unit_placeholder',
              )
            "
            maxlength="16"
          />
        </UiFormGroup>
      </div>

      <!-- Raising the bar should not unmake the days that cleared the old
           one, so the dialog asks rather than deciding. Only shown when the
           goal has actually been moved on an existing habit: otherwise there is
           nothing behind it to re-judge. -->
      <UiFormGroup v-if="goalMoved" :label="$t('habits.form.goal_scope')">
        <div class="grid gap-2 sm:grid-cols-2">
          <UiButton
            v-for="option in GOAL_SCOPES"
            :key="option"
            variant="secondary"
            :active="goalScope === option"
            class="flex flex-col items-start gap-0.5 text-left"
            @click="goalScope = option"
          >
            <span class="flex items-center gap-2">
              <iconify-icon
                :icon="
                  option === 'future'
                    ? 'fa6-solid:arrow-up-right-dots'
                    : 'fa6-solid:rotate-left'
                "
              />
              {{ $t(`habits.form.goal_scope_${option}`) }}
            </span>
            <span class="text-sm opacity-75">
              {{ $t(`habits.form.goal_scope_${option}_hint`) }}
            </span>
          </UiButton>
        </div>
      </UiFormGroup>

      <!-- The fold. Nearly every visit here is to change a name or a goal;
           everything below this line is set once and then left alone, and
           nine fields in a column make the two that are wanted hard to find.
           Shut again on every opening. -->
      <button
        type="button"
        class="flex cursor-pointer items-center gap-2 self-start text-sm text-accent transition-colors duration-150 hover:text-light"
        :aria-expanded="showMore"
        @click="showMore = foldInvalid || !showMore"
      >
        <iconify-icon
          icon="fa6-solid:chevron-right"
          class="transition-transform duration-300 ease-in-out"
          :style="{ transform: showMore ? 'rotate(90deg)' : 'rotate(0deg)' }"
        />
        {{ $t("habits.form.more") }}
      </button>

      <UiCollapse v-model="showMore">
        <div class="flex flex-col gap-3 pt-1">
          <!-- Still changeable, but out of the way: a habit that has been
               kept for months is rarely a different kind of thing than it was. -->
          <UiFormGroup v-if="habit" :label="$t('habits.form.kind')">
            <div class="grid gap-2 sm:grid-cols-2">
              <UiButton
                v-for="option in KINDS"
                :key="option"
                variant="secondary"
                :active="form.kind === option"
                class="flex flex-col items-start gap-0.5 text-left"
                @click="form.kind = option"
              >
                <span class="flex items-center gap-2">
                  <iconify-icon
                    :icon="
                      option === 'goal'
                        ? 'fa6-solid:table-cells'
                        : 'fa6-solid:chart-line'
                    "
                  />
                  {{ $t(`habits.form.kind_${option}`) }}
                </span>
                <span class="text-sm opacity-75">
                  {{ $t(`habits.form.kind_${option}_hint`) }}
                </span>
              </UiButton>
            </div>
          </UiFormGroup>

          <!-- A goal with a ceiling: 120 to 140 grams of protein, where 200 is
               not a better day than 130. Left empty it is the ordinary goal, where
               more is always better, which is most of them. A measurement has a
               target to move towards rather than a bar to clear, so it has none. -->
          <UiFormGroup
            v-if="!isMeasure"
            label-for="habit-goal-max"
            :label="$t('habits.form.goal_max')"
          >
            <UiInput
              id="habit-goal-max"
              v-model="form.goalMax"
              type="text"
              inputmode="decimal"
              :placeholder="$t('habits.form.goal_max_placeholder')"
              :state="maxState"
              :error="$t('habits.form.goal_max_invalid')"
            />
            <p class="mt-1 mb-0 text-sm text-accent">
              {{ $t("habits.form.goal_max_hint") }}
            </p>
          </UiFormGroup>

          <UiFormGroup label-for="habit-step" :label="$t('habits.form.step')">
            <UiInput
              id="habit-step"
              v-model="form.step"
              type="text"
              inputmode="decimal"
              :state="stepState"
              :error="numberError"
            />
            <p class="mt-1 mb-0 text-sm text-accent">
              {{ $t("habits.form.step_hint") }}
            </p>
          </UiFormGroup>

          <!-- The days the goal is not asked on. A standing arrangement rather
               than a date at a time: "no running on Sundays" is a rule, and one
               kept as a rule needs no upkeep as the weeks go by. A measurement is
               not owed on any given day to begin with, so it has none. -->
          <UiFormGroup v-if="!isMeasure" :label="$t('habits.form.rest_days')">
            <div class="flex flex-wrap gap-1">
              <UiButton
                v-for="day in WEEK"
                :key="day"
                variant="secondary"
                size="sm"
                :active="form.restDays.includes(day)"
                class="w-11"
                @click="toggleRestDay(day)"
              >
                {{ $t(`habits.weekdays.${day}`) }}
              </UiButton>
            </div>
            <p class="mt-1 mb-0 text-sm text-accent">
              {{ $t("habits.form.rest_days_hint") }}
            </p>
          </UiFormGroup>

          <UiFormGroup :label="$t('habits.form.color')">
            <div class="flex flex-wrap gap-2">
              <button
                v-for="option in colors"
                :key="option"
                type="button"
                class="size-8 cursor-pointer rounded-md transition-transform duration-100 hover:scale-110"
                :class="[
                  FOCUS_RING,
                  form.color === option &&
                    'ring-2 ring-light ring-offset-2 ring-offset-surface',
                ]"
                :style="{ backgroundColor: option }"
                :aria-label="option"
                :aria-pressed="form.color === option"
                @click="form.color = option"
              />
            </div>
          </UiFormGroup>
        </div>
      </UiCollapse>

      <label v-if="habit" class="flex items-center gap-2">
        <input v-model="form.archived" type="checkbox" class="size-4" />
        {{ $t("habits.form.archived") }}
      </label>
    </form>

    <template #footer>
      <UiButton
        v-if="habit"
        :variant="confirmingDelete ? 'danger' : 'tertiary'"
        class="mr-auto"
        :disabled="pending"
        @click="remove"
      >
        {{
          confirmingDelete
            ? $t("habits.form.delete_confirm")
            : $t("habits.form.delete")
        }}
      </UiButton>

      <UiButton variant="secondary" :disabled="pending" @click="show = false">
        {{ $t("general.close") }}
      </UiButton>

      <UiButton
        variant="success"
        :disabled="!isValid || pending"
        @click="submit"
      >
        {{ $t("general.save") }}
      </UiButton>
    </template>
  </UiModal>
</template>

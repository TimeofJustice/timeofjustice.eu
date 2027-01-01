<script setup lang="ts">
import { Head } from "@inertiajs/vue3";
import {
  computed,
  defineAsyncComponent,
  onMounted,
  reactive,
  ref,
  watch,
} from "vue";
import { useI18n } from "vue-i18n";
import { useToast } from "@composables/toast";
import { shiftDay } from "@composables/calendar";
import { api, carriedReading, isRestDay, mondayOf } from "@composables/habits";
import { useRefreshOnReturn } from "@composables/refresh";
import HabitsBoard from "@components/HabitsBoard.vue";
import HabitsQuickRow from "@components/HabitsQuickRow.vue";
import HabitsSegments from "@components/HabitsSegments.vue";
import HabitsDayModal from "@components/HabitsDayModal.vue";
import HabitsHabitModal from "@components/HabitsHabitModal.vue";
import HabitsRecapModal from "@components/HabitsRecapModal.vue";
import type {
  Habit,
  HabitEntries,
  HabitRecap,
  HabitYearRecap,
} from "@/types/Habit.ts";

// Looked at a handful of times a year, and not needed for any other visit.
const HabitsYearRecap = defineAsyncComponent(
  () => import("@components/HabitsYearRecap.vue"),
);

interface HabitTrackerPageProps {
  year: number;
  /**
   * The years the arrows walk through, oldest first: the ones that hold
   * entries, plus the current one. An empty year is not worth paging to, and
   * the day editor is what reaches further back than this.
   */
  years: number[];
  firstYear: number;
  /** Today as "YYYY-MM-DD", from the server, so the grid agrees with it. */
  today: string;
  colors: string[];
  habits: Habit[];
  entries: HabitEntries;
  /**
   * Readings from the months before the year on screen, for measurements only.
   * They are what lets a trend line have a direction in a January that has
   * barely started; nothing counts them as part of the year.
   */
  carried: HabitEntries;
  /**
   * The week that has ended since the last visit, or the span of a longer
   * absence. Null whenever there is nothing owed, which is most visits.
   */
  recap: HabitRecap | null;
  /**
   * The year that has ended and whose look back has not been shown yet. Null
   * for the rest of the year.
   */
  owedYear: number | null;
}

const {
  year,
  years,
  firstYear,
  today,
  colors,
  habits,
  entries,
  carried,
  recap,
  owedYear,
} = defineProps<HabitTrackerPageProps>();

const i18n = useI18n();
const { create } = useToast();

const habitList = ref<Habit[]>([...habits]);
const entryMap = reactive<HabitEntries>({ ...entries });
const carriedMap = reactive<HabitEntries>({ ...carried });

// Only the quick rows fold; the panels below stay open.
const showToday = ref(true);

const selectedYear = ref(year);
const loadingYear = ref(false);

const editedHabit = ref<Habit | null>(null);
const showHabitModal = ref(false);

const dayHabit = ref<Habit | null>(null);
const dayDate = ref<string | null>(null);
const showDayModal = ref(false);

/**
 * The look back currently on screen. A copy, not the prop: the prop is null
 * again the moment the server is told the recap has been seen, and the dialog
 * would empty out from under the reader.
 */
const shownRecap = ref<HabitRecap | null>(null);
const showRecap = ref(false);

/**
 * Opens the look back the server says is owed, and tells it straight away that
 * it has been seen: a recap on the screen has been read, and a tab closed on it
 * must not bring the same week back, nor count as a week away.
 *
 * Run again after every refresh, not only on mount, because a tab left open
 * over a Sunday is exactly where the next week's recap falls due. The span it
 * ends on is what keeps it from opening twice for the same week.
 */
const takeRecap = () => {
  if (!recap || shownRecap.value?.end === recap.end) return;

  shownRecap.value = recap;
  showRecap.value = true;

  // A failed mark costs nothing worth a toast: at worst the same recap opens
  // once more on the next visit.
  api.recapSeen().catch(() => {});
};

/** The year being looked back on, which is whichever one was asked for. */
const yearRecap = ref<HabitYearRecap | null>(null);
const showYearRecap = ref(false);
const loadingYearRecap = ref(false);

/** Opens a year's look back. Says whether there was one to open. */
const openYearRecap = async (wanted: number) => {
  if (loadingYearRecap.value) return false;

  loadingYearRecap.value = true;

  const found = await api.yearRecap(wanted).finally(() => {
    loadingYearRecap.value = false;
  });

  if (!found) return false;

  yearRecap.value = found;
  showYearRecap.value = true;

  if (wanted === owedYear) api.yearRecapSeen(wanted).catch(() => {});

  return true;
};

const askForYearRecap = (wanted: number) => {
  openYearRecap(wanted)
    .then((opened) => {
      if (opened) return;

      create({
        body: i18n.t("habits.year_recap.empty", { year: wanted }),
        position: "bottom-start",
      });
    })
    .catch(fail);
};

/**
 * What the page opens by itself: the year that has ended first, and the week
 * once that is closed. Around New Year both are owed at the same time, and two
 * dialogs on top of each other would be neither.
 */
const takeRecaps = () => {
  if (!owedYear || yearRecap.value?.year === owedYear) {
    takeRecap();
    return;
  }

  // Nobody asked for it, so nobody is told if it fails. It is still owed, and
  // the next visit tries again.
  openYearRecap(owedYear)
    .then((opened) => {
      if (!opened) takeRecap();
    })
    .catch(takeRecap);
};

onMounted(takeRecaps);

watch(showYearRecap, (open) => {
  if (!open) takeRecap();
});

/**
 * A tab left open past midnight is drawing yesterday's grid: `today` comes from
 * the server, and so does every streak counted against it. Coming back to the
 * tab asks again.
 *
 * The page keeps its own copies of the habits and the entries, because both are
 * written to optimistically while logging, and `reload` leaves the component
 * mounted. So the copies are taken again here, or the fresh props would sit
 * behind stale local state.
 */
useRefreshOnReturn({
  paused: () =>
    showDayModal.value ||
    showHabitModal.value ||
    showRecap.value ||
    showYearRecap.value,
  onRefreshed: () => {
    habitList.value = [...habits];

    Object.keys(entryMap).forEach((key) => delete entryMap[key]);
    Object.assign(entryMap, entries);

    Object.keys(carriedMap).forEach((key) => delete carriedMap[key]);
    Object.assign(carriedMap, carried);

    forgetNeighbours();

    selectedYear.value = year;

    takeRecaps();
  },
});

const activeHabits = computed(() =>
  habitList.value.filter((habit) => !habit.archived),
);

/**
 * Habits that have been put away. They keep everything they ever logged, and
 * their year is still there to look at, but they are off the board and out of
 * the quick rows: archiving is how a habit stops asking anything of its owner
 * without its history being thrown away.
 */
const archivedHabits = computed(() =>
  habitList.value.filter((habit) => habit.archived),
);

/** Which of the two the board is showing. */
const tab = ref<"active" | "archived">("active");

const TABS = ["active", "archived"] as const;

/**
 * Nothing left in the archive, because the last habit in it was brought back.
 * Standing on an empty tab says nothing, so the board goes back to the habits
 * that are being kept.
 */
watch(archivedHabits, (archived) => {
  if (archived.length === 0) tab.value = "active";
});

const boardHabits = computed(() =>
  tab.value === "archived" ? archivedHabits.value : activeHabits.value,
);

/** Where the year on screen sits in the years there are to walk through. */
const yearIndex = computed(() => years.indexOf(selectedYear.value));

/**
 * Whether the grid is showing the year that is being lived.
 *
 * The quick rows log today, and today is only on the screen in this year. In a
 * past one they would be a row of buttons that quietly write somewhere else,
 * so they are not offered at all; the grid and the day editor are how a past
 * year is corrected.
 */
const showingThisYear = computed(
  () => selectedYear.value === Number(today.slice(0, 4)),
);

const valuesOf = (habit: Habit) => entryMap[String(habit.id)] ?? {};

const valueOf = (habit: Habit, date: string) => valuesOf(habit)[date] ?? 0;

const dayValue = computed(() =>
  dayHabit.value && dayDate.value ? valueOf(dayHabit.value, dayDate.value) : 0,
);

/**
 * Whether the day on screen falls on one of the habit's days off. Read-only
 * here: which weekdays those are is a setting of the habit, not of the day.
 */
const dayRest = computed(
  () =>
    !!dayHabit.value &&
    !!dayDate.value &&
    isRestDay(dayDate.value, dayHabit.value.restDays),
);

/**
 * The reading in force on a day. Only a measurement carries one forward; a
 * missed daily goal is a zero. Looks past New Year, or the first weigh-in of
 * January would have nothing to go by.
 */
const readingOf = (habit: Habit, date: string) =>
  habit.kind === "measure"
    ? carriedReading(
        { ...carriedMap[String(habit.id)], ...valuesOf(habit) },
        date,
      )
    : null;

const daySuggestion = computed(() =>
  dayHabit.value && dayDate.value
    ? readingOf(dayHabit.value, dayDate.value)
    : null,
);

/**
 * What was logged in the years next to the one on screen. Only asked for where a
 * week runs over New Year, and only to mark its days: without it, the last days
 * of December would look forgotten all through the first week of January.
 */
const neighbours = reactive<Record<number, HabitEntries>>({});

const forgetNeighbours = () =>
  Object.keys(neighbours).forEach((key) => delete neighbours[Number(key)]);

/** The other year that the week in the day editor reaches into, if it does. */
const neighbourYear = computed(() => {
  if (!showDayModal.value || !dayDate.value) return null;

  const monday = mondayOf(dayDate.value);

  return (
    [monday, shiftDay(monday, 6)]
      .map((day) => Number(day.slice(0, 4)))
      .find((other) => other !== selectedYear.value && years.includes(other)) ??
    null
  );
});

watch(neighbourYear, (other) => {
  if (other === null || neighbours[other]) return;

  // Marks are all that is missing if this fails, so nobody is told.
  api
    .year(other)
    .then((data) => {
      neighbours[other] = data.entries;
    })
    .catch(() => {});
});

/** Everything known about the habit in the day editor, for its week. */
const dayValues = computed(() => {
  if (!dayHabit.value) return {};

  const key = String(dayHabit.value.id);

  return {
    ...(neighbourYear.value === null
      ? undefined
      : neighbours[neighbourYear.value]?.[key]),
    ...valuesOf(dayHabit.value),
  };
});

const firstDate = computed(() => `${firstYear}-01-01`);

const formattedToday = computed(() =>
  new Date(`${today}T00:00:00`).toLocaleDateString(i18n.locale.value, {
    weekday: "long",
    day: "numeric",
    month: "long",
  }),
);

const fail = (error: unknown) => {
  const key =
    (error as { response?: { data?: { error?: string } } })?.response?.data
      ?.error ?? "habits.errors.unknown";

  create({ body: i18n.t(key), variant: "danger", position: "bottom-start" });
};

const setValue = (habitId: number, date: string, value: number) => {
  const key = String(habitId);
  const values = entryMap[key] ?? (entryMap[key] = {});
  const previous = values[date] ?? 0;

  // Painted first, saved second: six taps must not wait for six round trips.
  if (value > 0) values[date] = value;
  else delete values[date];

  api
    .log(habitId, date, value)
    .then((logged) => {
      // Streaks run past New Year, so only the server can count them.
      const habit = habitList.value.find((entry) => entry.id === habitId);

      if (habit) habit.streak = logged.streak;
    })
    .catch((error) => {
      if (previous > 0) values[date] = previous;
      else delete values[date];

      fail(error);
    });
};

const openDay = (habit: Habit, date: string) => {
  dayHabit.value = habit;
  dayDate.value = date;
  showDayModal.value = true;
};

const newHabit = () => {
  editedHabit.value = null;
  showHabitModal.value = true;
};

const editHabit = (habit: Habit) => {
  editedHabit.value = habit;
  showHabitModal.value = true;
};

const onHabitSaved = (saved: Habit) => {
  const index = habitList.value.findIndex((habit) => habit.id === saved.id);

  if (index === -1) habitList.value.push(saved);
  else habitList.value[index] = saved;
};

const onHabitDeleted = (id: number) => {
  habitList.value = habitList.value.filter((habit) => habit.id !== id);
  delete entryMap[String(id)];
};

/** Puts another year on screen. Says whether it got there. */
const selectYear = (next: number): Promise<boolean> => {
  if (!years.includes(next) || loadingYear.value) return Promise.resolve(false);

  loadingYear.value = true;

  return api
    .year(next)
    .then((data) => {
      // Replaced, not merged: stale days would paint into the new grid.
      Object.keys(entryMap).forEach((key) => delete entryMap[key]);
      Object.assign(entryMap, data.entries);

      Object.keys(carriedMap).forEach((key) => delete carriedMap[key]);
      Object.assign(carriedMap, data.carried);

      // The year being left may have been logged in since it was fetched.
      forgetNeighbours();

      selectedYear.value = data.year;

      // Keeps a reload, and a shared link, on the year being looked at.
      window.history.replaceState({}, "", `/momentum/${data.year}/`);

      return true;
    })
    .catch((error) => {
      fail(error);

      return false;
    })
    .finally(() => {
      loadingYear.value = false;
    });
};

/**
 * Moves the day editor to another day. Only the year on screen is loaded, so a
 * day in another one brings its year along: shown without it, the day would
 * look empty, and be logged over.
 */
const goToDay = async (date: string) => {
  const wanted = Number(date.slice(0, 4));

  // A year that is not in the list has nothing in it to load.
  if (wanted !== selectedYear.value && years.includes(wanted)) {
    if (!(await selectYear(wanted))) return;
  }

  dayDate.value = date;
};

/** One year along the list, which is not always one year along the calendar. */
const stepYear = (direction: number) => {
  const next = years[yearIndex.value + direction];

  if (next !== undefined) selectYear(next);
};

/**
 * Saves what the board hands over. The whole arrangement goes, not a move, so a
 * lost request cannot leave the board half rearranged.
 */
const arrange = (arranged: Habit[]) => {
  const previous = habitList.value;
  // The board only ever hands back the tab it is showing, which is the one that
  // can be rearranged. The archive keeps the order it had: the running order is
  // saved in full, so the habits that are not on screen have to come along or
  // they would be dropped from it.
  const merged = [...arranged, ...archivedHabits.value];

  habitList.value = merged;

  api.layout(merged.map(({ id, wide }) => ({ id, wide }))).catch((error) => {
    habitList.value = previous;

    fail(error);
  });
};
</script>

<template>
  <Head :title="$t('habits.title')" />

  <div class="container-page flex flex-col gap-4 py-4">
    <!-- Two lines on a phone, each of them full: what this is and what can be
         added to it, then which year it shows. One line on anything wider. -->
    <div class="flex flex-wrap items-center gap-2">
      <h1 class="m-0 min-w-0 grow text-h3-fluid">
        <iconify-icon icon="fa6-solid:bolt" />
        {{ $t("habits.title") }}
      </h1>

      <UiButton
        variant="success"
        class="sm:order-last"
        :title="$t('habits.new_habit')"
        @click="newHabit"
      >
        <iconify-icon icon="fa6-solid:plus" />
        <span class="ml-1.5 max-[379px]:sr-only">
          {{ $t("habits.new_habit") }}
        </span>
      </UiButton>

      <div class="flex w-full gap-2 sm:w-auto">
        <!-- One control, not three: the arrows belong to the number. -->
        <div
          class="flex grow items-center justify-between rounded-md bg-card p-px shadow-card backdrop-blur-card"
        >
          <UiButton
            variant="tertiary"
            square
            :disabled="yearIndex <= 0 || loadingYear"
            :title="$t('habits.previous_year')"
            @click="stepYear(-1)"
          >
            <iconify-icon icon="fa6-solid:chevron-left" />
          </UiButton>

          <span class="w-16 text-center font-semibold tabular-nums">
            {{ selectedYear }}
          </span>

          <UiButton
            variant="tertiary"
            square
            :disabled="yearIndex >= years.length - 1 || loadingYear"
            :title="$t('habits.next_year')"
            @click="stepYear(1)"
          >
            <iconify-icon icon="fa6-solid:chevron-right" />
          </UiButton>
        </div>

        <!-- For the year on screen, once it is over. To the left of it where
             there is one line, so that it comes and goes without moving the
             arrows from under the pointer. -->
        <UiButton
          v-if="!showingThisYear"
          variant="secondary"
          class="sm:order-first"
          :loading="loadingYearRecap"
          :title="$t('habits.year_recap.open_title', { year: selectedYear })"
          @click="askForYearRecap(selectedYear)"
        >
          <iconify-icon icon="fa6-solid:clapperboard" />
          <span class="ml-1.5">{{ $t("habits.year_recap.open") }}</span>
        </UiButton>
      </div>
    </div>

    <UiCard
      v-if="habitList.length === 0"
      body-class="flex flex-col gap-3 py-8 text-center"
    >
      <p class="m-0 text-accent">{{ $t("habits.empty") }}</p>

      <div>
        <UiButton variant="success" @click="newHabit">
          {{ $t("habits.new_habit") }}
        </UiButton>
      </div>
    </UiCard>

    <!-- Everything for today in one place, so logging never needs the grid.
         Gone while a past year is on screen: today is not in it. -->
    <UiCard
      v-if="activeHabits.length > 0 && showingThisYear"
      no-body
      header-class="flex items-center justify-between gap-2 relative"
    >
      <template #header>
        <h2 class="m-0 truncate text-h6">
          {{ $t("habits.today") }}
          <span class="text-accent">· {{ formattedToday }}</span>
        </h2>

        <UiButton
          variant="tertiary"
          square
          size="sm"
          class="shrink-0 after:absolute after:inset-0 after:z-1 after:content-['']"
          :title="$t('habits.toggle')"
          @click="showToday = !showToday"
        >
          <iconify-icon
            icon="fa6-solid:chevron-up"
            class="transition-transform duration-300 ease-in-out"
            :style="{
              transform: showToday ? 'rotate(0deg)' : 'rotate(180deg)',
            }"
          />
        </UiButton>
      </template>

      <UiCollapse v-model="showToday">
        <!-- Every row is the same height, so a plain grid is enough here. -->
        <UiCardBody class="grid grid-cols-1 gap-x-6 gap-y-4 xl:grid-cols-2">
          <HabitsQuickRow
            v-for="habit in activeHabits"
            :key="habit.id"
            :habit="habit"
            :value="valueOf(habit, today)"
            :last="readingOf(habit, today)"
            @update="setValue(habit.id, today, $event)"
            @open="openDay(habit, today)"
          />
        </UiCardBody>
      </UiCollapse>
    </UiCard>

    <!-- Only once something has been put away. One tab is not a choice, and
         a wallet that has never archived a habit should not be asked to make
         it. -->
    <div v-if="archivedHabits.length > 0">
      <HabitsSegments v-model="tab" :options="TABS" large>
        <template #default="{ option }">
          <iconify-icon
            :icon="
              option === 'active' ? 'fa6-solid:bolt' : 'fa6-solid:box-archive'
            "
          />
          {{ $t(`habits.tabs.${option}`) }}
          <span class="opacity-65">
            {{
              option === "active" ? activeHabits.length : archivedHabits.length
            }}
          </span>
        </template>
      </HabitsSegments>
    </div>

    <UiCard
      v-if="
        tab === 'active' && habitList.length > 0 && activeHabits.length === 0
      "
      body-class="py-8 text-center"
    >
      <p class="m-0 text-accent">{{ $t("habits.all_archived") }}</p>
    </UiCard>

    <HabitsBoard
      :habits="boardHabits"
      :entries="entryMap"
      :carried="carriedMap"
      :year="selectedYear"
      :today="today"
      :loading="loadingYear"
      :sortable="tab === 'active'"
      @edit="editHabit"
      @select="openDay"
      @arrange="arrange"
    />
  </div>

  <HabitsRecapModal v-model="showRecap" :recap="shownRecap" />

  <HabitsYearRecap
    v-if="yearRecap"
    v-model="showYearRecap"
    :recap="yearRecap"
  />

  <HabitsHabitModal
    v-model="showHabitModal"
    :habit="editedHabit"
    :colors="colors"
    @saved="onHabitSaved"
    @deleted="onHabitDeleted"
  />

  <HabitsDayModal
    v-model="showDayModal"
    :habit="dayHabit"
    :date="dayDate"
    :value="dayValue"
    :values="dayValues"
    :suggestion="daySuggestion"
    :rest="dayRest"
    :first-date="firstDate"
    :last-date="today"
    @navigate="goToDay"
    @update="dayHabit && dayDate && setValue(dayHabit.id, dayDate, $event)"
  />
</template>

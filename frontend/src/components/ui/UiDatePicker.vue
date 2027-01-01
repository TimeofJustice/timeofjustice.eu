<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  useTemplateRef,
} from "vue";
import { useI18n } from "vue-i18n";
import { fromIsoDate } from "@composables/calendar";
import { cn } from "./cn";
import { FIELD } from "./field";
import { FOCUS_RING } from "./focus";
import UiCalendar from "./UiCalendar.vue";

export interface UiDatePickerProps {
  /** The first and last day that may be picked, as "YYYY-MM-DD". */
  min?: string;
  max?: string;
  /** Today, for the ring around it. */
  today?: string;
  /** What the field is for. Read out together with the day in it. */
  label?: string;
  /** A heading to press rather than a field. Its text goes in the slot. */
  plain?: boolean;
}

const {
  min,
  max,
  today,
  label,
  plain = false,
} = defineProps<UiDatePickerProps>();

/** The picked day, as "YYYY-MM-DD". */
const model = defineModel<string | null>({ default: null });

const i18n = useI18n();

const open = ref(false);

const root = useTemplateRef<HTMLElement>("root");
const field = useTemplateRef<HTMLButtonElement>("field");
const panel = useTemplateRef<HTMLElement>("panel");
const calendar = useTemplateRef<InstanceType<typeof UiCalendar>>("calendar");

const text = computed(() =>
  model.value
    ? fromIsoDate(model.value).toLocaleDateString(i18n.locale.value, {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "",
);

const toggle = async () => {
  open.value = !open.value;

  if (!open.value) return;

  await nextTick();

  // It hangs below the field, which near the end of a dialog is off screen.
  panel.value?.scrollIntoView({ block: "nearest" });
  calendar.value?.focus();
};

const close = () => {
  open.value = false;
  field.value?.focus({ preventScroll: true });
};

/** Closes the calendar only, and not the dialog that it may be standing in. */
const onEscape = (event: KeyboardEvent) => {
  if (!open.value) return;

  event.stopPropagation();
  close();
};

const onPointerDown = (event: PointerEvent) => {
  if (!root.value?.contains(event.target as Node)) open.value = false;
};

onMounted(() => document.addEventListener("pointerdown", onPointerDown));
onBeforeUnmount(() =>
  document.removeEventListener("pointerdown", onPointerDown),
);
</script>

<template>
  <div ref="root" class="relative" @keydown.esc="onEscape">
    <button
      ref="field"
      type="button"
      :class="
        cn(
          plain
            ? [
                'block w-full rounded-md px-1 py-1.5 text-control leading-normal font-semibold',
                'transition-colors duration-150 hover:bg-light/10',
                FOCUS_RING,
              ]
            : [FIELD, 'px-2'],
          'flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap',
        )
      "
      aria-haspopup="dialog"
      :aria-expanded="open"
      :aria-label="[label, text].filter(Boolean).join(': ')"
      @click="toggle"
    >
      <iconify-icon
        v-if="!plain"
        icon="fa6-solid:calendar-day"
        class="text-sm text-accent"
      />
      <span class="truncate">
        <slot>{{ text }}</slot>
      </span>
      <iconify-icon
        v-if="plain"
        icon="fa6-solid:chevron-down"
        class="text-[0.65em] opacity-65 transition-transform duration-200"
        :class="open && 'rotate-180'"
      />
    </button>

    <Transition
      enter-active-class="transition duration-150 ease-out"
      leave-active-class="transition duration-150 ease-in"
      enter-from-class="-translate-y-1 opacity-0"
      leave-to-class="-translate-y-1 opacity-0"
    >
      <!-- Under a field, but over a heading: the calendar has one of its own,
           which lands exactly where that one was. -->
      <div
        v-if="open"
        ref="panel"
        role="dialog"
        :aria-label="label"
        class="absolute left-1/2 z-1000 max-w-[calc(100vw-1rem)] -translate-x-1/2 rounded-surface border border-hairline bg-surface bg-clip-padding p-2 text-light shadow-overlay"
        :class="
          plain ? '-top-[9px] w-[17.875rem]' : 'top-full mt-1 w-[17.5rem]'
        "
      >
        <UiCalendar
          ref="calendar"
          v-model="model"
          :min="min"
          :max="max"
          :today="today"
          @pick="close"
        />
      </div>
    </Transition>
  </div>
</template>

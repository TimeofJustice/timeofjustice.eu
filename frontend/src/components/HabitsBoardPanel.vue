<script setup lang="ts">
import HabitsPanel from "@components/HabitsPanel.vue";
import type { Habit } from "@/types/Habit.ts";

interface HabitsBoardPanelProps {
  habit: Habit;
  year: number;
  values: Record<string, number>;
  today: string;
  /** Readings from before the year, for a measurement's trend. */
  carried?: Record<string, number>;
  loading?: boolean;
  /** The panel being dragged, which fades out of the way. */
  dragging?: boolean;
  /** Set when a drop would come to rest beside this panel. */
  outline?: string;
  /** Whether this panel can be picked up at all. The archive cannot. */
  sortable?: boolean;
}

const {
  habit,
  year,
  values,
  today,
  carried,
  loading = false,
  dragging = false,
  outline,
  sortable = true,
} = defineProps<HabitsBoardPanelProps>();

const emit = defineEmits<{
  edit: [];
  select: [date: string];
  dragstart: [event: DragEvent];
  dragend: [];
  /** A finger or a pen on the grip, which the board drags by hand. */
  grab: [event: PointerEvent];
}>();
</script>

<!--
  Split out of the board's `v-for` on purpose. A slot written inside one compiles
  to `DYNAMIC_SLOTS`, which has Vue re-render the panel on every render of the
  board, and a drag renders it on every pointer move. Out here the slot is stable
  and only this wrapper follows the drag.
-->
<template>
  <div
    class="transition-[transform,opacity,filter] duration-200"
    :class="dragging && 'scale-[0.98] opacity-30 grayscale'"
    :style="
      outline
        ? { outline: `2px dashed ${outline}`, outlineOffset: '4px' }
        : undefined
    "
  >
    <HabitsPanel
      :habit="habit"
      :year="year"
      :values="values"
      :today="today"
      :carried="carried"
      :loading="loading"
      @edit="emit('edit')"
      @select="emit('select', $event)"
    >
      <template #handle>
        <!-- The span is draggable, not the button inside it: browsers are
             inconsistent about dragging form controls.

             `touch-none` is what lets a finger use it: without it the gesture
             is claimed by the page's own scrolling before the board ever hears
             about it. The pointer handler is how a touch drag runs; the native
             one still serves the mouse. -->
        <span
          v-if="sortable"
          class="relative z-2 inline-flex cursor-grab touch-none active:cursor-grabbing"
          draggable="true"
          :title="$t('habits.drag')"
          @dragstart="emit('dragstart', $event)"
          @dragend="emit('dragend')"
          @pointerdown="emit('grab', $event)"
        >
          <UiButton
            variant="tertiary"
            square
            size="sm"
            class="pointer-events-none"
            tabindex="-1"
            aria-hidden="true"
          >
            <iconify-icon icon="fa6-solid:grip-vertical" />
          </UiButton>
        </span>
      </template>
    </HabitsPanel>
  </div>
</template>

<script setup lang="ts" generic="Option extends string">
/**
 * A few choices in one track, the chosen one raised. For switching what a card
 * or the board shows, where separate buttons would read as separate actions.
 */
interface HabitsSegmentsProps {
  options: readonly Option[];
  /** Roomier, for a control standing on the page instead of in a card. */
  large?: boolean;
  /** Spans the line it stands on, in equal shares. */
  block?: boolean;
}

const {
  options,
  large = false,
  block = false,
} = defineProps<HabitsSegmentsProps>();

const chosen = defineModel<Option>({ required: true });

defineSlots<{ default(props: { option: Option }): unknown }>();
</script>

<template>
  <div
    class="items-center rounded-md p-0.5"
    :class="[
      block ? 'flex w-full' : 'inline-flex shrink-0',
      large ? 'bg-card shadow-card backdrop-blur-card' : 'bg-dark-gray-900/35',
    ]"
  >
    <!-- The `after` is for thumbs: the track stays slim, the target does not. -->
    <button
      v-for="option in options"
      :key="option"
      type="button"
      class="relative flex cursor-pointer items-center justify-center gap-1.5 rounded-sm transition-colors duration-150 after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] focus:outline-none focus-visible:ring-2 focus-visible:ring-light"
      :class="[
        large ? 'px-3 py-1 text-control-sm' : 'h-6 px-1.5',
        block && 'flex-1',
        chosen === option
          ? 'bg-light/15 text-light'
          : 'text-accent hover:text-light',
      ]"
      :aria-pressed="chosen === option"
      @click="chosen = option"
    >
      <slot :option="option" />
    </button>
  </div>
</template>

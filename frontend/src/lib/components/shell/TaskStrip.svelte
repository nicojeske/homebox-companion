<script lang="ts">
	/**
	 * Task mode chrome (DESIGN.md, Layout and Move task > Taskbar; spec #39): while a task holds
	 * the scans, a brass strip under the header reads "<Task>: scans go to this task", with an
	 * outlined Done when the task offers one, and the whole screen gets the 3px brass task frame.
	 * The tabs stay. The root layout draws it for `scanRouter.activeTask` on touch devices.
	 */
	import { ScanLine } from 'lucide-svelte';
	import type { ScanTask } from '$lib/scan/router.svelte';
	import { taskStripText } from '$lib/scan/task';
	import { publishHeight } from '$lib/utils/publishHeight';
	import { TOUCH_HIT_AREA } from '$lib/components/partStyles';

	let { task, class: className = '' }: { task: ScanTask; class?: string } = $props();

	// What a screen pins under the strip starts below it (`.below-task-strip`, app.css).
	let strip = $state<HTMLElement | null>(null);
	$effect(() => (strip ? publishHeight(strip, '--task-strip-height') : undefined));
</script>

<div
	bind:this={strip}
	data-testid="task-strip"
	role="status"
	class="z-30 flex items-center gap-sm bg-brass-fill px-lg py-sm font-interface text-label font-extrabold text-on-brass {className}"
>
	<ScanLine size={16} aria-hidden="true" class="shrink-0" />
	<span class="min-w-0 flex-1 truncate">{taskStripText(task.label, task.target)}</span>
	{#if task.done}
		<button
			type="button"
			onclick={() => task.done?.()}
			class="relative shrink-0 rounded-control border border-on-brass px-md py-xs font-extrabold text-on-brass transition-colors hover:bg-on-brass/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-brass {TOUCH_HIT_AREA}"
		>
			Done
		</button>
	{/if}
</div>

<!-- The task frame: a 3px brass inset around the whole screen, above the shell, below the camera -->
<div
	aria-hidden="true"
	data-testid="task-frame"
	style="view-transition-name: task-frame;"
	class="pointer-events-none fixed inset-0 z-modal shadow-task-frame"
></div>

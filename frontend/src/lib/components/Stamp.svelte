<script lang="ts">
	/**
	 * A rubber stamp (DESIGN.md, Components > Rubber stamp): status, always in words, in its one
	 * status ink. Courier Prime 700 15px uppercase, 3px double border, -8deg. On a full card it is
	 * anchored bottom right (FullCard does that via its `stamp` snippet, or pass `anchored`).
	 * `mini`: the 12px, 2px-border, 6deg stamp on an attention card's head line.
	 */
	interface Props {
		status: 'due' | 'overdue' | 'withdrawn';
		/** The words, e.g. "Due 1 Dec 2026", "Overdue · 19 days", "Withdrawn · sold". */
		label: string;
		mini?: boolean;
		/** Position absolutely at the full card's stamp spot (14px right, 30px bottom). */
		anchored?: boolean;
	}

	let { status, label, mini = false, anchored = false }: Props = $props();

	const INK = { due: 'text-due-blue', overdue: 'text-late-red', withdrawn: 'text-withdrawn-grey' };
</script>

<span
	class="inline-block whitespace-nowrap border-current font-record uppercase {INK[status]} {mini
		? 'rotate-6 rounded-tag border-2 px-[6px] py-px text-caption font-bold tracking-[0.04em]'
		: '-rotate-[8deg] rounded-card border-[3px] border-double px-[10px] py-xs text-stamp'} {anchored
		? 'pointer-events-none absolute bottom-[30px] right-[14px]'
		: ''}"
>
	{label}
</span>

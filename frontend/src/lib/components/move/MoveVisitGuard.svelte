<script lang="ts">
	/**
	 * Watches navigation for the Move visit (root layout, so it also works from a detour page):
	 * leaving it with items still waiting or not filed asks first (#213 M7), and leaving ends it.
	 * A reload or closing the tab just drops the waiting items: they are never stored.
	 */
	import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import { resolveNavHref } from '$lib/navigation/config';
	import { moveVisit, type Move } from '$lib/workflows/moveVisit.svelte';

	let asked = $state<{ target: string; message: string } | null>(null);
	let approved = false;

	function moveOf(navigation: {
		from: { url: URL } | null;
		to: { url: URL } | null;
		type: string;
	}): Move | null {
		if (!navigation.to?.url) return null;
		return {
			from: navigation.from?.url?.pathname ?? null,
			to: navigation.to.url.pathname,
			type: navigation.type,
		};
	}

	function question(waiting: number, failed: number): string {
		const parts = [
			waiting
				? `${waiting} ${waiting === 1 ? 'item is' : 'items are'} still waiting for a destination.`
				: '',
			failed ? `${failed} ${failed === 1 ? 'was' : 'were'} not moved.` : '',
		];
		return `${parts.filter(Boolean).join(' ')} Leave anyway?`;
	}

	beforeNavigate((navigation) => {
		const task = moveVisit.task;
		const move = moveOf(navigation);
		if (approved || !task || !move || navigation.willUnload || moveVisit.keeps(move)) return;
		// The finish screen already says what is left over: no second question (#213 M24).
		if (task.finishing && move.from === '/move') return;
		const { waitingCount, notMovedCount } = task;
		if (waitingCount === 0 && notMovedCount === 0) return;
		navigation.cancel();
		const { pathname, search, hash } = navigation.to!.url;
		asked = { target: pathname + search + hash, message: question(waitingCount, notMovedCount) };
	});

	afterNavigate((navigation) => {
		approved = false;
		const move = moveOf(navigation);
		if (move) void moveVisit.navigated(move);
	});

	function leave() {
		const target = asked?.target;
		asked = null;
		approved = true;
		moveVisit.confirmLeave();
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
		if (target) void goto(resolveNavHref(target));
	}

	function stay() {
		asked = null;
		moveVisit.stay();
	}
</script>

<ConfirmDialog
	open={asked !== null}
	title="Not everything is moved"
	message={asked?.message ?? ''}
	confirmLabel="Leave"
	cancelLabel="Stay"
	onConfirm={leave}
	onCancel={stay}
/>

<script lang="ts">
	/**
	 * The phone's camera app behind a button: `open()` takes one shot, Crop & rotate opens on it
	 * (`cameraShot`), and `onphoto` gets the photo once it is accepted. A shot still open there
	 * when this goes away is dropped, so it can't land on what came up instead.
	 */
	import { onDestroy } from 'svelte';
	import { cameraShot } from '$lib/photos/cameraShot.svelte';

	interface Props {
		accept: string;
		onphoto: (file: File) => void;
	}

	let { accept, onphoto }: Props = $props();

	let input = $state<HTMLInputElement | null>(null);
	let waiting: File | null = null;

	export function open(): void {
		input?.click();
	}

	async function taken(event: Event): Promise<void> {
		const target = event.currentTarget as HTMLInputElement;
		const shot = target.files?.[0];
		target.value = ''; // the same file can come again
		if (!shot) return;
		waiting = shot;
		const photo = await cameraShot.review(shot);
		if (waiting === shot) waiting = null;
		if (photo) onphoto(photo);
	}

	onDestroy(() => cameraShot.abandon(waiting));
</script>

<input
	bind:this={input}
	type="file"
	{accept}
	capture="environment"
	class="hidden"
	onchange={taken}
/>

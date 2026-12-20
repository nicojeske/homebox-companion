<script lang="ts">
	import { MapPin, Home, Check } from 'lucide-svelte';
	import type { Location } from '$lib/types';
	import Modal from './Modal.svelte';
	import Button from './Button.svelte';

	interface Props {
		open: boolean;
		mode: 'create' | 'edit';
		location?: Location | null;
		parentLocation?: { id: string; name: string } | null;
		onclose?: () => void;
		onsave: (data: { name: string; description: string; parentId: string | null }) => Promise<void>;
	}

	let {
		open = $bindable(),
		mode,
		location = null,
		parentLocation = null,
		onclose,
		onsave,
	}: Props = $props();

	let name = $state('');
	let description = $state('');
	let saveState = $state<'idle' | 'saving' | 'success' | 'error'>('idle');
	let error = $state('');

	// Reset form when modal opens
	$effect(() => {
		if (open) {
			if (mode === 'edit' && location) {
				name = location.name;
				description = location.description || '';
			} else {
				name = '';
				description = '';
			}
			error = '';
			saveState = 'idle';
		}
	});

	async function handleSubmit(e: Event) {
		e.preventDefault();

		if (!name.trim()) {
			error = 'Name is required';
			return;
		}

		saveState = 'saving';
		error = '';

		try {
			await onsave({
				name: name.trim(),
				description: description.trim(),
				parentId: mode === 'create' ? parentLocation?.id || null : null,
			});

			// Show success state
			saveState = 'success';

			// Close modal after brief delay to show success
			setTimeout(() => {
				open = false;
			}, 800);
		} catch (err) {
			saveState = 'error';
			error = err instanceof Error ? err.message : 'Failed to save location';
		}
	}

	function handleClose() {
		// Prevent closing while saving or showing success
		if (saveState === 'saving' || saveState === 'success') return;
		open = false;
		onclose?.();
	}

	const title = $derived(mode === 'create' ? 'Create Location' : 'Edit Location');
	const isSaving = $derived(saveState === 'saving' || saveState === 'success');
</script>

<Modal bind:open {title} onclose={handleClose}>
	<form onsubmit={handleSubmit} class="space-y-lg">
		{#if mode === 'create' && parentLocation}
			<div class="rounded-card border border-card-edge bg-oak-raised p-md">
				<p class="text-label text-ink-faded">Creating inside:</p>
				<p class="flex items-center gap-sm font-bold text-ink">
					<MapPin class="text-ink-faded" size={16} />
					{parentLocation.name}
				</p>
			</div>
		{:else if mode === 'create'}
			<div class="rounded-card border border-card-edge bg-oak-raised p-md">
				<p class="text-label text-ink-faded">Creating at:</p>
				<p class="flex items-center gap-sm font-bold text-ink">
					<Home class="text-ink-faded" size={16} />
					Root level
				</p>
			</div>
		{/if}

		<div>
			<label for="location-name" class="label">
				Name <span class="text-late-red">*</span>
			</label>
			<input
				id="location-name"
				type="text"
				bind:value={name}
				placeholder="e.g., Living Room, Drawer 1, Shelf A"
				class="input"
				disabled={isSaving}
			/>
		</div>

		<div>
			<label for="location-description" class="label"> Description </label>
			<textarea
				id="location-description"
				bind:value={description}
				placeholder="e.g., Second drawer from top, left side of garage"
				rows="3"
				class="input resize-none"
				disabled={isSaving}
			></textarea>
		</div>

		{#if error}
			<div class="rounded-card border border-late-red bg-late-red/10 p-md">
				<p class="text-label text-late-red">{error}</p>
			</div>
		{/if}

		<div class="flex gap-md pt-sm">
			<Button variant="line" full onclick={handleClose} disabled={isSaving}>Cancel</Button>
			<Button variant="primary" full type="submit" disabled={isSaving || !name.trim()}>
				{#if saveState === 'saving'}
					<span>Saving...</span>
				{:else if saveState === 'success'}
					<Check size={20} />
					<span>Saved!</span>
				{:else}
					<Check size={20} />
					<span>{mode === 'create' ? 'Create Location' : 'Save Changes'}</span>
				{/if}
			</Button>
		</div>
	</form>
</Modal>

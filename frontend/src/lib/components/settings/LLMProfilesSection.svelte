<script lang="ts">
	/**
	 * LLMProfilesSection - Manage AI model profiles.
	 *
	 * Allows users to configure multiple LLM providers and switch between them.
	 */
	import { onMount, onDestroy } from 'svelte';
	import { Plus, Check, Zap, Pencil, Trash2 } from 'lucide-svelte';
	import { llmProfiles, type LLMProfile, type ProfileStatus } from '$lib/api/settings';
	import Button from '$lib/components/Button.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';

	// State
	let profiles = $state<LLMProfile[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let testingProfile = $state<string | null>(null);
	let testResult = $state<{ success: boolean; message: string } | null>(null);

	// Edit modal state
	let showModal = $state(false);
	let editingProfile = $state<LLMProfile | null>(null);
	let formName = $state('');
	let formModel = $state('');
	let formApiKey = $state('');
	let formApiBase = $state('');
	let formStatus = $state<ProfileStatus>('off');

	let saving = $state(false);
	let deletingName = $state<string | null>(null);
	let testTimeoutId: ReturnType<typeof setTimeout> | null = null;

	onMount(async () => {
		await loadProfiles();
	});

	onDestroy(() => {
		if (testTimeoutId) {
			clearTimeout(testTimeoutId);
		}
	});

	async function loadProfiles() {
		loading = true;
		error = null;
		try {
			const result = await llmProfiles.list();
			profiles = result.profiles;
		} catch (e) {
			error = e instanceof Error ? e.message : 'Failed to load profiles';
		} finally {
			loading = false;
		}
	}

	function openCreateModal() {
		editingProfile = null;
		formName = '';
		formModel = '';
		formApiKey = '';
		formApiBase = '';
		formStatus = 'off';
		showModal = true;
	}

	function openEditModal(profile: LLMProfile) {
		editingProfile = profile;
		formName = profile.name;
		formModel = profile.model;
		formApiKey = ''; // Don't pre-fill - user must re-enter
		formApiBase = profile.api_base || '';
		formStatus = profile.status;
		showModal = true;
	}

	function closeModal() {
		showModal = false;
		editingProfile = null;
	}

	async function handleSave() {
		saving = true;
		error = null;
		try {
			if (editingProfile) {
				// Update existing
				await llmProfiles.update(editingProfile.name, {
					new_name: formName !== editingProfile.name ? formName : undefined,
					model: formModel,
					api_key: formApiKey || undefined, // undefined = keep existing, value = set new
					api_base: formApiBase || null,
					status: formStatus,
				});
			} else {
				// Create new
				await llmProfiles.create({
					name: formName,
					model: formModel,
					api_key: formApiKey || undefined,
					api_base: formApiBase || undefined,
					status: formStatus,
				});
			}
			await loadProfiles();
			closeModal();
		} catch (e) {
			error = e instanceof Error ? e.message : 'Failed to save profile';
		} finally {
			saving = false;
		}
	}

	function handleDelete(name: string) {
		deletingName = name;
	}

	async function confirmDelete() {
		const name = deletingName;
		deletingName = null;
		if (!name) return;
		error = null;
		try {
			await llmProfiles.delete(name);
			await loadProfiles();
		} catch (e) {
			error = e instanceof Error ? e.message : 'Failed to delete profile';
		}
	}

	async function handleActivate(name: string) {
		error = null;
		try {
			await llmProfiles.activate(name);
			await loadProfiles();
		} catch (e) {
			error = e instanceof Error ? e.message : 'Failed to activate profile';
		}
	}

	async function handleTest(name: string) {
		testingProfile = name;
		testResult = null;
		try {
			const result = await llmProfiles.test(name);
			testResult = result;
			// Auto-clear after 5 seconds
			if (testTimeoutId) clearTimeout(testTimeoutId);
			testTimeoutId = setTimeout(() => {
				if (testResult?.message === result.message) testResult = null;
				testTimeoutId = null;
			}, 5000);
		} catch (e) {
			testResult = { success: false, message: e instanceof Error ? e.message : 'Test failed' };
		} finally {
			testingProfile = null;
		}
	}

	/** Status in words on a tag pill; Primary is set darker, Off fades (no status ink: none fits). */
	const STATUS_LABEL: Record<ProfileStatus, string> = {
		primary: 'Primary',
		fallback: 'Fallback',
		off: 'Off',
	};

	function statusPillClass(status: ProfileStatus): string {
		switch (status) {
			case 'primary':
				return 'border-ink-faded text-ink';
			case 'fallback':
				return 'border-card-edge text-ink-faded';
			default:
				return 'border-dashed border-ink-pencil text-ink-pencil';
		}
	}

	const ICON_BUTTON = 'btn-icon-touch disabled:cursor-not-allowed disabled:opacity-50';
</script>

<section aria-labelledby="settings-ai-models" class="font-interface">
	<SectionTab
		id="settings-ai-models"
		label="AI models"
		count={loading ? undefined : profiles.length}
	/>

	{#if error}
		<p
			class="mb-sm rounded-control border border-late-red bg-oak-raised p-md text-label text-late-red"
			role="alert"
		>
			{error}
		</p>
	{/if}

	{#if testResult}
		<p
			class="mb-sm rounded-control border bg-oak-raised p-md text-label {testResult.success
				? 'border-card-edge text-ink'
				: 'border-late-red text-late-red'}"
			role="status"
		>
			{testResult.message}
		</p>
	{/if}

	{#if loading}
		<div
			class="flex min-h-[92px] items-center justify-center rounded-card border border-card-edge bg-card-stock"
		>
			<span
				class="h-6 w-6 rounded-round border-2 border-card-edge border-t-ink-faded motion-safe:animate-spin"
				role="status"
				aria-label="Loading models"
			></span>
		</div>
	{:else if profiles.length === 0}
		<div class="rounded-card border border-dashed border-ink-pencil bg-card-stock p-gutter">
			<p class="text-body text-ink">No AI models set up yet.</p>
			<p class="text-label text-ink-faded">Add a model to turn on the AI features.</p>
		</div>
	{:else}
		<ul
			class="divide-y divide-ruled-line rounded-card border border-card-edge bg-card-stock px-md py-hairline"
		>
			{#each profiles as profile (profile.name)}
				<li class="flex min-h-[64px] items-center gap-sm py-sm">
					<div class="min-w-0 flex-1">
						<div class="flex flex-wrap items-center gap-x-sm gap-y-xs">
							<span class="break-all font-record text-typed-entry text-ink">{profile.name}</span>
							<span
								class="rounded-tag border px-[6px] text-caption {statusPillClass(profile.status)}"
							>
								{STATUS_LABEL[profile.status]}
							</span>
						</div>
						<p class="truncate text-label text-ink-faded">{profile.model}</p>
						{#if profile.api_base}
							<p class="truncate text-caption font-normal text-ink-pencil">{profile.api_base}</p>
						{/if}
					</div>
					<div class="-mr-sm flex shrink-0 items-center">
						{#if profile.status !== 'primary'}
							<button
								type="button"
								class={ICON_BUTTON}
								title="Make primary"
								aria-label="Make {profile.name} the primary model"
								onclick={() => handleActivate(profile.name)}
							>
								<Check size={18} />
							</button>
						{/if}
						<button
							type="button"
							class={ICON_BUTTON}
							title="Test connection"
							aria-label="Test connection to {profile.name}"
							disabled={testingProfile === profile.name}
							onclick={() => handleTest(profile.name)}
						>
							{#if testingProfile === profile.name}
								<span
									class="h-4 w-4 rounded-round border-2 border-card-edge border-t-ink-faded motion-safe:animate-spin"
								></span>
							{:else}
								<Zap size={18} />
							{/if}
						</button>
						<button
							type="button"
							class={ICON_BUTTON}
							title="Edit"
							aria-label="Edit {profile.name}"
							onclick={() => openEditModal(profile)}
						>
							<Pencil size={18} />
						</button>
						<button
							type="button"
							class="{ICON_BUTTON} hover:text-late-red"
							title="Delete"
							aria-label="Delete {profile.name}"
							onclick={() => handleDelete(profile.name)}
						>
							<Trash2 size={18} />
						</button>
					</div>
				</li>
			{/each}
		</ul>
	{/if}

	<div class="mt-xs">
		<Button variant="text" onclick={openCreateModal}>
			<Plus size={16} />
			Add model
		</Button>
	</div>
</section>

<!-- Modal -->
<Modal
	bind:open={showModal}
	title={editingProfile ? 'Edit model' : 'New model'}
	onclose={closeModal}
>
	<form
		class="space-y-lg font-interface"
		onsubmit={(e) => {
			e.preventDefault();
			handleSave();
		}}
	>
		<div>
			<label for="profile-name" class="label"> Name </label>
			<input
				id="profile-name"
				type="text"
				bind:value={formName}
				required
				placeholder="e.g., openai-prod"
				class="input"
			/>
		</div>

		<div>
			<label for="profile-model" class="label"> Model </label>
			<input
				id="profile-model"
				type="text"
				bind:value={formModel}
				required
				placeholder="e.g., gpt-4o, ollama/mistral"
				class="input"
			/>
			<p class="mt-xs text-caption font-normal text-ink-pencil">
				LiteLLM model format: gpt-4o, claude-3-opus, ollama/mistral
			</p>
		</div>

		<div>
			<label for="profile-api-key" class="label"> API Key </label>
			<input
				id="profile-api-key"
				type="password"
				bind:value={formApiKey}
				placeholder={editingProfile?.has_api_key ? '••••••••' : 'sk-...'}
				class="input"
			/>
			{#if editingProfile}
				<p class="mt-xs text-caption font-normal text-ink-pencil">
					Leave blank to keep existing key
				</p>
			{/if}
		</div>

		<div>
			<label for="profile-api-base" class="label">
				API Base URL <span class="text-ink-pencil">(optional)</span>
			</label>
			<input
				id="profile-api-base"
				type="text"
				bind:value={formApiBase}
				placeholder="e.g., http://localhost:11434"
				class="input"
			/>
		</div>

		<div>
			<label for="profile-status" class="label"> Status </label>
			<select id="profile-status" bind:value={formStatus} class="input">
				<option value="primary">Primary</option>
				<option value="fallback">Fallback</option>
				<option value="off">Off</option>
			</select>
			<p class="mt-xs text-caption font-normal text-ink-pencil">
				{#if formStatus === 'primary'}
					Primary model used for all AI features
				{:else if formStatus === 'fallback'}
					Used automatically if the primary model fails
				{:else}
					Profile saved but not in use
				{/if}
			</p>
		</div>

		<div class="flex items-center justify-end gap-md border-t border-ruled-line pt-md">
			<Button variant="text" onclick={closeModal} type="button">Cancel</Button>
			<Button variant="primary" type="submit" disabled={saving} loading={saving}>
				{saving ? 'Saving…' : 'Save model'}
			</Button>
		</div>
	</form>
</Modal>

<ConfirmDialog
	open={deletingName !== null}
	title="Delete this model?"
	message={`The profile "${deletingName ?? ''}" is removed from this server.`}
	confirmLabel="Delete model"
	danger
	onConfirm={confirmDelete}
	onCancel={() => (deletingName = null)}
/>

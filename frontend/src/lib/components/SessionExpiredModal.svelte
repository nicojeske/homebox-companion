<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { CircleAlert, Lock } from 'lucide-svelte';
	import { auth } from '$lib/api';
	import { authStore } from '$lib/stores/auth.svelte';
	import { collectionStore } from '$lib/stores/collection.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { resetLocationState } from '$lib/stores/locations.svelte';
	import { shelfSession } from '$lib/workflows/shelfSession.svelte';
	import { authLogger as log } from '$lib/utils/logger';
	import Button from './Button.svelte';
	import Modal from './Modal.svelte';
	import HeadLine from './HeadLine.svelte';

	let email = $state('');
	let password = $state('');
	let isSubmitting = $state(false);
	let errorMessage = $state('');

	// Derive sessionExpired from authStore for reactive template usage
	let sessionExpired = $derived(authStore.sessionExpired);

	async function handleSubmit(e: Event) {
		e.preventDefault();

		if (!email || !password) {
			errorMessage = 'Please enter email and password';
			return;
		}

		isSubmitting = true;
		errorMessage = '';

		try {
			const response = await auth.login(email, password);
			// With the email: somebody else signing in here must not get the running Move visit.
			authStore.setAuthenticatedState(response.token, new Date(response.expires_at), email);
			// And their own collection, if they do not have the one that was open.
			await collectionStore.fetchGroups();
			// Reset form
			email = '';
			password = '';
			// Confirm session restoration to the user
			showToast('Session restored — you can continue where you left off', 'success');
			log.info('Re-authentication successful, session restored');
		} catch (error) {
			log.error('Re-authentication failed:', error);
			errorMessage =
				error instanceof Error ? error.message : 'Login failed. Please check your credentials.';
		} finally {
			isSubmitting = false;
		}
	}

	function handleLogout() {
		void shelfSession.discard();
		resetLocationState();
		authStore.logout();
		goto(resolve('/login'));
	}

	// Prevent closing the modal (session expired is non-dismissable)
	function preventClose() {
		// Do nothing - modal should not be closable
	}
</script>

<Modal open={sessionExpired} onclose={preventClose}>
	<!-- Header -->
	<HeadLine inset={false} class="mb-lg pb-md">
		<div class="flex items-center gap-md">
			<div class="rounded-round bg-tab-ledge p-sm text-ink">
				<CircleAlert size={20} />
			</div>
			<div>
				<h3 class="text-section-tab font-bold">Session expired</h3>
				<p class="text-label text-ink-faded">Please log in again to continue</p>
			</div>
		</div>
	</HeadLine>

	<!-- Form -->
	<form class="space-y-lg" onsubmit={handleSubmit}>
		{#if errorMessage}
			<div
				class="rounded-control border border-late-red bg-card-stock p-md text-body text-late-red"
				role="alert"
			>
				{errorMessage}
			</div>
		{/if}

		<div>
			<label for="reauth-email" class="label">Email</label>
			<input
				type="email"
				id="reauth-email"
				bind:value={email}
				placeholder="Enter your email"
				required
				disabled={isSubmitting}
				autocomplete="email"
				class="input"
			/>
		</div>

		<div>
			<label for="reauth-password" class="label">Password</label>
			<input
				type="password"
				id="reauth-password"
				bind:value={password}
				placeholder="Enter your password"
				required
				disabled={isSubmitting}
				autocomplete="current-password"
				class="input"
			/>
		</div>

		<div class="flex flex-col gap-sm pt-sm">
			<Button type="submit" variant="primary" full loading={isSubmitting}>
				<Lock size={20} />
				<span>Sign in</span>
			</Button>

			<Button variant="text" full onclick={handleLogout} disabled={isSubmitting}>
				Sign out and return to login page
			</Button>
		</div>
	</form>
</Modal>

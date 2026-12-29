<script lang="ts">
	import { Eye, EyeOff, ArrowRight } from 'lucide-svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { returnToFromSearch } from '$lib/navigation/returnTo';
	import { resolveNavHref } from '$lib/navigation/config';
	import { auth, getConfig, setDemoMode } from '$lib/api';
	import { authStore } from '$lib/stores/auth.svelte';
	import { collectionStore } from '$lib/stores/collection.svelte';
	import { showToast, setLoading } from '$lib/stores/ui.svelte';
	import { authLogger as log } from '$lib/utils/logger';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import Button from '$lib/components/Button.svelte';
	import IndexCard from '$lib/components/IndexCard.svelte';
	import Loader from '$lib/components/Loader.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { onMount } from 'svelte';

	let email = $state('');
	let password = $state('');
	let isSubmitting = $state(false);
	let showPassword = $state(false);
	let isCheckingAuth = $state(true); // Show loading during auth check

	// Redirect if already authenticated, or auto-fill demo credentials
	onMount(async () => {
		try {
			// Wait for auth initialization to complete to avoid race conditions
			// where we check isAuthenticated before initializeAuth clears expired tokens
			await getInitPromise();

			// Check if token exists and validate it before redirecting
			if (authStore.isAuthenticated) {
				log.debug('Token found, validating before redirect...');
				const result = await auth.validateToken();
				if (result.valid) {
					log.debug('Token valid, redirecting');
					goToReturnTarget();
					return;
				} else {
					log.debug('Token invalid, expired, or validation failed - clearing auth state');
					// Token is invalid - clear it so user can log in
					authStore.logout({ expired: true });
				}
			}

			// Check if in demo mode and auto-fill credentials
			try {
				const config = await getConfig();
				setDemoMode(config.is_demo_mode, config.demo_mode_explicit);
				if (config.is_demo_mode) {
					email = 'demo@example.com';
					password = 'demo';
				}
			} catch (error) {
				// If config fetch fails, just continue without auto-fill
				log.debug('Failed to fetch config (demo mode check):', error);
			}
		} finally {
			// Auth check complete, show login form
			isCheckingAuth = false;
		}
	});

	function goToReturnTarget() {
		// resolveNavHref() wraps resolve(); returnToFromSearch() only yields in-app paths
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		goto(resolveNavHref(returnToFromSearch(page.url.search)));
	}

	async function handleSubmit(e: Event) {
		e.preventDefault();

		if (!email || !password) {
			showToast('Please enter email and password', 'warning');
			return;
		}

		isSubmitting = true;
		setLoading(true, 'Signing in...');

		try {
			const response = await auth.login(email, password);
			authStore.setAuthenticatedState(response.token, new Date(response.expires_at), email);
			await collectionStore.fetchGroups();
			goToReturnTarget();
		} catch (error) {
			log.error('Login failed:', error);
			showToast(
				error instanceof Error ? error.message : 'Login failed. Please check your credentials.',
				'error'
			);
		} finally {
			isSubmitting = false;
			setLoading(false);
		}
	}

	function togglePasswordVisibility() {
		showPassword = !showPassword;
	}
</script>

<svelte:head>
	<title>Login - Homebox Companion</title>
</svelte:head>

<div class="animate-in mx-auto w-full max-w-sm pb-isolate pt-section font-interface text-ink">
	{#if isCheckingAuth}
		<!-- Loading state during auth check -->
		<div class="py-isolate">
			<Loader message="Loading…" />
		</div>
	{:else}
		<h1 class="text-headline text-ink">Welcome back</h1>
		<p class="mb-section mt-xs text-body text-ink-faded">
			Sign in with your Homebox account to open the catalogue.
		</p>

		<!-- The sign-in card: an index card with the form typed below the red rule -->
		<IndexCard>
			{#snippet head()}
				<span class="text-section-tab font-bold">Sign in</span>
			{/snippet}
			{#snippet aside()}
				<span class="text-caption text-ink-pencil">Homebox</span>
			{/snippet}

			<form class="space-y-lg pt-sm" onsubmit={handleSubmit}>
				<div>
					<label for="email" class="label">Email</label>
					<input
						type="email"
						id="email"
						bind:value={email}
						placeholder="you@example.com"
						required
						autocomplete="email"
						class="input"
					/>
				</div>

				<div>
					<label for="password" class="label">Password</label>
					<div class="relative">
						<input
							type={showPassword ? 'text' : 'password'}
							id="password"
							bind:value={password}
							placeholder="Your password"
							required
							autocomplete="current-password"
							class="input pr-isolate"
						/>
						<button
							type="button"
							onclick={togglePasswordVisibility}
							class="absolute inset-y-0 right-0 flex w-touch items-center justify-center rounded-control text-ink-faded transition-colors hover:text-ink {FOCUS_RING}"
							aria-label={showPassword ? 'Hide password' : 'Show password'}
							aria-pressed={showPassword}
						>
							{#if showPassword}
								<EyeOff size={20} />
							{:else}
								<Eye size={20} />
							{/if}
						</button>
					</div>
				</div>

				<Button type="submit" variant="primary" full loading={isSubmitting}>
					<span>Sign in</span>
					<ArrowRight size={20} />
				</Button>
			</form>
		</IndexCard>
	{/if}
</div>

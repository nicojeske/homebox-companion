<script lang="ts">
	/**
	 * Chat page - Main conversational assistant interface
	 *
	 * Layout follows the Capture page pattern:
	 * - Main scrollable content area with pb-28 padding
	 * - Fixed input pinned to bottom (above navigation) using bottom-nav-offset
	 */
	import { onMount, untrack } from 'svelte';
	import { applyRouteGuard } from '$lib/utils/routeGuard';
	import { chatStore } from '$lib/stores/chat.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { getIsDemoModeExplicit, setDemoMode, getConfig } from '$lib/api/settings';
	import { createLogger } from '$lib/utils/logger';
	import { MapPin, Tag, Archive, ChevronRight } from 'lucide-svelte';
	import ChatMessage from '$lib/components/ChatMessage.svelte';
	import ChatInput from '$lib/components/ChatInput.svelte';
	import ApprovalModal from '$lib/components/ApprovalModal.svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import IndexCard from '$lib/components/IndexCard.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';

	const log = createLogger({ prefix: 'ChatPage' });

	let messagesContainer: HTMLDivElement | null = $state(null);
	let isEnabled = $state(true);
	let isDemoMode = $state(false);
	let approvalModalOpen = $state(false);
	let confirmClearOpen = $state(false);

	const SUGGESTIONS = [
		{ icon: MapPin, text: 'What locations do I have?' },
		{ icon: Tag, text: 'List my tags' },
		{ icon: Archive, text: 'How many items are in my inventory?' },
	];

	// Terminal-style auto-scroll: only scroll if user hasn't scrolled up
	let userHasScrolledUp = $state(false);
	const SCROLL_THRESHOLD = 50; // pixels from bottom to consider "at bottom"

	// Find the last assistant message index for showing approval badge
	const lastAssistantIndex = $derived.by(() => {
		for (let i = chatStore.messages.length - 1; i >= 0; i--) {
			if (chatStore.messages[i].role === 'assistant') {
				return i;
			}
		}
		return -1;
	});

	// Check if container is scrolled to bottom
	function isAtBottom(container: HTMLElement): boolean {
		return container.scrollHeight - container.scrollTop - container.clientHeight < SCROLL_THRESHOLD;
	}

	// Scroll to bottom helper
	function scrollToBottom() {
		if (messagesContainer) {
			messagesContainer.scrollTop = messagesContainer.scrollHeight;
		}
	}

	// Handle user scroll - detect if they've scrolled up from bottom
	function handleScroll(event: Event) {
		const container = event.target as HTMLElement;
		if (!container) return;

		const atBottom = isAtBottom(container);
		if (atBottom && userHasScrolledUp) {
			// User scrolled back to bottom - re-enable auto-scroll
			userHasScrolledUp = false;
			log.debug('User scrolled to bottom, re-enabling auto-scroll');
		} else if (!atBottom && !userHasScrolledUp && chatStore.isStreaming) {
			// User scrolled up during streaming - disable auto-scroll
			userHasScrolledUp = true;
			log.debug('User scrolled up, disabling auto-scroll');
		}
	}

	// Auto-scroll when new messages arrive
	$effect(() => {
		const messageCount = chatStore.messages.length;
		if (messagesContainer && messageCount > 0 && !userHasScrolledUp) {
			requestAnimationFrame(scrollToBottom);
		}
	});

	// Auto-scroll during streaming (tracks content changes)
	$effect(() => {
		// Access streaming message content to trigger reactivity
		const lastMessage = chatStore.messages[chatStore.messages.length - 1];
		const streamingContent = lastMessage?.content;
		const isStreaming = chatStore.isStreaming;

		if (messagesContainer && isStreaming && streamingContent && !userHasScrolledUp) {
			requestAnimationFrame(scrollToBottom);
		}
	});

	// Show errors as toast notifications instead of banner
	$effect(() => {
		const error = chatStore.error;
		if (error) {
			showToast(error, 'error');
			// Use untrack to avoid re-triggering this effect when clearing
			untrack(() => chatStore.clearError());
		}
	});

	onMount(async () => {
		log.info('Chat page mounted');

		// Wait for auth initialization to complete to avoid race conditions
		// where we check isAuthenticated before initializeAuth clears expired tokens
		await getInitPromise();

		// Redirect if not authenticated
		if (!applyRouteGuard({ auth: true })) return;

		// Ensure demo mode state is initialized before checking it
		// (guards against race condition where this page mounts before layout's config fetch completes)
		try {
			const config = await getConfig();
			setDemoMode(config.is_demo_mode, config.demo_mode_explicit);
		} catch (error) {
			log.debug('Failed to fetch config:', error);
		}

		// Check if in explicit demo mode (HBC_DEMO_MODE env var) - chat is disabled
		isDemoMode = getIsDemoModeExplicit();
		if (isDemoMode) {
			isEnabled = false;
			log.debug('Chat disabled: explicit demo mode (HBC_DEMO_MODE=true)');
			return;
		}

		isEnabled = await chatStore.checkEnabled();
		log.debug(`Chat enabled: ${isEnabled}`);
		if (isEnabled) {
			// Validate session state with backend - clears local messages if backend was reset
			await chatStore.validateSession();

			await chatStore.refreshPendingApprovals();
			log.debug(`Pending approvals: ${chatStore.pendingApprovals.length}`);
		}
	});

	function handleClearHistory() {
		confirmClearOpen = true;
	}

	async function confirmClearHistory() {
		confirmClearOpen = false;
		log.info('Clearing chat history');
		await chatStore.clearHistory();
		log.debug('Chat history cleared');
	}

	function handleOpenApprovals() {
		approvalModalOpen = true;
	}
</script>

<svelte:head>
	<title>Chat | Homebox Companion</title>
</svelte:head>

<!-- Main content area with bottom padding for the fixed input -->
<div class="page-content font-interface text-ink">
	{#if !isEnabled}
		<!-- Disabled state: an index card that says why, in words -->
		<div class="mx-auto max-w-md pt-section">
			{#if isDemoMode}
				<IndexCard title="Chat is off in the demo">
					<p class="text-body text-ink">Chat is disabled in demo mode to prevent misuse.</p>
					<p class="text-label text-ink-faded">
						To use chat, set up your own instance with your own API key.
					</p>
				</IndexCard>
			{:else}
				<IndexCard title="Chat is turned off">
					<p class="text-body text-ink">The chat feature is disabled on this server.</p>
					<p class="text-label text-ink-faded">
						Turn it on by setting <code
							class="rounded-tag bg-oak-raised px-xs font-record text-call-number text-ink"
							>HBC_CHAT_ENABLED=true</code
						>
					</p>
				</IndexCard>
			{/if}
		</div>
	{:else}
		<!-- Messages area -->
		<div class="min-h-[50vh]" bind:this={messagesContainer} onscroll={handleScroll}>
			{#if chatStore.messages.length === 0}
				<div class="mx-auto max-w-md">
					<IndexCard title="Ask about your things">
						<p class="text-body text-ink">Ask about your inventory, locations or items.</p>
					</IndexCard>

					<SectionTab label="Try asking" />
					<ul class="rounded-card border border-card-edge bg-card-stock px-md py-hairline">
						{#each SUGGESTIONS as suggestion, i (suggestion.text)}
							{@const Icon = suggestion.icon}
							<li class={i > 0 ? 'border-t border-ruled-line' : ''}>
								<button
									type="button"
									class="flex min-h-button-primary w-full items-center gap-md rounded-control text-left text-body text-ink transition-colors hover:text-brass-ink {FOCUS_RING}"
									onclick={() => chatStore.sendMessage(suggestion.text)}
								>
									<Icon size={18} class="shrink-0 text-ink-faded" />
									<span class="flex-1">{suggestion.text}</span>
									<ChevronRight size={16} class="shrink-0 text-ink-pencil" />
								</button>
							</li>
						{/each}
					</ul>
				</div>
			{:else}
				<div class="mx-auto flex max-w-2xl flex-col gap-md py-xs" aria-live="polite">
					{#each chatStore.messages as message, index (message.id)}
						<ChatMessage
							{message}
							pendingApprovalCount={index === lastAssistantIndex
								? chatStore.pendingApprovals.length
								: 0}
							onOpenApprovals={handleOpenApprovals}
						/>
					{/each}
				</div>
			{/if}
		</div>
	{/if}
</div>

<!-- Input bar: fixed above the tab bar on the phone, pinned to the foot of the pane when wide -->
{#if isEnabled}
	<div class="chat-input-keyboard-aware px-gutter">
		<ChatInput hasMessages={chatStore.messages.length > 0} onClearHistory={handleClearHistory} />
	</div>
{/if}

<!-- Approval Modal -->
<ApprovalModal bind:open={approvalModalOpen} approvals={chatStore.pendingApprovals} />

<ConfirmDialog
	open={confirmClearOpen}
	title="Clear chat history?"
	message="Every message in this conversation is removed. Pending approvals go with it."
	confirmLabel="Clear history"
	danger
	onConfirm={confirmClearHistory}
	onCancel={() => (confirmClearOpen = false)}
/>

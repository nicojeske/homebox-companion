<script lang="ts">
	/**
	 * ChatInput - Text input for sending chat messages
	 *
	 * Auto-resizing textarea with send button.
	 * Disabled while streaming.
	 */
	import { Send, Square } from 'lucide-svelte';
	import { chatStore } from '../stores/chat.svelte';
	import { FOCUS_RING } from './partStyles';

	interface Props {
		hasMessages?: boolean;
		onClearHistory?: () => void;
	}

	let { hasMessages = false, onClearHistory }: Props = $props();

	let inputValue = $state('');
	let textareaRef: HTMLTextAreaElement | null = $state(null);

	const isDisabled = $derived(chatStore.isStreaming || !inputValue.trim());

	function handleSubmit() {
		if (isDisabled) return;

		chatStore.sendMessage(inputValue.trim());
		inputValue = '';

		// Reset textarea height
		if (textareaRef) {
			textareaRef.style.height = 'auto';
		}
	}

	function handleCancel() {
		chatStore.cancelStreaming();
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'Enter' && !event.shiftKey) {
			event.preventDefault();
			handleSubmit();
		}
	}

	function handleInput() {
		// Auto-resize textarea
		if (textareaRef) {
			textareaRef.style.height = 'auto';
			textareaRef.style.height = Math.min(textareaRef.scrollHeight, 120) + 'px';
		}
	}
</script>

<form
	class="mx-auto flex w-full max-w-2xl flex-col py-sm font-interface lg:border-t lg:border-card-edge lg:pb-md"
	onsubmit={(e) => {
		e.preventDefault();
		handleSubmit();
	}}
>
	<div
		class="flex min-h-[50px] items-end gap-xs rounded-control border border-card-edge bg-oak-raised p-[3px] transition-colors duration-150 focus-within:border-brass-ink"
	>
		{#if chatStore.isStreaming}
			<div
				class="flex min-h-touch flex-1 items-center px-md text-label text-ink-faded"
				role="status"
			>
				<span
					>Assistant is responding<span class="typing-ellipsis" aria-hidden="true"
						><span>.</span><span>.</span><span>.</span></span
					></span
				>
			</div>
		{:else}
			<textarea
				bind:this={textareaRef}
				bind:value={inputValue}
				onkeydown={handleKeydown}
				oninput={handleInput}
				placeholder="Ask about your inventory…"
				rows="1"
				autocomplete="off"
				aria-label="Chat message input"
				class="max-h-[120px] min-h-touch flex-1 resize-none border-0 bg-transparent px-md py-[11px] text-body text-ink outline-none placeholder:text-ink-faded"
			></textarea>
		{/if}

		{#if hasMessages && onClearHistory && !chatStore.isStreaming}
			<button
				type="button"
				onclick={onClearHistory}
				aria-label="Clear chat history"
				class="min-h-touch shrink-0 rounded-control px-sm text-label font-semibold text-brass-ink transition-colors hover:bg-brass-ink/10 {FOCUS_RING}"
			>
				Clear
			</button>
		{/if}

		{#if chatStore.isStreaming}
			<button
				type="button"
				onclick={handleCancel}
				aria-label="Stop generating"
				title="Stop generating"
				class="flex h-touch w-touch shrink-0 items-center justify-center rounded-control border-[1.5px] border-brass-ink text-brass-ink transition-colors hover:bg-brass-ink/10 {FOCUS_RING}"
			>
				<Square size={14} fill="currentColor" />
			</button>
		{/if}

		<button
			type="submit"
			disabled={isDisabled}
			aria-label="Send message"
			title="Send"
			class="flex h-touch w-touch shrink-0 items-center justify-center rounded-control bg-brass-fill text-on-brass transition-colors hover:bg-brass-fill/90 disabled:cursor-not-allowed disabled:bg-card-edge disabled:text-ink-pencil {FOCUS_RING}"
		>
			{#if chatStore.isStreaming}
				<span class="loading-spinner" aria-hidden="true"></span>
			{:else}
				<Send size={18} />
			{/if}
		</button>
	</div>
</form>

<style>
	.loading-spinner {
		@apply h-4 w-4 rounded-round border-2 border-current border-t-transparent motion-safe:animate-spin;
	}

	/* Animated typing ellipsis - classic sequential fade */
	.typing-ellipsis {
		display: inline;
		letter-spacing: 0.05em;
	}

	.typing-ellipsis > span {
		display: inline-block;
		opacity: 0;
		animation: typing-fade 1.4s infinite;
	}

	.typing-ellipsis > span:nth-child(1) {
		animation-delay: 0s;
	}

	.typing-ellipsis > span:nth-child(2) {
		animation-delay: 0.2s;
	}

	.typing-ellipsis > span:nth-child(3) {
		animation-delay: 0.4s;
	}

	@keyframes typing-fade {
		0%,
		20% {
			opacity: 0;
		}
		40% {
			opacity: 1;
		}
		60%,
		100% {
			opacity: 1;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.typing-ellipsis > span {
			animation: none;
			opacity: 1;
		}
	}
</style>

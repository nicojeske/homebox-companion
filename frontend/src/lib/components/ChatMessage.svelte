<script lang="ts">
	/**
	 * ChatMessage - Displays a single chat message bubble
	 *
	 * Your messages sit right on raised oak; the assistant's replies sit left on card stock.
	 * Shows approval badge inside the bubble when there are pending actions.
	 * Groups tools and executed actions with counters (x2, x3, etc.).
	 */
	import { onDestroy } from 'svelte';
	import { ChevronRight, Check, Copy, ShieldCheck } from 'lucide-svelte';
	import { FOCUS_RING, TOUCH_HIT_AREA } from './partStyles';
	import type { ChatMessage as ChatMessageType, ToolResult } from '../stores/chat.svelte';
	import { renderMarkdown } from '../markdown';

	interface Props {
		message: ChatMessageType;
		pendingApprovalCount?: number;
		onOpenApprovals?: () => void;
	}

	let { message, pendingApprovalCount = 0, onOpenApprovals }: Props = $props();

	const isUser = $derived(message.role === 'user');
	const hasToolResults = $derived(message.toolResults && message.toolResults.length > 0);
	const hasExecutedActions = $derived(
		message.executedActions && message.executedActions.length > 0
	);
	const showApprovalBadge = $derived(!isUser && pendingApprovalCount > 0);

	// Track timeout for cleanup on component destroy
	let copyTimeoutId: ReturnType<typeof setTimeout> | null = null;

	// Total tool count for unified display (read-only + executed)
	const totalToolCount = $derived(
		(message.toolResults?.length ?? 0) + (message.executedActions?.length ?? 0)
	);

	// Group tool results by tool name with count
	interface GroupedTool {
		toolName: string;
		count: number;
		success: boolean;
		isExecuting: boolean;
	}

	const groupedToolResults = $derived.by(() => {
		if (!message.toolResults || message.toolResults.length === 0) return [];

		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- local variable in pure derivation
		const groups = new Map<string, { count: number; results: ToolResult[] }>();
		for (const result of message.toolResults) {
			const existing = groups.get(result.tool);
			if (existing) {
				existing.count++;
				existing.results.push(result);
			} else {
				groups.set(result.tool, { count: 1, results: [result] });
			}
		}

		const grouped: GroupedTool[] = [];
		for (const [toolName, { count, results }] of groups) {
			// Tool is executing if any instance is executing
			const isExecuting = results.some((r) => r.isExecuting);
			// Tool is successful if all completed instances are successful
			const completedResults = results.filter((r) => !r.isExecuting);
			const success = completedResults.length > 0 && completedResults.every((r) => r.success);
			grouped.push({ toolName, count, success, isExecuting });
		}
		return grouped;
	});

	// Group executed actions by tool name with count
	// Show entity names when available, group only when missing
	interface GroupedAction {
		toolName: string;
		entityName?: string;
		successCount: number;
		failCount: number;
		rejectCount: number;
	}

	const groupedExecutedActions = $derived.by(() => {
		if (!message.executedActions || message.executedActions.length === 0) return [];

		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- local variable in pure derivation
		const groups = new Map<
			string,
			{ entityName?: string; successCount: number; failCount: number; rejectCount: number }
		>();
		for (const action of message.executedActions) {
			// Group by tool name + entity name (or just tool name if no entity)
			// Trim to handle empty/whitespace-only entity names
			const groupKey = action.entityName?.trim()
				? `${action.toolName}::${action.entityName}`
				: action.toolName;
			const existing = groups.get(groupKey);
			if (existing) {
				if (action.rejected) existing.rejectCount++;
				else if (action.success) existing.successCount++;
				else existing.failCount++;
			} else {
				groups.set(groupKey, {
					entityName: action.entityName,
					successCount: action.rejected ? 0 : action.success ? 1 : 0,
					failCount: action.rejected ? 0 : action.success ? 0 : 1,
					rejectCount: action.rejected ? 1 : 0,
				});
			}
		}

		const grouped: GroupedAction[] = [];
		for (const [groupKey, { entityName, successCount, failCount, rejectCount }] of groups) {
			// Extract tool name from the group key
			const toolName = groupKey.includes('::') ? groupKey.split('::')[0] : groupKey;
			grouped.push({
				toolName,
				entityName,
				successCount,
				failCount,
				rejectCount,
			});
		}
		return grouped;
	});

	// Executed action stats for fallback display
	const executedActionStats = $derived.by(() => {
		if (!message.executedActions || message.executedActions.length === 0) {
			return { total: 0, success: 0, rejected: 0, allSuccess: true };
		}
		const total = message.executedActions.length;
		const success = message.executedActions.filter((a) => a.success && !a.rejected).length;
		const rejected = message.executedActions.filter((a) => a.rejected).length;
		return { total, success, rejected, allSuccess: success === total };
	});

	// Copy button state
	let copySuccess = $state(false);

	async function handleCopy() {
		if (!message.content) return;
		try {
			await navigator.clipboard.writeText(message.content);
			copySuccess = true;
			// Clear any existing timeout and set new one
			if (copyTimeoutId) clearTimeout(copyTimeoutId);
			copyTimeoutId = setTimeout(() => {
				copySuccess = false;
				copyTimeoutId = null;
			}, 2000);
		} catch (e) {
			console.error('Copy failed:', e);
		}
	}

	// Cleanup timeout on component destroy to prevent memory leaks
	onDestroy(() => {
		if (copyTimeoutId) clearTimeout(copyTimeoutId);
	});

	// Memoized markdown rendering with GFM support and sanitization
	const renderedContent = $derived.by(() => {
		if (isUser || !message.content) return '';
		try {
			return renderMarkdown(message.content);
		} catch (e) {
			console.error('Markdown render failed:', e);
			return message.content; // fallback to raw text
		}
	});

	// Tool pills: the words and glyph carry the outcome; only a failure takes an ink (Late Red)
	type BadgeVariant = 'success' | 'error' | 'rejected' | 'running';
	const badgeStyles: Record<BadgeVariant, string> = {
		success: '',
		error: 'border-late-red text-late-red',
		rejected: '',
		running: '',
	};

	/** Get badge style classes for a tool result */
	function getToolBadgeVariant(group: GroupedTool): BadgeVariant {
		if (group.isExecuting) return 'running';
		return group.success ? 'success' : 'error';
	}
</script>

<div class="flex max-w-[85%] flex-col {isUser ? 'items-end self-end' : 'items-start self-start'}">
	<div
		class="chat-bubble {isUser ? 'chat-bubble-user' : 'chat-bubble-assistant'} {message.isStreaming
			? 'border-ink-pencil'
			: ''}"
	>
		{#if message.content}
			{#if isUser}
				<p class="m-0 whitespace-pre-wrap">{message.content}</p>
			{:else}
				<!-- eslint-disable-next-line svelte/no-at-html-tags -- Rendered markdown from trusted AI response -->
				<div class="markdown-content">{@html renderedContent}</div>
			{/if}
		{:else if hasExecutedActions && !message.isStreaming}
			<!-- Fallback summary when no content but has executed actions -->
			<p class="m-0 text-ink-faded">
				{#if executedActionStats.allSuccess && executedActionStats.rejected === 0}
					<span class="font-bold text-ink">✓</span> Completed {executedActionStats.total} action{executedActionStats.total !==
					1
						? 's'
						: ''} successfully
				{:else if executedActionStats.rejected > 0 && executedActionStats.success === 0}
					<span class="font-bold text-ink">⊘</span> Rejected {executedActionStats.rejected}
					action{executedActionStats.rejected !== 1 ? 's' : ''}
				{:else}
					{executedActionStats.success} completed{executedActionStats.rejected > 0
						? `, ${executedActionStats.rejected} rejected`
						: ''}
				{/if}
			</p>
		{/if}

		<!-- Approval needed (inside the reply, below the text): brass, because you act on it -->
		{#if showApprovalBadge}
			<button type="button" class="chat-approval-badge" onclick={onOpenApprovals}>
				<ShieldCheck size={16} class="shrink-0" />
				<span class="flex-1">
					{pendingApprovalCount}
					{pendingApprovalCount === 1 ? 'action needs' : 'actions need'} your approval
				</span>
				<ChevronRight size={16} class="shrink-0" />
			</button>
		{/if}

		{#if message.isStreaming}
			<div class="flex gap-xs py-xs" role="status" aria-label="Assistant is responding">
				<span class="typing-dot"></span>
				<span class="typing-dot delay-160"></span>
				<span class="typing-dot delay-320"></span>
			</div>
		{/if}

		{#if hasToolResults || hasExecutedActions}
			<details class="tool-accordion group/tools chat-tools-section">
				<summary class="chat-tools-summary">
					<ChevronRight
						size={14}
						class="shrink-0 transition-transform group-open/tools:rotate-90"
					/>
					Used {totalToolCount} tool{totalToolCount > 1 ? 's' : ''}
				</summary>
				<div class="chat-tools-grid pb-xs">
					<!-- Read-only tool badges -->
					{#each groupedToolResults as group (group.toolName)}
						<div class="chat-tool-badge {badgeStyles[getToolBadgeVariant(group)]}">
							{#if group.isExecuting}
								<span class="tool-spinner" aria-label="Running"></span>
							{:else}
								<span class="font-bold" aria-label={group.success ? 'Done' : 'Failed'}
									>{group.success ? '✓' : '✗'}</span
								>
							{/if}
							<span>{group.toolName}</span>
							{#if group.count > 1}
								<span class="tabular-nums">×{group.count}</span>
							{/if}
						</div>
					{/each}
					<!-- Executed action badges -->
					{#each groupedExecutedActions as action (action.toolName + (action.entityName || ''))}
						{@const hasSuccess = action.successCount > 0}
						{@const hasFail = action.failCount > 0}
						{@const hasReject = action.rejectCount > 0}
						{@const displayText = action.entityName
							? `${action.toolName}: ${action.entityName}`
							: action.toolName}
						<!-- Show success badge if any succeeded -->
						{#if hasSuccess}
							<div class="chat-tool-badge {badgeStyles.success}">
								<span class="font-bold" aria-label="Done">✓</span>
								<span>{displayText}</span>
								{#if action.successCount > 1}
									<span class="tabular-nums">×{action.successCount}</span>
								{/if}
							</div>
						{/if}
						<!-- Show fail badge if any failed -->
						{#if hasFail}
							<div class="chat-tool-badge {badgeStyles.error}">
								<span class="font-bold" aria-label="Failed">✗</span>
								<span>{displayText}</span>
								{#if action.failCount > 1}
									<span class="tabular-nums">×{action.failCount}</span>
								{/if}
							</div>
						{/if}
						<!-- Show rejected badge if any rejected -->
						{#if hasReject}
							<div class="chat-tool-badge {badgeStyles.rejected}">
								<span class="font-bold" aria-label="Rejected">⊘</span>
								<span>{displayText}</span>
								{#if action.rejectCount > 1}
									<span class="tabular-nums">×{action.rejectCount}</span>
								{/if}
							</div>
						{/if}
					{/each}
				</div>
			</details>
		{/if}
	</div>

	<div class="chat-meta {isUser ? 'flex-row-reverse' : ''}">
		<time class="tabular-nums">
			{message.timestamp.toLocaleTimeString([], {
				hour: '2-digit',
				minute: '2-digit',
			})}
		</time>
		{#if !isUser && message.tokenUsage}
			<span class="tabular-nums">{message.tokenUsage.total} tokens</span>
		{/if}
		<!-- Copy: always shown (no hover on touch), 44px hit area around a small glyph -->
		{#if message.content && !message.isStreaming}
			<button
				type="button"
				class="relative inline-flex h-7 w-7 items-center justify-center rounded-control text-ink-pencil transition-colors hover:text-ink {FOCUS_RING} {TOUCH_HIT_AREA}"
				onclick={handleCopy}
				aria-label={copySuccess ? 'Copied' : 'Copy message'}
				title={copySuccess ? 'Copied' : 'Copy message'}
			>
				{#if copySuccess}
					<Check size={14} />
				{:else}
					<Copy size={14} />
				{/if}
			</button>
		{/if}
	</div>
</div>

<style>
	/* Component-specific styles only. Markdown and chat block styles live in app.css. */

	/* Typing indicator: three Pencil dots; still under reduced motion */
	.typing-dot {
		@apply h-1.5 w-1.5 rounded-round bg-ink-pencil motion-safe:animate-typing-dot;
	}

	/* Tool execution spinner */
	.tool-spinner {
		@apply inline-block h-2.5 w-2.5 rounded-round border-[1.5px] border-ink-pencil border-t-transparent motion-safe:animate-spin;
	}

	/* Tool accordion */
	.tool-accordion summary::-webkit-details-marker {
		display: none;
	}

	.tool-accordion summary {
		list-style: none;
	}
</style>

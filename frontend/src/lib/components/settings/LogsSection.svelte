<script lang="ts">
	/**
	 * LogsSection - Application logs, frontend logs, chat transcript, and LLM debug log, as the
	 * four rows of one drawer. Nothing loads until a row is opened.
	 *
	 * Uses the reusable LogPanel component for consistent UI across all sections.
	 */
	import { FileText, Monitor, MessageSquare, Code } from 'lucide-svelte';
	import { settingsService } from '$lib/workflows/settings.svelte';
	import { chatStore } from '$lib/stores/chat.svelte';
	import LogViewer from '$lib/components/LogViewer.svelte';
	import LogPanel from '$lib/components/settings/LogPanel.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';

	const service = settingsService;

	// Chat transcript state (local to this component)
	let showChatTranscript = $state(false);

	// Derived values for cleaner templates
	const serverLogsSubtitleRight = $derived.by(() => {
		if (!service.serverLogs) return '';
		const { truncated, total_lines } = service.serverLogs;
		const shown = truncated && total_lines > 300 ? 300 : total_lines;
		return truncated ? `Last ${shown} of ${total_lines} lines` : `${total_lines} lines`;
	});

	const serverLogsFullscreenSubtitle = $derived.by(() => {
		if (!service.serverLogs?.filename) return undefined;
		return `${service.serverLogs.filename} • ${serverLogsSubtitleRight}`;
	});

	const llmDebugLogsSubtitleRight = $derived.by(() => {
		if (!service.llmDebugLog) return '';
		const { truncated, total_lines } = service.llmDebugLog;
		const shown = truncated && total_lines > 300 ? 300 : total_lines;
		return truncated ? `Last ${shown} of ${total_lines} lines` : `${total_lines} lines`;
	});

	const llmDebugLogsFullscreenSubtitle = $derived.by(() => {
		if (!service.llmDebugLog?.filename) return undefined;
		return `${service.llmDebugLog.filename} • ${llmDebugLogsSubtitleRight}`;
	});
</script>

<section aria-labelledby="settings-logs" class="font-interface">
	<SectionTab id="settings-logs" label="Logs" />
	<p class="mb-sm text-label text-ink-faded">
		Server and browser logs, the chat transcript and raw AI traffic, for debugging.
	</p>

	<ul
		class="divide-y divide-ruled-line rounded-card border border-card-edge bg-card-stock px-gutter"
	>
		<!-- Application Logs -->
		<LogPanel
			title="Application logs"
			description="The server log file."
			isExpanded={service.showServerLogs}
			onToggle={() => service.toggleServerLogs()}
			isLoading={service.isLoading.serverLogs}
			error={service.errors.serverLogs}
			isEmpty={!service.serverLogs}
			emptyMessage="No server logs available."
			subtitleLeft={service.serverLogs?.filename ?? undefined}
			subtitleRight={serverLogsSubtitleRight}
			fullscreenSubtitle={serverLogsFullscreenSubtitle}
			onRefresh={() => service.refreshServerLogs()}
			refreshDisabled={service.isLoading.serverLogs}
			refreshLoading={service.isLoading.serverLogs}
			onDownload={() => service.downloadServerLogs()}
			downloadDisabled={!service.serverLogs?.filename}
			hasFullscreen={true}
		>
			{#snippet icon()}
				<FileText size={18} />
			{/snippet}
			{#if service.serverLogs}
				<LogViewer source={{ type: 'backend', logs: service.serverLogs.logs }} />
			{/if}
			{#snippet fullscreenContent()}
				{#if service.serverLogs}
					<LogViewer source={{ type: 'backend', logs: service.serverLogs.logs }} maxHeight="" />
				{/if}
			{/snippet}
		</LogPanel>

		<!-- Frontend Logs -->
		<LogPanel
			title="Frontend logs"
			description="Browser console output, kept in memory until you reload."
			isExpanded={service.showFrontendLogs}
			onToggle={() => service.toggleFrontendLogs()}
			isEmpty={service.frontendLogs.length === 0}
			emptyMessage="No frontend logs available. Logs will appear here as you use the app."
			subtitleLeft="In-memory buffer"
			subtitleRight={`${service.frontendLogs.length} ${service.frontendLogs.length === 1 ? 'entry' : 'entries'}`}
			fullscreenSubtitle={`In-memory buffer • ${service.frontendLogs.length} ${service.frontendLogs.length === 1 ? 'entry' : 'entries'}`}
			onRefresh={() => service.refreshFrontendLogs()}
			onExport={() => service.exportFrontendLogs()}
			onClear={() => service.clearFrontendLogs()}
			hasFullscreen={true}
		>
			{#snippet icon()}
				<Monitor size={18} />
			{/snippet}
			<LogViewer source={{ type: 'frontend', entries: service.frontendLogs }} />
			{#snippet fullscreenContent()}
				<LogViewer source={{ type: 'frontend', entries: service.frontendLogs }} maxHeight="" />
			{/snippet}
		</LogPanel>

		<!-- Chat Transcript -->
		<LogPanel
			title="Chat transcript"
			description="Export the conversation. Clear it from the Chat screen."
			isExpanded={showChatTranscript}
			onToggle={() => (showChatTranscript = !showChatTranscript)}
			isEmpty={chatStore.messageCount === 0}
			emptyMessage="No chat messages. Start a conversation in the chat window."
			subtitleLeft="Conversation history"
			subtitleRight={`${chatStore.messageCount} ${chatStore.messageCount === 1 ? 'message' : 'messages'}`}
			fullscreenSubtitle={`Conversation history • ${chatStore.messageCount} ${chatStore.messageCount === 1 ? 'message' : 'messages'}`}
			onExport={() => service.exportChatTranscript()}
			exportDisabled={chatStore.messageCount === 0}
			hasFullscreen={true}
		>
			{#snippet icon()}
				<MessageSquare size={18} />
			{/snippet}
			<LogViewer source={{ type: 'json', data: chatStore.messages }} />
			{#snippet fullscreenContent()}
				<LogViewer source={{ type: 'json', data: chatStore.messages }} maxHeight="" />
			{/snippet}
		</LogPanel>

		<!-- LLM Debug Log -->
		<LogPanel
			title="LLM debug log"
			description="Raw request and response pairs, for developers."
			isExpanded={service.showLLMDebugLog}
			onToggle={() => service.toggleLLMDebugLog()}
			isLoading={service.isLoading.llmDebugLog}
			error={service.errors.llmDebugLog}
			isEmpty={!service.llmDebugLog}
			emptyMessage="No LLM debug log files found."
			subtitleLeft={service.llmDebugLog?.filename ?? undefined}
			subtitleRight={llmDebugLogsSubtitleRight}
			fullscreenSubtitle={llmDebugLogsFullscreenSubtitle}
			onRefresh={() => service.refreshLLMDebugLog()}
			refreshDisabled={service.isLoading.llmDebugLog}
			refreshLoading={service.isLoading.llmDebugLog}
			onDownload={() => service.downloadLLMDebugLogs()}
			downloadDisabled={!service.llmDebugLog?.filename}
			hasFullscreen={true}
		>
			{#snippet icon()}
				<Code size={18} />
			{/snippet}
			{#if service.llmDebugLog}
				<LogViewer source={{ type: 'backend', logs: service.llmDebugLog.logs }} />
			{/if}
			{#snippet fullscreenContent()}
				{#if service.llmDebugLog}
					<LogViewer source={{ type: 'backend', logs: service.llmDebugLog.logs }} maxHeight="" />
				{/if}
			{/snippet}
		</LogPanel>
	</ul>
</section>

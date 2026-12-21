<script lang="ts">
	/** "Indexing 320 of 850 items…" while the search index's first build runs (spec #41). */
	import type { SearchIndexStatus } from '$lib/types';

	interface Props {
		status: SearchIndexStatus;
		class?: string;
	}

	let { status, class: className = 'text-label text-ink-faded' }: Props = $props();
</script>

<p class="font-interface {className}" role="status">
	Indexing {status.indexed} of {status.total} items…
</p>

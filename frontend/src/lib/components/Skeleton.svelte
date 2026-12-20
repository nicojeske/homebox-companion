<script lang="ts">
	/** A flat Card Edge placeholder block (no gradient shimmer: card stock is flat). */
	interface Props {
		/** Width of the skeleton (CSS value) */
		width?: string;
		/** Height of the skeleton (CSS value) */
		height?: string;
		/** Border radius variant */
		rounded?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | 'full';
		/** Additional CSS classes */
		class?: string;
	}

	let { width = '100%', height = '1rem', rounded = 'lg', class: className = '' }: Props = $props();

	// Night drawer shapes: tags and photo tiles 3px, cards 4px, controls 6px.
	const roundedClasses = {
		sm: 'rounded-tag',
		md: 'rounded-card',
		lg: 'rounded-control',
		xl: 'rounded-control',
		'2xl': 'rounded-control',
		full: 'rounded-round',
	};
</script>

<div
	class="bg-card-edge motion-safe:animate-pulse {roundedClasses[rounded]} {className}"
	style="width: {width}; height: {height};"
	aria-hidden="true"
></div>

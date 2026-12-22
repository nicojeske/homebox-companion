<script lang="ts">
	/**
	 * No photo: Camera and Gallery (touch) or Add photo (mouse). The workflow uploads it, the
	 * problem clears at once, and the Photo fix reads it: its result shows in the block.
	 */
	import type { FixProps } from './types';
	import PickPhotoButton from './PickPhotoButton.svelte';

	// This fix needs only the open item: `look` stays unread.
	let props: FixProps = $props();
	void (() => props);
</script>

<PickPhotoButton label="Add photo" />

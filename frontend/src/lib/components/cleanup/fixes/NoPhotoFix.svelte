<script lang="ts">
	/**
	 * No photo: Take photo (touch) or Add photo (mouse). The workflow uploads it, the problem
	 * clears at once, and the Photo fix reads it: its result shows in the block.
	 */
	import { device } from '$lib/stores/device.svelte';
	import type { FixProps } from './types';
	import PickPhotoButton from './PickPhotoButton.svelte';

	// This fix needs only the open item: `look` stays unread.
	let props: FixProps = $props();
	void (() => props);
</script>

<PickPhotoButton label={device.isTouch ? 'Take photo' : 'Add photo'} />

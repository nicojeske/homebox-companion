<script lang="ts">
	/**
	 * PrinterSection - Settings > Printer. For now the Test print preview: the sample tag
	 * (000-000) in the real label layout. Roll settings and printing land here next.
	 */
	import DrawerList from '$lib/components/DrawerList.svelte';
	import DrawerField from '$lib/components/DrawerField.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import TagRowPreview from '$lib/components/printer/TagRowPreview.svelte';
</script>

<section aria-labelledby="settings-printer" class="font-interface">
	<SectionTab id="settings-printer" label="Printer" />
	<DrawerList>
		<DrawerField label="Test print preview">
			<TagRowPreview />
			<span class="mt-xs block font-interface text-label font-normal text-ink-faded">
				The sample tag 000-000 with the label frames. It is never a real number.
			</span>
		</DrawerField>
	</DrawerList>
</section>

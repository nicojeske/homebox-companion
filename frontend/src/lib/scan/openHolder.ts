/** Open the item or location that holds a scanned or typed tag (#213 A24). */
import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import type { HolderRef } from '$lib/api/entities';
import type { ScanResult } from '$lib/scan/camera/cameraResult.svelte';
import { resolveNavHref } from '$lib/navigation/config';

export async function openHolder(holder: HolderRef): Promise<void> {
	if (holder.isLocation) {
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
		await goto(resolveNavHref(`/locations/${encodeURIComponent(holder.id)}`));
	} else {
		await goto(resolve('/items/[id]', { id: holder.id }));
	}
}

/** The Open button of "Already on …", on the camera's card or a toast. */
export function openHolderAction(holder: HolderRef): NonNullable<ScanResult['action']> {
	return { label: 'Open', run: () => openHolder(holder) };
}

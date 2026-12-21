<script lang="ts">
	/**
	 * `/scan` is no longer a page (spec #39): the Scan button opens the camera in place. Only the
	 * deep link `/scan?code=<raw scanned text>` stays, for external scanners and phone shortcuts:
	 * a redirect that applies the scan rule to `code` through the scan router (which navigates to
	 * what the code is). Signed out, the login returns here afterwards. Without a code, or when
	 * the code opens nothing (a lookup error, shown as a toast), it goes Home.
	 */
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { scanRouter } from '$lib/scan/scanRouter.svelte';
	import { applyRouteGuard } from '$lib/utils/routeGuard';
	import { getInitPromise } from '$lib/services/tokenRefresh';

	onMount(async () => {
		const code = page.url.searchParams.get('code')?.trim() ?? '';
		if (!code) {
			await goto(resolve('/'), { replaceState: true });
			return;
		}
		// Auth is initialised by the root layout; wait for it before checking.
		await getInitPromise();
		if (!applyRouteGuard({ auth: true })) return;
		// Replace the address with bare /scan first (a real navigation: a shallow replaceState
		// would keep the code for Back): Back from what the code opens lands on bare /scan,
		// which goes Home instead of scanning the code again.
		await goto(resolve('/scan'), { replaceState: true });
		await scanRouter.submit(code);
		if (page.url.pathname === resolve('/scan')) await goto(resolve('/'), { replaceState: true });
	});
</script>

<p class="font-interface text-label text-ink-faded" role="status">Opening the scanned code…</p>

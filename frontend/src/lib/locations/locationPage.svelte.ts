/**
 * Loads one location's page for `routes/locations/[id]` (spec #43, ticket #123): the page data and
 * what became of the request. Later tickets pass options (include sub-locations, show gone) to
 * `load` and call `reload` after a write.
 */
import { ApiError } from '$lib/api/client';
import { locations, type LocationPage, type LocationPageOptions } from '$lib/api/locations';

export type LocationPageStatus = 'loading' | 'ready' | 'missing' | 'failed';

const INDEX_POLL_MS = 1500;

export class LocationPageState {
	data = $state<LocationPage | null>(null);
	status = $state<LocationPageStatus>('loading');

	#controller: AbortController | null = null;
	#timer: ReturnType<typeof setTimeout> | undefined;
	#id = '';
	#options: LocationPageOptions = {};

	/** Show `id` (clears what was shown when the id differs) and fetch it. */
	async load(id: string, options: LocationPageOptions = {}): Promise<void> {
		if (id !== this.#id) {
			this.data = null;
			this.status = 'loading';
		}
		this.#id = id;
		this.#options = options;
		await this.reload();
	}

	/** Fetch again with the same id and options; while the index builds, keep looking. */
	async reload(): Promise<void> {
		this.stop();
		const controller = new AbortController();
		this.#controller = controller;
		try {
			const data = await locations.page(this.#id, this.#options, controller.signal);
			if (controller.signal.aborted) return;
			this.data = data;
			this.status = 'ready';
			if (data.status.building) this.#timer = setTimeout(() => void this.reload(), INDEX_POLL_MS);
		} catch (error) {
			if (controller.signal.aborted) return;
			if (error instanceof ApiError && error.status === 404) {
				this.data = null;
				this.status = 'missing';
			} else if (this.data === null) {
				this.status = 'failed';
			}
		}
	}

	/** Cancel what is in flight (the page left). */
	stop(): void {
		this.#controller?.abort();
		clearTimeout(this.#timer);
	}
}

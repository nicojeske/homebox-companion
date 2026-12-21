/**
 * The BLE scanner (Inateck BCST-47 in SPP/BLE mode), connected once for the whole app.
 *
 * Web Bluetooth: the scanner's GATT service FF00 notifies each scan on FF01. A scan is
 * `[control byte(s)] [text] [newline 0x0A] [checksum]`, possibly split over notifications.
 *
 * - **Connect** from a tap (the header pill, Settings > Scanner): the picker, filtered to the
 *   scanner's names, or straight to the scanner this page already holds. The chosen scanner is
 *   remembered in this browser (id and name).
 * - **Dropped link:** reconnects on its own with backoff (`reconnecting`) for as long as the
 *   page is open, keeping the device. The last delay repeats, so switching the scanner off
 *   and on again reconnects without a tap.
 * - **After a reload** (`restore`, once per page): where the browser has
 *   `navigator.bluetooth.getDevices()` (Chrome: the Web Bluetooth new permissions backend
 *   flag) the remembered scanner reconnects silently. Without it, or when that fails, the
 *   status is `lost` ("Tap to reconnect"), and the next `connect` opens the picker.
 * - **Forget** drops the remembered scanner and this origin's permission for it.
 *
 * The scan router is the only `onScan` subscriber (`$lib/scan/scanRouter.svelte`). Anything
 * that shows the scanner's state reads `status` and `deviceName`.
 *
 * Requirements: a secure context, Chrome on Android, the scanner set to "Advanced / SPP" mode in
 * the Inateck app. UUIDs from community reverse-engineering of the BCST-47 protocol.
 */

import { browserStorage } from '$lib/utils/browserStorage';
import { errorMessage } from '$lib/utils/errorMessage';
import { createLogger } from '$lib/utils/logger';

const log = createLogger({ prefix: 'BLEScanner' });

const SERVICE_UUID = '0000ff00-0000-1000-8000-00805f9b34fb';
const NOTIFY_UUID = '0000ff01-0000-1000-8000-00805f9b34fb';

/** Local storage key for the remembered scanner (`{id, name}`). */
export const BLE_SCANNER_STORAGE_KEY = 'hbc-ble-scanner';

/** The picker lists the scanner only; the printer (`Q199…`) has its own picker. */
const DEVICE_REQUEST = {
	filters: [{ namePrefix: 'BCST' }, { namePrefix: 'Inateck' }, { namePrefix: 'HPRT' }],
	optionalServices: [SERVICE_UUID],
};

/** Waits between reconnect tries after a drop; the last one repeats. */
const RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000, 15_000, 30_000];
/** How long a handed-back scanner gets to show up advertising after a reload. */
const ADVERTISEMENT_WAIT_MS = 4000;
/** Used when the device does not tell its name. */
const FALLBACK_NAME = 'BLE scanner';

/**
 * - `off`: no scanner set up, or disconnected on purpose.
 * - `connecting`: a tap's connect or the silent reconnect after a reload is under way.
 * - `connected`: scans arrive.
 * - `reconnecting`: the link dropped; trying again with backoff.
 * - `lost`: a scanner is remembered but the silent reconnect failed: "Tap to reconnect".
 */
export type BleScannerStatus = 'off' | 'connecting' | 'connected' | 'reconnecting' | 'lost';

interface NotifyCharacteristic extends EventTarget {
	readonly value?: DataView;
	startNotifications(): Promise<unknown>;
	stopNotifications(): Promise<unknown>;
}

/** The parts of a `BluetoothDevice` the scanner uses (injectable for tests). */
export interface ScannerDevice extends EventTarget {
	/** Stable per origin across sessions. */
	readonly id: string;
	readonly name?: string;
	readonly gatt?: {
		readonly connected: boolean;
		connect(): Promise<{
			getPrimaryService(service: string): Promise<{
				getCharacteristic(characteristic: string): Promise<NotifyCharacteristic>;
			}>;
		}>;
		disconnect(): void;
	};
	/** Chrome 101+: revoke this origin's access to the device. */
	forget?(): Promise<void>;
	/** Experimental: a handed-back device connects once seen advertising in this session. */
	watchAdvertisements?(options?: { signal?: AbortSignal }): Promise<void>;
}

/** The parts of `navigator.bluetooth` the scanner uses. */
export interface ScannerBluetooth {
	requestDevice(options: typeof DEVICE_REQUEST): Promise<ScannerDevice>;
	/** Experimental (Chrome flag): the devices this origin was granted, without the picker. */
	getDevices?(): Promise<ScannerDevice[]>;
}

export interface BleScannerEnv {
	/** `navigator.bluetooth`; null in a browser without Web Bluetooth. */
	bluetooth: ScannerBluetooth | null;
	storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
	reconnectDelaysMs?: number[];
	advertisementWaitMs?: number;
}

interface RememberedScanner {
	id: string;
	name: string;
}

/** A newer connect, disconnect or forget took over. */
class Superseded extends Error {}

function isPickerDismissed(error: unknown): boolean {
	return (
		(error instanceof DOMException && error.name === 'NotFoundError') ||
		(error instanceof Error && /cancelled/i.test(error.message))
	);
}

/** Resolves once `device` is seen advertising, or after `ms`. */
async function seeAdvertising(device: ScannerDevice, ms: number): Promise<void> {
	if (!device.watchAdvertisements) return;
	const stop = new AbortController();
	await new Promise<void>((resolve) => {
		const done = () => {
			clearTimeout(timer);
			device.removeEventListener('advertisementreceived', done);
			stop.abort();
			resolve();
		};
		const timer = setTimeout(done, ms);
		device.addEventListener('advertisementreceived', done);
		device.watchAdvertisements?.({ signal: stop.signal }).catch(done);
	});
}

export class BleScannerService {
	/** Whether this browser has Web Bluetooth. */
	readonly isSupported: boolean;
	/** Whether this browser can hand a remembered scanner back after a reload (`getDevices`). */
	readonly canRestore: boolean;
	status = $state<BleScannerStatus>('off');
	/** The remembered scanner's name; null when none is set up in this browser. */
	deviceName = $state<string | null>(null);
	/** Why the last tap's connect failed; cleared when the next one starts. */
	error = $state<string | null>(null);
	/** The raw text of the latest scan. */
	lastScan = $state<string | null>(null);

	readonly #env: BleScannerEnv;
	readonly #delays: number[];
	#rememberedId: string | null = null;
	/** The scanner this page holds: picked, or handed back by `getDevices`. */
	#device: ScannerDevice | null = null;
	#characteristic: NotifyCharacteristic | null = null;
	#subscribers: Array<(text: string) => void> = [];
	#buffer: number[] = [];
	/** Bumped by every connect, drop, disconnect and forget; older work stops when it changes. */
	#generation = 0;
	#retryTimer: ReturnType<typeof setTimeout> | null = null;
	#restoreStarted = false;

	constructor(env: BleScannerEnv) {
		this.#env = env;
		this.#delays = env.reconnectDelaysMs ?? RECONNECT_DELAYS_MS;
		this.isSupported = env.bluetooth !== null;
		this.canRestore = typeof env.bluetooth?.getDevices === 'function';
		const stored = this.#readStored();
		this.#rememberedId = stored?.id ?? null;
		this.deviceName = stored?.name ?? null;
	}

	get connected(): boolean {
		return this.status === 'connected';
	}

	/** Connecting or reconnecting. */
	get connecting(): boolean {
		return this.status === 'connecting' || this.status === 'reconnecting';
	}

	/**
	 * Call `callback` with the text of every scan. Returns the unsubscribe. The scan router is
	 * the app's only subscriber.
	 */
	onScan(callback: (text: string) => void): () => void {
		this.#subscribers.push(callback);
		return () => {
			this.#subscribers = this.#subscribers.filter((cb) => cb !== callback);
		};
	}

	/**
	 * After a reload: reconnect the remembered scanner without the picker where the browser
	 * hands it back, else show `lost`. Runs once per page; later calls do nothing.
	 */
	async restore(): Promise<void> {
		const bluetooth = this.#env.bluetooth;
		if (this.#restoreStarted || !bluetooth) return;
		this.#restoreStarted = true;
		const id = this.#rememberedId;
		if (id === null || this.status !== 'off') return;

		const generation = this.#takeOver();
		this.status = 'connecting';
		let device: ScannerDevice | null = null;
		try {
			device = (await bluetooth.getDevices?.())?.find((d) => d.id === id) ?? null;
		} catch (error) {
			log.warn('getDevices failed:', error);
		}
		if (generation !== this.#generation) return;
		if (!device) {
			log.info('The remembered scanner was not handed back: tap to reconnect');
			this.status = 'lost';
			return;
		}
		this.#device = device;
		try {
			await this.#open(device, generation);
			return;
		} catch (error) {
			if (error instanceof Superseded) return;
			// Chrome connects a handed-back device once it was seen advertising.
		}
		try {
			await seeAdvertising(device, this.#env.advertisementWaitMs ?? ADVERTISEMENT_WAIT_MS);
			await this.#open(device, generation);
		} catch (error) {
			if (error instanceof Superseded) return;
			log.warn('Silent reconnect failed:', error);
			this.status = 'lost';
		}
	}

	/**
	 * Connect from a tap: straight to the scanner this page holds, else (or when that fails
	 * and the tap still allows it) the picker.
	 */
	async connect(): Promise<void> {
		const bluetooth = this.#env.bluetooth;
		if (!bluetooth) {
			this.error = 'Web Bluetooth is not supported in this browser.';
			return;
		}
		if (this.status === 'connected' || this.status === 'connecting') return;

		const generation = this.#takeOver();
		this.status = 'connecting';
		this.error = null;
		let reopenError: unknown = null;
		try {
			if (this.#device) {
				try {
					await this.#open(this.#device, generation);
					return;
				} catch (error) {
					if (error instanceof Superseded) throw error;
					reopenError = error;
				}
			}
			let picked: ScannerDevice;
			try {
				picked = await bluetooth.requestDevice(DEVICE_REQUEST);
			} catch (error) {
				// The tap's activation ran out while reopening: the reopen failure is the news.
				const noActivation = error instanceof DOMException && error.name === 'SecurityError';
				throw noActivation && reopenError ? reopenError : error;
			}
			if (generation !== this.#generation) throw new Superseded();
			await this.#switchTo(picked);
			await this.#open(picked, generation);
		} catch (error) {
			if (error instanceof Superseded) return;
			this.status = this.#rememberedId !== null ? 'lost' : 'off';
			if (isPickerDismissed(error)) {
				log.info('Scanner picker dismissed');
			} else {
				log.error('Scanner connect failed:', error);
				this.error = errorMessage(error, "The scanner couldn't connect");
			}
		}
	}

	/** Disconnect on purpose: the scanner stays remembered but is not reconnected. */
	disconnect(): void {
		this.#takeOver();
		this.status = 'off';
		this.#closeLink();
		log.info('Disconnected from the BLE scanner');
	}

	/** Forget: drop the remembered scanner and this origin's permission for it. */
	async forget(): Promise<void> {
		const id = this.#rememberedId;
		let device = this.#device;
		this.disconnect();
		this.#device = null;
		this.#remember(null);
		this.error = null;
		if (!device && id !== null) {
			try {
				device = (await this.#env.bluetooth?.getDevices?.())?.find((d) => d.id === id) ?? null;
			} catch {
				device = null;
			}
		}
		try {
			await device?.forget?.();
		} catch (error) {
			log.warn('Forgetting the scanner failed:', error);
		}
	}

	/** Start a new piece of work: older connects and the reconnect loop stop. */
	#takeOver(): number {
		if (this.#retryTimer !== null) clearTimeout(this.#retryTimer);
		this.#retryTimer = null;
		return ++this.#generation;
	}

	/** A newly picked scanner replaces the one this page held. */
	async #switchTo(device: ScannerDevice): Promise<void> {
		const before = this.#device;
		if (before && before !== device) {
			before.removeEventListener('gattserverdisconnected', this.#onDisconnected);
			this.#closeLink();
		}
		this.#device = device;
		this.#remember({ id: device.id, name: device.name || FALLBACK_NAME });
	}

	/** Connect the GATT link and start notifications; throws `Superseded` if overtaken. */
	async #open(device: ScannerDevice, generation: number): Promise<void> {
		if (!device.gatt) throw new Error('The scanner has no GATT server');
		const current = () => {
			if (generation !== this.#generation) throw new Superseded();
		};
		log.info(`Connecting to "${device.name}"…`);
		const server = await device.gatt.connect();
		current();
		const service = await server.getPrimaryService(SERVICE_UUID);
		const characteristic = await service.getCharacteristic(NOTIFY_UUID);
		current();
		await characteristic.startNotifications();
		current();

		this.#detachCharacteristic();
		this.#characteristic = characteristic;
		this.#buffer = [];
		characteristic.addEventListener('characteristicvaluechanged', this.#onNotification);
		device.removeEventListener('gattserverdisconnected', this.#onDisconnected);
		device.addEventListener('gattserverdisconnected', this.#onDisconnected);
		this.#device = device;
		if (this.#rememberedId !== device.id) {
			this.#remember({ id: device.id, name: device.name || FALLBACK_NAME });
		}
		this.status = 'connected';
		this.error = null;
		log.info(`Connected to "${device.name}"`);
	}

	#onDisconnected = () => {
		this.#detachCharacteristic();
		if (this.status !== 'connected') return;
		log.warn('Scanner link dropped: reconnecting');
		this.#retry(this.#takeOver(), 0);
	};

	/** Try again after the attempt's delay, then with a longer one, for as long as it fails. */
	#retry(generation: number, attempt: number): void {
		const device = this.#device;
		if (!device) return;
		this.status = 'reconnecting';
		const delay = this.#delays[Math.min(attempt, this.#delays.length - 1)];
		this.#retryTimer = setTimeout(async () => {
			this.#retryTimer = null;
			if (generation !== this.#generation) return;
			try {
				await this.#open(device, generation);
			} catch (error) {
				if (error instanceof Superseded) return;
				log.debug(`Reconnect try ${attempt + 1} failed:`, error);
				this.#retry(generation, attempt + 1);
			}
		}, delay);
	}

	#detachCharacteristic(): void {
		const characteristic = this.#characteristic;
		this.#characteristic = null;
		characteristic?.removeEventListener('characteristicvaluechanged', this.#onNotification);
		characteristic?.stopNotifications().catch(() => {
			// The scanner already dropped the link.
		});
	}

	#closeLink(): void {
		this.#detachCharacteristic();
		try {
			if (this.#device?.gatt?.connected) this.#device.gatt.disconnect();
		} catch {
			// Already gone.
		}
	}

	#readStored(): RememberedScanner | null {
		try {
			const parsed = JSON.parse(this.#env.storage?.getItem(BLE_SCANNER_STORAGE_KEY) ?? 'null');
			return typeof parsed?.id === 'string' && typeof parsed?.name === 'string' ? parsed : null;
		} catch {
			return null;
		}
	}

	#remember(scanner: RememberedScanner | null): void {
		this.#rememberedId = scanner?.id ?? null;
		this.deviceName = scanner?.name ?? null;
		try {
			if (scanner) this.#env.storage?.setItem(BLE_SCANNER_STORAGE_KEY, JSON.stringify(scanner));
			else this.#env.storage?.removeItem(BLE_SCANNER_STORAGE_KEY);
		} catch {
			// Private mode or full storage: the scanner is just not remembered.
		}
	}

	#onNotification = (event: Event) => {
		const value = (event.target as NotifyCharacteristic | null)?.value;
		if (!value || value.byteLength < 1) return;
		this.#buffer.push(...new Uint8Array(value.buffer, value.byteOffset, value.byteLength));

		// [control byte(s)] [data…] [newline 0x0A] [checksum]: wait for the checksum byte.
		const newline = this.#buffer.indexOf(0x0a);
		if (newline === -1 || newline + 1 >= this.#buffer.length) return;

		// The header isn't reliably one byte: observed scans carry a second non-printable byte
		// (e.g. 0x06) after index 0. Skip index 0, then any further control bytes, so none ends
		// up glued to the front of the text.
		let start = 1;
		while (start < newline && this.#buffer[start] < 0x20) start++;
		const text = new TextDecoder('utf-8')
			.decode(new Uint8Array(this.#buffer.slice(start, newline)))
			.trim();
		this.#buffer = [];

		if (!text) {
			log.warn('Decoded an empty scan');
			return;
		}
		log.info(`Scan: ${text}`);
		this.lastScan = text;
		for (const callback of this.#subscribers) callback(text);
	};
}

/** `navigator.bluetooth`, or null in a browser without Web Bluetooth. */
function browserBluetooth(): ScannerBluetooth | null {
	if (typeof navigator === 'undefined') return null;
	return (navigator as Navigator & { bluetooth?: ScannerBluetooth }).bluetooth ?? null;
}

export const bleScanner = new BleScannerService({
	bluetooth: browserBluetooth(),
	storage: browserStorage(),
});

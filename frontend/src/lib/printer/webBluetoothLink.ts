import { ByteStreamLink, PickerDismissedError, type PrinterTransportAdapter } from './link';
import type { M110Job } from './m110';

/**
 * The printer link over Web Bluetooth: the M110's BLE side, GATT service FF00 with the write
 * characteristic FF02 and the notify characteristic FF03 (replies). The fallback where the
 * browser has no Web Serial (`transport.ts`).
 *
 * BLE has no flow control of its own, so a job goes out in paced parts as the community
 * drivers send it (research notes, "BLE flow"): speed, density and media as separate writes
 * 30 ms apart, the raster header, the bitmap in 128-byte chunks 20 ms apart, 300 ms, then the
 * footer. One uniformly chunked stream makes the printer discard the job.
 *
 * The printer has its own picker, separate from the BLE scanner's. Chrome remembers the chosen
 * device per origin; `getDevices()` hands it back without the picker where the browser has it
 * (still experimental), otherwise every print shows the picker. The scanner is granted to the
 * same origin, so the printer is found by the device id kept in local storage, never by
 * position, and Forget only ever forgets the printer.
 */

/** Local storage key for the id of the printer's Bluetooth device. */
export const BLUETOOTH_DEVICE_KEY = 'hbc-printer-bluetooth-device';

/** The M110's GATT service; listed in `optionalServices` or `getPrimaryService` throws. */
export const PRINTER_SERVICE = 0xff00;
const WRITE_CHARACTERISTIC = 0xff02;
const NOTIFY_CHARACTERISTIC = 0xff03;

/** Pauses between the parts of a job (ms). */
const SETTING_GAP_MS = 30;
const CHUNK_BYTES = 128;
const CHUNK_GAP_MS = 20;
const BEFORE_FOOTER_MS = 300;
/** How long a remembered printer gets to show up advertising before the picker is shown. */
const ADVERTISEMENT_WAIT_MS = 4000;

/** Used when the device does not tell its name. */
const PRINTER_NAME = 'M110';

/**
 * The printer advertises AF30 and a name like "Q199E…"; the name prefix does not tell the
 * model apart, so the picker lists all of them and the user chooses.
 */
const DEVICE_REQUEST = {
	filters: [{ services: [0xaf30] }, { namePrefix: 'Q' }, { namePrefix: 'M110' }],
	optionalServices: [PRINTER_SERVICE],
};

/** The parts of a `BluetoothRemoteGATTCharacteristic` the link uses. */
interface CharacteristicLike {
	properties?: { writeWithoutResponse?: boolean };
	writeValueWithoutResponse?(value: BufferSource): Promise<void>;
	writeValue?(value: BufferSource): Promise<void>;
	startNotifications?(): Promise<unknown>;
	stopNotifications?(): Promise<unknown>;
	addEventListener?(type: 'characteristicvaluechanged', listener: (event: Event) => void): void;
	removeEventListener?(type: 'characteristicvaluechanged', listener: (event: Event) => void): void;
}

interface GattServerLike {
	getPrimaryService(service: number): Promise<{
		getCharacteristic(characteristic: number): Promise<CharacteristicLike>;
	}>;
}

/** The parts of a `BluetoothDevice` the link uses (injectable for tests). */
export interface BluetoothDeviceLike {
	/** Stable per origin across sessions. */
	readonly id: string;
	readonly name?: string;
	readonly gatt?: {
		readonly connected: boolean;
		connect(): Promise<GattServerLike>;
		disconnect(): void;
	};
	/** Chrome 101+: revoke this origin's access to the device. */
	forget?(): Promise<void>;
	/**
	 * Experimental: a device handed back by `getDevices()` connects only once seen advertising
	 * in this session, which this starts watching for.
	 */
	watchAdvertisements?(options?: { signal?: AbortSignal }): Promise<void>;
	addEventListener(
		type: 'gattserverdisconnected' | 'advertisementreceived',
		listener: () => void
	): void;
	removeEventListener(
		type: 'gattserverdisconnected' | 'advertisementreceived',
		listener: () => void
	): void;
}

/** The parts of `navigator.bluetooth` the link uses. */
export interface BluetoothLike {
	requestDevice(options: typeof DEVICE_REQUEST): Promise<BluetoothDeviceLike>;
	/** Experimental: the devices this origin was granted, without the picker. */
	getDevices?(): Promise<BluetoothDeviceLike[]>;
}

type DeviceStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface WebBluetoothOptions {
	/** How the link pauses between writes; a timer by default, recorded in tests. */
	wait?: (ms: number) => Promise<void>;
	/** Where the printer's device id is kept; local storage by default. */
	storage?: DeviceStorage | null;
	/** How long a remembered printer gets to advertise before the picker is shown. */
	advertisementWaitMs?: number;
}

/** `navigator.bluetooth`, or null in a browser without Web Bluetooth. */
export function browserBluetooth(): BluetoothLike | null {
	if (typeof navigator === 'undefined') return null;
	return (navigator as Navigator & { bluetooth?: BluetoothLike }).bluetooth ?? null;
}

const timerWait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function browserStorage(): DeviceStorage | null {
	try {
		return typeof localStorage === 'undefined' ? null : localStorage;
	} catch {
		return null;
	}
}

/** The printer's device id, kept per browser; the device itself Chrome keeps per origin. */
class DeviceMemory {
	constructor(private readonly storage: DeviceStorage | null) {}

	get id(): string | null {
		try {
			return this.storage?.getItem(BLUETOOTH_DEVICE_KEY) ?? null;
		} catch {
			return null;
		}
	}

	set id(id: string | null) {
		try {
			if (id === null) this.storage?.removeItem(BLUETOOTH_DEVICE_KEY);
			else this.storage?.setItem(BLUETOOTH_DEVICE_KEY, id);
		} catch {
			// Private mode or full storage: the next print shows the picker.
		}
	}
}

async function grantedDevices(bluetooth: BluetoothLike): Promise<BluetoothDeviceLike[]> {
	if (!bluetooth.getDevices) return [];
	try {
		return await bluetooth.getDevices();
	} catch {
		return [];
	}
}

/** The printer chosen before, where the browser can hand it back without the picker. */
async function rememberedPrinter(
	bluetooth: BluetoothLike,
	memory: DeviceMemory
): Promise<BluetoothDeviceLike | null> {
	const id = memory.id;
	if (id === null) return null;
	return (await grantedDevices(bluetooth)).find((device) => device.id === id) ?? null;
}

/** Show the picker and remember the chosen printer, dropping the one remembered before. */
async function pickPrinter(
	bluetooth: BluetoothLike,
	memory: DeviceMemory
): Promise<BluetoothDeviceLike> {
	let chosen: BluetoothDeviceLike;
	try {
		chosen = await bluetooth.requestDevice(DEVICE_REQUEST);
	} catch (error) {
		if (error instanceof DOMException && error.name === 'NotFoundError') {
			throw new PickerDismissedError({ cause: error });
		}
		throw error;
	}
	const before = memory.id;
	if (before !== null && before !== chosen.id) {
		const old = (await grantedDevices(bluetooth)).find((device) => device.id === before);
		await old?.forget?.().catch(() => {});
	}
	memory.id = chosen.id;
	return chosen;
}

/** Resolves once `device` is seen advertising, or after `ms`. */
async function seeAdvertising(device: BluetoothDeviceLike, ms: number): Promise<void> {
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

class WebBluetoothLink extends ByteStreamLink {
	#device: BluetoothDeviceLike | null = null;
	#write: CharacteristicLike | null = null;
	#notify: CharacteristicLike | null = null;
	#open = false;
	readonly #wait: (ms: number) => Promise<void>;
	readonly #advertisementWaitMs: number;

	constructor(
		private readonly bluetooth: BluetoothLike,
		private readonly memory: DeviceMemory,
		options: WebBluetoothOptions
	) {
		super();
		this.#wait = options.wait ?? timerWait;
		this.#advertisementWaitMs = options.advertisementWaitMs ?? ADVERTISEMENT_WAIT_MS;
	}

	get isOpen(): boolean {
		return this.#open;
	}

	/**
	 * Reopen the remembered printer (waiting for it to advertise if the first try fails), else
	 * show the picker. If the picker can no longer open (the click's activation ran out while
	 * reopening), the reopen failure is what the user sees.
	 */
	async connect(): Promise<string> {
		const remembered = await rememberedPrinter(this.bluetooth, this.memory);
		let reopenError: unknown = null;
		if (remembered) {
			try {
				return await this.#openPrinter(remembered);
			} catch {
				// Chrome connects a device handed back by getDevices() once it was seen advertising.
			}
			try {
				await seeAdvertising(remembered, this.#advertisementWaitMs);
				return await this.#openPrinter(remembered);
			} catch (error) {
				reopenError = error;
			}
		}
		let picked: BluetoothDeviceLike;
		try {
			picked = await pickPrinter(this.bluetooth, this.memory);
		} catch (error) {
			const noActivation = error instanceof DOMException && error.name === 'SecurityError';
			throw noActivation && reopenError ? reopenError : error;
		}
		return this.#openPrinter(picked);
	}

	async #openPrinter(device: BluetoothDeviceLike): Promise<string> {
		if (!device.gatt) throw new Error('The printer has no GATT server');
		this.#device = device;
		device.addEventListener('gattserverdisconnected', this.#onDisconnected);
		try {
			const server = await device.gatt.connect();
			const service = await server.getPrimaryService(PRINTER_SERVICE);
			this.#write = await service.getCharacteristic(WRITE_CHARACTERISTIC);
			this.#notify = await service.getCharacteristic(NOTIFY_CHARACTERISTIC);
			this.#notify.addEventListener?.('characteristicvaluechanged', this.#onNotification);
			await this.#notify.startNotifications?.();
		} catch (error) {
			await this.close();
			throw error;
		}
		this.#open = true;
		return device.name || PRINTER_NAME;
	}

	#onDisconnected = () => {
		this.#open = false;
	};

	#onNotification = (event: Event) => {
		const value = (event.target as { value?: DataView } | null)?.value;
		if (value) this.received(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
	};

	protected async sendJob(job: M110Job): Promise<void> {
		for (const setting of [job.speed, job.density, job.media]) {
			await this.send(setting);
			await this.#wait(SETTING_GAP_MS);
		}
		await this.send(job.rasterHeader);
		for (let at = 0; at < job.bitmap.length; at += CHUNK_BYTES) {
			if (at > 0) await this.#wait(CHUNK_GAP_MS);
			await this.send(job.bitmap.subarray(at, at + CHUNK_BYTES));
		}
		await this.#wait(BEFORE_FOOTER_MS);
		await this.send(job.footer);
	}

	/** One write; callers keep each under the chunk size. */
	protected async send(bytes: Uint8Array): Promise<void> {
		const characteristic = this.#write;
		if (!characteristic || !this.#open) throw new Error('The printer link is closed');
		const value = bytes.slice();
		if (
			characteristic.properties?.writeWithoutResponse !== false &&
			characteristic.writeValueWithoutResponse
		) {
			await characteristic.writeValueWithoutResponse(value);
		} else if (characteristic.writeValue) {
			await characteristic.writeValue(value);
		} else {
			throw new Error('The printer cannot be written to');
		}
	}

	async close(): Promise<void> {
		this.#open = false;
		const device = this.#device;
		const notify = this.#notify;
		this.#device = null;
		this.#write = null;
		this.#notify = null;
		if (notify) {
			notify.removeEventListener?.('characteristicvaluechanged', this.#onNotification);
			try {
				await notify.stopNotifications?.();
			} catch {
				// The printer already dropped the link.
			}
		}
		if (device) {
			device.removeEventListener('gattserverdisconnected', this.#onDisconnected);
			try {
				if (device.gatt?.connected) device.gatt.disconnect();
			} catch {
				// Already gone.
			}
		}
	}
}

export function webBluetoothTransport(
	bluetooth: BluetoothLike,
	options: WebBluetoothOptions = {}
): PrinterTransportAdapter {
	const memory = new DeviceMemory(
		options.storage === undefined ? browserStorage() : options.storage
	);
	return {
		transport: 'web-bluetooth',
		label: 'Web Bluetooth',
		async pick() {
			const chosen = await pickPrinter(bluetooth, memory);
			return chosen.name || PRINTER_NAME;
		},
		async forget() {
			const printer = await rememberedPrinter(bluetooth, memory);
			memory.id = null;
			await printer?.forget?.();
		},
		link: () => new WebBluetoothLink(bluetooth, memory, options),
	};
}

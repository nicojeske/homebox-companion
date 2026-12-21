import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	BLE_SCANNER_STORAGE_KEY,
	BleScannerService,
	type BleScannerEnv,
	type ScannerBluetooth,
	type ScannerDevice,
} from './bleScanner.svelte';

/**
 * A fake scanner at the Web Bluetooth boundary: the shapes follow `@types/web-bluetooth`
 * (requestDevice / getDevices, gatt.connect, the FF00 service's FF01 notify characteristic,
 * `gattserverdisconnected`, `characteristicvaluechanged`).
 */
class FakeCharacteristic extends EventTarget {
	value: DataView | undefined;
	notifying = false;
	async startNotifications() {
		this.notifying = true;
		return this;
	}
	async stopNotifications() {
		this.notifying = false;
		return this;
	}
	/** One notification carrying `bytes`. */
	emit(bytes: number[]) {
		this.value = new DataView(new Uint8Array(bytes).buffer);
		this.dispatchEvent(new Event('characteristicvaluechanged'));
	}
}

class FakeScanner extends EventTarget implements ScannerDevice {
	/** Switched on: a connect succeeds. */
	on = true;
	connects = 0;
	forgotten = false;
	characteristic = new FakeCharacteristic();
	readonly gatt = {
		connected: false,
		connect: async () => {
			this.connects++;
			if (!this.on) throw new DOMException('Connection failed', 'NetworkError');
			this.gatt.connected = true;
			return {
				getPrimaryService: async () => ({
					getCharacteristic: async () => this.characteristic,
				}),
			};
		},
		disconnect: () => {
			if (!this.gatt.connected) return;
			this.drop();
		},
	};
	constructor(
		readonly id: string,
		readonly name: string
	) {
		super();
	}
	async forget() {
		this.forgotten = true;
	}
	/** The link goes away (scanner switched off, out of range, or `gatt.disconnect()`). */
	drop() {
		this.gatt.connected = false;
		this.dispatchEvent(new Event('gattserverdisconnected'));
	}
	/** Switched off: the link drops and connects fail until `switchOn`. */
	switchOff() {
		this.on = false;
		this.drop();
	}
	switchOn() {
		this.on = true;
	}
}

function memoryStorage(initial: Record<string, string> = {}) {
	const store = new Map(Object.entries(initial));
	return {
		store,
		getItem: (k: string) => store.get(k) ?? null,
		setItem: (k: string, v: string) => void store.set(k, v),
		removeItem: (k: string) => void store.delete(k),
	};
}

function fakeBluetooth(options: { picks?: ScannerDevice | Error; granted?: ScannerDevice[] }) {
	const bluetooth: ScannerBluetooth & { requestDevice: ReturnType<typeof vi.fn> } = {
		requestDevice: vi.fn(async () => {
			if (options.picks instanceof Error) throw options.picks;
			if (!options.picks) throw new DOMException('User cancelled', 'NotFoundError');
			return options.picks;
		}),
	};
	if (options.granted) bluetooth.getDevices = async () => options.granted ?? [];
	return bluetooth;
}

const remembered = (id: string, name: string) => ({
	[BLE_SCANNER_STORAGE_KEY]: JSON.stringify({ id, name }),
});

function service(env: Partial<BleScannerEnv> & Pick<BleScannerEnv, 'bluetooth'>) {
	return new BleScannerService({
		storage: memoryStorage(),
		reconnectDelaysMs: [1000, 2000, 4000],
		advertisementWaitMs: 500,
		...env,
	});
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe('connecting from a tap', () => {
	it('opens the picker filtered to the scanner names and remembers the chosen scanner', async () => {
		const scanner = new FakeScanner('s1', 'BCST-47');
		const storage = memoryStorage();
		const bluetooth = fakeBluetooth({ picks: scanner });
		const ble = service({ bluetooth, storage });
		expect(ble.status).toBe('off');

		await ble.connect();

		const request = bluetooth.requestDevice.mock.calls[0][0];
		expect(request.filters).toEqual([
			{ namePrefix: 'BCST' },
			{ namePrefix: 'Inateck' },
			{ namePrefix: 'HPRT' },
		]);
		expect(ble.status).toBe('connected');
		expect(ble.deviceName).toBe('BCST-47');
		expect(JSON.parse(storage.store.get(BLE_SCANNER_STORAGE_KEY)!)).toEqual({
			id: 's1',
			name: 'BCST-47',
		});
	});

	it('stays off without an error when the picker is dismissed', async () => {
		const ble = service({ bluetooth: fakeBluetooth({}) });
		await ble.connect();
		expect(ble.status).toBe('off');
		expect(ble.error).toBeNull();
	});

	it('reports a failed connect', async () => {
		const scanner = new FakeScanner('s1', 'BCST-47');
		scanner.on = false;
		const ble = service({ bluetooth: fakeBluetooth({ picks: scanner }) });
		await ble.connect();
		expect(ble.status).toBe('lost');
		expect(ble.error).toBe('Connection failed');
	});

	it('says so in a browser without Web Bluetooth', async () => {
		const ble = service({ bluetooth: null });
		expect(ble.isSupported).toBe(false);
		await ble.connect();
		expect(ble.status).toBe('off');
		expect(ble.error).toMatch(/not supported/);
	});
});

describe('scans', () => {
	async function connected() {
		const scanner = new FakeScanner('s1', 'BCST-47');
		const ble = service({ bluetooth: fakeBluetooth({ picks: scanner }) });
		await ble.connect();
		const scans: string[] = [];
		ble.onScan((text) => scans.push(text));
		return { scanner, ble, scans };
	}

	it('strips a single leading control byte (the documented format)', async () => {
		const { scanner, scans, ble } = await connected();
		// [control_byte] a 1 1 1 0 [newline] [checksum]
		scanner.characteristic.emit([0x02, 0x61, 0x31, 0x31, 0x31, 0x30, 0x0a, 0x00]);
		expect(scans).toEqual(['a1110']);
		expect(ble.lastScan).toBe('a1110');
	});

	it('strips multiple leading control bytes, not just the first', async () => {
		const { scanner, scans } = await connected();
		// The real BCST-47 payload observed live carries a second non-printable byte (0x06).
		scanner.characteristic.emit([0x02, 0x06, 0x61, 0x31, 0x31, 0x31, 0x30, 0x0a, 0x00]);
		expect(scans).toEqual(['a1110']);
	});

	it('joins a scan sent in several notifications', async () => {
		const { scanner, scans } = await connected();
		scanner.characteristic.emit([0x02, 0x61, 0x31]);
		expect(scans).toEqual([]);
		scanner.characteristic.emit([0x32, 0x0a, 0x00]);
		expect(scans).toEqual(['a12']);
	});

	it('keeps delivering scans after the link came back', async () => {
		const { scanner, scans } = await connected();
		scanner.drop();
		await vi.advanceTimersByTimeAsync(1000);
		scanner.characteristic.emit([0x02, 0x61, 0x31, 0x0a, 0x00]);
		expect(scans).toEqual(['a1']);
	});

	it('stops calling a subscriber once it unsubscribed', async () => {
		const { scanner, ble } = await connected();
		const seen: string[] = [];
		const off = ble.onScan((t) => seen.push(t));
		off();
		scanner.characteristic.emit([0x02, 0x61, 0x0a, 0x00]);
		expect(seen).toEqual([]);
	});
});

describe('a dropped link', () => {
	it('reconnects on its own with backoff, keeping the device, until the scanner is back', async () => {
		const scanner = new FakeScanner('s1', 'BCST-47');
		const bluetooth = fakeBluetooth({ picks: scanner });
		const ble = service({ bluetooth });
		await ble.connect();

		scanner.switchOff();
		expect(ble.status).toBe('reconnecting');

		await vi.advanceTimersByTimeAsync(1000); // first try: still off
		expect(scanner.connects).toBe(2);
		expect(ble.status).toBe('reconnecting');
		await vi.advanceTimersByTimeAsync(1999);
		expect(scanner.connects).toBe(2); // waits longer each time
		await vi.advanceTimersByTimeAsync(1);
		expect(scanner.connects).toBe(3);
		// The last delay repeats for as long as the page is open.
		await vi.advanceTimersByTimeAsync(4000);
		await vi.advanceTimersByTimeAsync(4000);
		expect(scanner.connects).toBe(5);

		scanner.switchOn();
		await vi.advanceTimersByTimeAsync(4000);
		expect(ble.status).toBe('connected');
		expect(bluetooth.requestDevice).toHaveBeenCalledTimes(1); // no tap, no picker
		expect(ble.error).toBeNull();
	});

	it('starts over at the short delay after the next drop', async () => {
		const scanner = new FakeScanner('s1', 'BCST-47');
		const ble = service({ bluetooth: fakeBluetooth({ picks: scanner }) });
		await ble.connect();
		scanner.switchOff();
		await vi.advanceTimersByTimeAsync(3000);
		scanner.switchOn();
		await vi.advanceTimersByTimeAsync(4000);
		expect(ble.status).toBe('connected');

		scanner.drop();
		await vi.advanceTimersByTimeAsync(1000);
		expect(ble.status).toBe('connected');
	});
});

describe('after a reload', () => {
	it('reconnects the remembered scanner silently where the browser hands it back', async () => {
		const scanner = new FakeScanner('s1', 'BCST-47');
		const printer = new FakeScanner('p1', 'Q199E');
		const bluetooth = fakeBluetooth({ granted: [printer, scanner] });
		const ble = service({ bluetooth, storage: memoryStorage(remembered('s1', 'BCST-47')) });
		expect(ble.status).toBe('off');
		expect(ble.deviceName).toBe('BCST-47');

		const done = ble.restore();
		expect(ble.status).toBe('connecting');
		await done;

		expect(ble.status).toBe('connected');
		expect(printer.connects).toBe(0);
		expect(bluetooth.requestDevice).not.toHaveBeenCalled();
	});

	it('waits for the scanner to advertise when the first connect fails', async () => {
		const scanner = new FakeScanner('s1', 'BCST-47');
		scanner.on = false;
		const watch = vi.fn(async () => {
			scanner.on = true;
			scanner.dispatchEvent(new Event('advertisementreceived'));
		});
		Object.assign(scanner, { watchAdvertisements: watch });
		const ble = service({
			bluetooth: fakeBluetooth({ granted: [scanner] }),
			storage: memoryStorage(remembered('s1', 'BCST-47')),
		});

		await ble.restore();

		expect(watch).toHaveBeenCalled();
		expect(ble.status).toBe('connected');
	});

	it('shows Tap to reconnect when the browser cannot hand the scanner back, and the tap opens the picker', async () => {
		const scanner = new FakeScanner('s1', 'BCST-47');
		const bluetooth = fakeBluetooth({ picks: scanner }); // no getDevices
		const ble = service({ bluetooth, storage: memoryStorage(remembered('s1', 'BCST-47')) });

		await ble.restore();
		expect(ble.status).toBe('lost');
		expect(ble.error).toBeNull();

		await ble.connect();
		expect(bluetooth.requestDevice).toHaveBeenCalledTimes(1);
		expect(ble.status).toBe('connected');
	});

	it('shows Tap to reconnect when the handed-back scanner does not connect, and the tap retries it', async () => {
		const scanner = new FakeScanner('s1', 'BCST-47');
		scanner.on = false;
		const bluetooth = fakeBluetooth({ granted: [scanner] });
		const ble = service({ bluetooth, storage: memoryStorage(remembered('s1', 'BCST-47')) });

		const done = ble.restore();
		await vi.advanceTimersByTimeAsync(500);
		await done;
		expect(ble.status).toBe('lost');

		scanner.switchOn();
		await ble.connect();
		expect(ble.status).toBe('connected');
		expect(bluetooth.requestDevice).not.toHaveBeenCalled();
	});

	it('does nothing when no scanner was set up, and only once per page', async () => {
		const scanner = new FakeScanner('s1', 'BCST-47');
		const bluetooth = fakeBluetooth({ granted: [scanner] });
		const ble = service({ bluetooth });
		await ble.restore();
		expect(ble.status).toBe('off');

		const again = service({ bluetooth, storage: memoryStorage(remembered('s1', 'BCST-47')) });
		await again.restore();
		again.disconnect();
		await again.restore();
		expect(again.status).toBe('off');
		expect(scanner.connects).toBe(1);
	});
});

describe('disconnect and forget', () => {
	it('disconnect keeps the scanner but does not reconnect', async () => {
		const scanner = new FakeScanner('s1', 'BCST-47');
		const ble = service({ bluetooth: fakeBluetooth({ picks: scanner }) });
		await ble.connect();

		ble.disconnect();
		await vi.advanceTimersByTimeAsync(10_000);

		expect(ble.status).toBe('off');
		expect(ble.deviceName).toBe('BCST-47');
		expect(scanner.connects).toBe(1);
	});

	it('forget drops the remembered scanner and the browser permission, and stops reconnecting', async () => {
		const scanner = new FakeScanner('s1', 'BCST-47');
		const storage = memoryStorage();
		const ble = service({ bluetooth: fakeBluetooth({ picks: scanner }), storage });
		await ble.connect();
		scanner.switchOff();
		expect(ble.status).toBe('reconnecting');

		await ble.forget();
		scanner.switchOn();
		await vi.advanceTimersByTimeAsync(10_000);

		expect(ble.status).toBe('off');
		expect(ble.deviceName).toBeNull();
		expect(scanner.forgotten).toBe(true);
		expect(storage.store.has(BLE_SCANNER_STORAGE_KEY)).toBe(false);
		expect(scanner.connects).toBe(1);
	});

	it('forget after a reload finds the scanner among the granted devices', async () => {
		const scanner = new FakeScanner('s1', 'BCST-47');
		const ble = service({
			bluetooth: fakeBluetooth({ granted: [scanner] }),
			storage: memoryStorage(remembered('s1', 'BCST-47')),
		});
		await ble.forget();
		expect(scanner.forgotten).toBe(true);
		expect(ble.deviceName).toBeNull();
	});
});

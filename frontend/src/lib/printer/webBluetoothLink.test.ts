import { describe, expect, it, vi } from 'vitest';
import { Bitmap } from './bitmap';
import { PickerDismissedError } from './link';
import { buildM110Job, jobBytes } from './m110';
import {
	BLUETOOTH_DEVICE_KEY,
	PRINTER_SERVICE,
	webBluetoothTransport,
	type BluetoothDeviceLike,
	type BluetoothLike,
} from './webBluetoothLink';

const WRITE_CHAR = 0xff02;
const NOTIFY_CHAR = 0xff03;

/**
 * An M110 as Web Bluetooth presents it: GATT service FF00 with the write characteristic FF02
 * (write without response) and the notify characteristic FF03. Writes and the link's pauses go
 * into one timeline, so the pacing of a job can be read off it.
 */
function fakePrinter(
	opts: {
		id?: string;
		name?: string;
		replyToJobs?: boolean;
		battery?: number;
		connectError?: Error;
		notifyError?: Error;
	} = {}
) {
	const timeline: string[] = [];
	const writes: Uint8Array[] = [];
	const notifyListeners = new Set<(event: Event) => void>();
	const disconnectListeners = new Set<() => void>();
	let connected = false;
	let notifying = false;

	const notify = (bytes: number[]) => {
		if (!notifying) return;
		const value = new DataView(Uint8Array.from(bytes).buffer);
		const event = { target: { value } } as unknown as Event;
		for (const listener of [...notifyListeners]) listener(event);
	};

	const writeChar = {
		properties: { writeWithoutResponse: true },
		writeValueWithoutResponse: vi.fn(async (value: BufferSource) => {
			const bytes = new Uint8Array(value as ArrayBuffer).slice();
			writes.push(bytes);
			timeline.push(`write ${bytes.length}`);
			const isFooter = bytes.length === 8 && bytes[0] === 0x1f && bytes[1] === 0xf0;
			if (isFooter && opts.replyToJobs !== false) setTimeout(() => notify([0x1a, 0x0f, 0x0c]), 1);
			const isBatteryQuery =
				bytes.length === 3 && bytes[0] === 0x1f && bytes[1] === 0x11 && bytes[2] === 0x08;
			if (isBatteryQuery && opts.battery !== undefined)
				setTimeout(() => notify([0x1a, 0x04, opts.battery as number]), 1);
		}),
		writeValue: vi.fn(async () => {
			throw new Error('the M110 writes without response');
		}),
	};
	const notifyChar = {
		startNotifications: vi.fn(async () => {
			if (opts.notifyError) throw opts.notifyError;
			notifying = true;
		}),
		stopNotifications: vi.fn(async () => {
			notifying = false;
		}),
		addEventListener: (_type: string, listener: (event: Event) => void) =>
			notifyListeners.add(listener),
		removeEventListener: (_type: string, listener: (event: Event) => void) =>
			notifyListeners.delete(listener),
	};
	const service = {
		getCharacteristic: vi.fn(async (uuid: number | string) => {
			if (uuid === WRITE_CHAR) return writeChar;
			if (uuid === NOTIFY_CHAR) return notifyChar;
			throw new DOMException('No Characteristics matching UUID found.', 'NotFoundError');
		}),
	};
	const device = {
		id: opts.id ?? 'printer-id',
		name: opts.name ?? 'Q199E1234',
		gatt: {
			get connected() {
				return connected;
			},
			connect: vi.fn(async () => {
				if (opts.connectError) throw opts.connectError;
				connected = true;
				return {
					getPrimaryService: vi.fn(async (uuid: number | string) => {
						if (uuid !== PRINTER_SERVICE)
							throw new DOMException('No Services matching UUID found.', 'NotFoundError');
						return service;
					}),
				};
			}),
			disconnect: vi.fn(() => {
				connected = false;
				notifying = false;
			}),
		},
		forget: vi.fn(async () => {}),
		addEventListener: (_type: string, listener: () => void) => disconnectListeners.add(listener),
		removeEventListener: (_type: string, listener: () => void) =>
			disconnectListeners.delete(listener),
	} satisfies BluetoothDeviceLike;

	return {
		device,
		timeline,
		writes,
		get connected() {
			return connected;
		},
		/** The printer drops the GATT link. */
		drop() {
			connected = false;
			notifying = false;
			for (const listener of [...disconnectListeners]) listener();
		},
	};
}

function fakeBluetooth(remembered: BluetoothDeviceLike[] | null, picked?: BluetoothDeviceLike) {
	const bluetooth = {
		requestDevice: vi.fn<BluetoothLike['requestDevice']>(async () => {
			if (!picked)
				throw new DOMException('User cancelled the requestDevice() chooser.', 'NotFoundError');
			return picked;
		}),
		getDevices: vi.fn(async () => remembered ?? []),
	};
	if (remembered === null) {
		// A browser without getDevices() (it is still experimental in Chrome).
		return { requestDevice: bluetooth.requestDevice } satisfies BluetoothLike;
	}
	return bluetooth satisfies BluetoothLike;
}

function memoryStorage(initial: Record<string, string> = {}) {
	const items = new Map(Object.entries(initial));
	return {
		getItem: (key: string) => items.get(key) ?? null,
		setItem: (key: string, value: string) => void items.set(key, value),
		removeItem: (key: string) => void items.delete(key),
	};
}

/** The link's pauses, recorded in the printer's timeline instead of waited. */
function recordWaits(printer: { timeline: string[] }) {
	return async (ms: number) => {
		printer.timeline.push(`wait ${ms}`);
	};
}

const job = (rows = 75) => buildM110Job(new Bitmap(384, rows), { speed: 1, density: 6 });

describe('Web Bluetooth printer link', () => {
	it('sends a job in paced writes: settings, header, 128-byte bitmap chunks, then the footer', async () => {
		const printer = fakePrinter();
		const link = webBluetoothTransport(fakeBluetooth([], printer.device), {
			wait: recordWaits(printer),
			storage: memoryStorage(),
		}).link();
		await link.connect();
		printer.timeline.length = 0;

		// 48 bytes x 6 rows = 288 bytes of bitmap: chunks of 128, 128 and 32.
		await link.writeJob(job(6));

		expect(printer.timeline).toEqual([
			'write 4', // speed
			'wait 30',
			'write 4', // density
			'wait 30',
			'write 3', // media
			'wait 30',
			'write 8', // raster header
			'write 128',
			'wait 20',
			'write 128',
			'wait 20',
			'write 32',
			'wait 300',
			'write 8', // footer
		]);
	});

	it('sends exactly the job bytes, no write longer than 128 bytes', async () => {
		const printer = fakePrinter();
		const link = webBluetoothTransport(fakeBluetooth([], printer.device), {
			wait: recordWaits(printer),
			storage: memoryStorage(),
		}).link();
		await link.connect();
		const sent = job();

		await link.writeJob(sent);

		const joined = Uint8Array.from(printer.writes.flatMap((w) => [...w]));
		expect(joined).toEqual(jobBytes(sent));
		expect(Math.max(...printer.writes.map((w) => w.length))).toBe(128);
	});

	it('waits the pauses for real by default', async () => {
		vi.useFakeTimers();
		try {
			const printer = fakePrinter();
			const link = webBluetoothTransport(fakeBluetooth([], printer.device), {
				storage: memoryStorage(),
			}).link();
			await link.connect();

			const writing = link.writeJob(job(6));
			await vi.advanceTimersByTimeAsync(30 * 3 + 20 * 2 + 300 - 1);
			expect(printer.writes.length).toBe(7); // the footer is still held back
			await vi.advanceTimersByTimeAsync(1);
			await writing;
			expect(printer.writes.length).toBe(8);
		} finally {
			vi.useRealTimers();
		}
	});

	it('hears the done reply on the notify characteristic', async () => {
		const printer = fakePrinter();
		const link = webBluetoothTransport(fakeBluetooth([], printer.device), {
			wait: recordWaits(printer),
			storage: memoryStorage(),
		}).link();
		await link.connect();

		await link.writeJob(job());

		expect(await link.waitForDone(200)).toBe('done');
	});

	it('times out when the printer gives no done reply', async () => {
		const printer = fakePrinter({ replyToJobs: false });
		const link = webBluetoothTransport(fakeBluetooth([], printer.device), {
			wait: recordWaits(printer),
			storage: memoryStorage(),
		}).link();
		await link.connect();

		await link.writeJob(job());

		expect(await link.waitForDone(20)).toBe('timeout');
	});

	it('answers the battery query', async () => {
		const printer = fakePrinter({ battery: 87 });
		const link = webBluetoothTransport(fakeBluetooth([], printer.device), {
			storage: memoryStorage(),
		}).link();
		await link.connect();

		expect(await link.queryBattery(200)).toBe(87);
		expect(printer.writes.at(-1)).toEqual(Uint8Array.from([0x1f, 0x11, 0x08]));
	});

	it("shows the printer's own picker with service FF00 in optionalServices", async () => {
		const printer = fakePrinter({ name: 'Q199E1234' });
		const bluetooth = fakeBluetooth([], printer.device);

		const name = await webBluetoothTransport(bluetooth, { storage: memoryStorage() })
			.link()
			.connect();

		expect(name).toBe('Q199E1234');
		expect(bluetooth.requestDevice).toHaveBeenCalledWith(
			expect.objectContaining({ optionalServices: [PRINTER_SERVICE] })
		);
		const filters = bluetooth.requestDevice.mock.calls[0][0].filters;
		expect(JSON.stringify(filters)).not.toMatch(/BCST|HPRT|Inateck/);
		expect(printer.connected).toBe(true);
	});

	it('says no printer was chosen when the picker is dismissed', async () => {
		await expect(
			webBluetoothTransport(fakeBluetooth([]), { storage: memoryStorage() }).link().connect()
		).rejects.toBeInstanceOf(PickerDismissedError);
	});

	it('fails to connect, and lets go of the printer, when notifications are refused', async () => {
		const printer = fakePrinter({
			notifyError: new DOMException('GATT operation failed: Insufficient Authentication.'),
		});
		const link = webBluetoothTransport(fakeBluetooth([], printer.device), {
			storage: memoryStorage(),
		}).link();

		await expect(link.connect()).rejects.toThrow('Insufficient Authentication');
		expect(link.isOpen).toBe(false);
		expect(printer.connected).toBe(false);
	});

	it('disconnects GATT on close so another device can connect', async () => {
		const printer = fakePrinter();
		const link = webBluetoothTransport(fakeBluetooth([], printer.device), {
			storage: memoryStorage(),
		}).link();
		await link.connect();

		await link.close();

		expect(link.isOpen).toBe(false);
		expect(printer.device.gatt.disconnect).toHaveBeenCalled();
		expect(printer.connected).toBe(false);
	});

	it('notices when the printer drops the link', async () => {
		const printer = fakePrinter();
		const link = webBluetoothTransport(fakeBluetooth([], printer.device), {
			storage: memoryStorage(),
		}).link();
		await link.connect();
		expect(link.isOpen).toBe(true);

		printer.drop();

		expect(link.isOpen).toBe(false);
		await expect(link.writeJob(job())).rejects.toThrow('closed');
		await link.close();
	});
});

describe('Web Bluetooth remembered printer', () => {
	it('reopens the remembered printer via getDevices() without the picker', async () => {
		const printer = fakePrinter({ id: 'printer-id' });
		const scanner = fakePrinter({ id: 'scanner-id', name: 'BCST-47' });
		const bluetooth = fakeBluetooth([scanner.device, printer.device]);
		const storage = memoryStorage({ [BLUETOOTH_DEVICE_KEY]: 'printer-id' });

		await webBluetoothTransport(bluetooth, { storage }).link().connect();

		expect(bluetooth.requestDevice).not.toHaveBeenCalled();
		expect(printer.connected).toBe(true);
		expect(scanner.connected).toBe(false);
	});

	it('remembers the printer chosen in the picker for the next print', async () => {
		const printer = fakePrinter({ id: 'printer-id' });
		const storage = memoryStorage();
		const first = fakeBluetooth([], printer.device);
		await webBluetoothTransport(first, { storage }).link().connect();

		const later = fakeBluetooth([printer.device], printer.device);
		const link = webBluetoothTransport(later, { storage }).link();
		await link.connect();

		expect(later.requestDevice).not.toHaveBeenCalled();
		expect(link.isOpen).toBe(true);
	});

	it('never takes the BLE scanner for the printer', async () => {
		const scanner = fakePrinter({ id: 'scanner-id', name: 'BCST-47' });
		const printer = fakePrinter({ id: 'printer-id' });
		const bluetooth = fakeBluetooth([scanner.device], printer.device);

		await webBluetoothTransport(bluetooth, { storage: memoryStorage() }).link().connect();

		expect(bluetooth.requestDevice).toHaveBeenCalled();
		expect(scanner.connected).toBe(false);
	});

	it('shows the picker on every print where the browser has no getDevices()', async () => {
		const printer = fakePrinter();
		const bluetooth = fakeBluetooth(null, printer.device);
		const transport = webBluetoothTransport(bluetooth, { storage: memoryStorage() });

		const first = transport.link();
		await first.connect();
		await first.close();
		await transport.link().connect();

		expect(bluetooth.requestDevice).toHaveBeenCalledTimes(2);
	});

	it('waits for the remembered printer to advertise when it does not connect at once', async () => {
		const printer = fakePrinter();
		let tries = 0;
		const connect = printer.device.gatt.connect.getMockImplementation()!;
		printer.device.gatt.connect.mockImplementation(async () => {
			if (tries++ === 0) throw new DOMException('Bluetooth Device is no longer in range.');
			return connect();
		});
		const watch = vi.fn(async () => {});
		const device = Object.assign(printer.device, { watchAdvertisements: watch });
		const bluetooth = fakeBluetooth([device]);
		const storage = memoryStorage({ [BLUETOOTH_DEVICE_KEY]: 'printer-id' });

		const link = webBluetoothTransport(bluetooth, { storage, advertisementWaitMs: 5 }).link();
		await link.connect();

		expect(watch).toHaveBeenCalled();
		expect(bluetooth.requestDevice).not.toHaveBeenCalled();
		expect(link.isOpen).toBe(true);
	});

	it('falls back to the picker when the remembered printer cannot be reopened', async () => {
		const gone = fakePrinter({
			connectError: new DOMException('Bluetooth Device is no longer in range.', 'NetworkError'),
		});
		const printer = fakePrinter();
		const bluetooth = fakeBluetooth([gone.device], printer.device);
		const storage = memoryStorage({ [BLUETOOTH_DEVICE_KEY]: 'printer-id' });

		const link = webBluetoothTransport(bluetooth, { storage, advertisementWaitMs: 5 }).link();
		await link.connect();

		expect(bluetooth.requestDevice).toHaveBeenCalled();
		expect(printer.connected).toBe(true);
	});

	it("reports the reopen failure when the picker can no longer open (the click's time ran out)", async () => {
		const gone = fakePrinter({
			connectError: new DOMException('Bluetooth Device is no longer in range.', 'NetworkError'),
		});
		const bluetooth = fakeBluetooth([gone.device]);
		bluetooth.requestDevice.mockRejectedValue(
			new DOMException(
				'Must be handling a user gesture to show a permission request.',
				'SecurityError'
			)
		);
		const storage = memoryStorage({ [BLUETOOTH_DEVICE_KEY]: 'printer-id' });

		await expect(
			webBluetoothTransport(bluetooth, { storage, advertisementWaitMs: 5 }).link().connect()
		).rejects.toThrow('no longer in range');
	});
});

describe('Web Bluetooth pairing', () => {
	it('Set up always shows the picker and replaces the printer remembered before', async () => {
		const old = fakePrinter({ id: 'old-id' });
		const chosen = fakePrinter({ id: 'new-id', name: 'Q468' });
		const scanner = fakePrinter({ id: 'scanner-id' });
		const bluetooth = fakeBluetooth([old.device, scanner.device, chosen.device], chosen.device);
		const storage = memoryStorage({ [BLUETOOTH_DEVICE_KEY]: 'old-id' });

		expect(await webBluetoothTransport(bluetooth, { storage }).pick()).toBe('Q468');

		expect(bluetooth.requestDevice).toHaveBeenCalled();
		expect(old.device.forget).toHaveBeenCalled();
		expect(scanner.device.forget).not.toHaveBeenCalled();
		expect(storage.getItem(BLUETOOTH_DEVICE_KEY)).toBe('new-id');
	});

	it('Forget drops the printer and leaves the BLE scanner alone', async () => {
		const printer = fakePrinter({ id: 'printer-id' });
		const scanner = fakePrinter({ id: 'scanner-id' });
		const bluetooth = fakeBluetooth([printer.device, scanner.device]);
		const storage = memoryStorage({ [BLUETOOTH_DEVICE_KEY]: 'printer-id' });

		await webBluetoothTransport(bluetooth, { storage }).forget();

		expect(printer.device.forget).toHaveBeenCalled();
		expect(scanner.device.forget).not.toHaveBeenCalled();
		expect(storage.getItem(BLUETOOTH_DEVICE_KEY)).toBeNull();
	});
});

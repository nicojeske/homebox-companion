// Stub BLE scanner for live checks: a fake navigator.bluetooth holding one Inateck BCST-47 whose
// GATT service FF00 notifies scans on FF01, framed like the real one: 0x02 <text> 0x0A <checksum>,
// split into 20-byte notifications. pw.py --ble adds it as an init script, after printer-stub.js
// (which hides navigator.bluetooth), so it wins when both are loaded.
//
// window.__ble (the page's console, pw.py's `send`, or a Playwright evaluate):
//   scan(text, chunk=20)     one scan; false (and nothing sent) when the link is down or not
//                            notifying. chunk=0 sends the frame as one notification
//   burst(codes, gapMs=150)  scans one after another, gapMs apart (a real scanner sends codes
//                            ~100-300 ms apart; one tick is not realistic). Resolves to how many
//                            were delivered
//   drop()                   the link drops, the scanner stays on: the app reconnects in ~1 s
//   power(on)                switch the scanner off (drops the link; connects fail) or on (the
//                            app's backoff loop reconnects on its next try, up to 30 s apart)
//   rememberDevice(on)       whether the browser hands granted scanners back
//                            (navigator.bluetooth.getDevices, Chrome's permissions-backend flag).
//                            Read at app start: reload after changing it
//   picker(ok)               the picker returns the scanner (default) or is dismissed
//   state()                  {connected, notifying, on, remember, granted, events}
// The settings live in localStorage ('__bleOff', '__bleRemember', '__bleGranted',
// '__blePickerCancel', '__bleConnectMs' = connect delay, default 300), so they survive reloads.
// window.__ble.events logs requestDevice/connect/notify/drop/forget calls.
(() => {
	const ID = 'stub-bcst-47';
	const flag = (key) => localStorage.getItem(key) === '1';
	const setFlag = (key, on) => (on ? localStorage.setItem(key, '1') : localStorage.removeItem(key));
	const events = [];
	const note = (e) => events.push(`${Math.round(performance.now())} ${e}`);

	class Characteristic extends EventTarget {
		value = undefined;
		notifying = false;
		async startNotifications() {
			this.notifying = true;
			note('notify on');
			return this;
		}
		async stopNotifications() {
			this.notifying = false;
			return this;
		}
	}
	const characteristic = new Characteristic();
	const service = { getCharacteristic: async () => characteristic };
	let connected = false;

	const device = new EventTarget();
	Object.assign(device, {
		id: ID,
		name: 'BCST-47',
		gatt: {
			get connected() {
				return connected;
			},
			async connect() {
				note('connect');
				await new Promise((r) =>
					setTimeout(r, Number(localStorage.getItem('__bleConnectMs') ?? 300))
				);
				if (flag('__bleOff')) {
					note('connect failed: off');
					throw new DOMException('Bluetooth Device is no longer in range.', 'NetworkError');
				}
				connected = true;
				return { getPrimaryService: async () => service };
			},
			disconnect() {
				connected = false;
				characteristic.notifying = false;
			},
		},
		async forget() {
			note('forget');
			setFlag('__bleGranted', false);
		},
		async watchAdvertisements() {
			if (!flag('__bleOff'))
				setTimeout(() => device.dispatchEvent(new Event('advertisementreceived')), 100);
		},
	});

	const bluetooth = {
		async requestDevice(options) {
			note(`requestDevice ${JSON.stringify(options.filters)}`);
			if (flag('__blePickerCancel'))
				throw new DOMException('User cancelled the requestDevice() chooser.', 'NotFoundError');
			setFlag('__bleGranted', true);
			return device;
		},
		getAvailability: async () => true,
		addEventListener() {},
		removeEventListener() {},
	};
	if (flag('__bleRemember'))
		bluetooth.getDevices = async () => (flag('__bleGranted') ? [device] : []);
	Object.defineProperty(navigator, 'bluetooth', { configurable: true, get: () => bluetooth });

	const drop = () => {
		if (!connected) return false;
		connected = false;
		characteristic.notifying = false;
		note('drop');
		device.dispatchEvent(new Event('gattserverdisconnected'));
		return true;
	};
	const scan = (text, chunk = 20) => {
		if (!connected || !characteristic.notifying) {
			console.warn(`__ble.scan(${JSON.stringify(text)}): the scanner is not connected`);
			return false;
		}
		const bytes = [0x02, ...new TextEncoder().encode(text), 0x0a, 0x00];
		const size = chunk > 0 ? chunk : bytes.length;
		for (let i = 0; i < bytes.length; i += size) {
			characteristic.value = new DataView(new Uint8Array(bytes.slice(i, i + size)).buffer);
			characteristic.dispatchEvent(new Event('characteristicvaluechanged'));
		}
		return true;
	};

	window.__ble = {
		events,
		scan,
		async burst(codes, gapMs = 150) {
			let sent = 0;
			for (const [i, code] of codes.entries()) {
				if (i > 0) await new Promise((r) => setTimeout(r, gapMs));
				if (scan(code)) sent++;
			}
			return sent;
		},
		drop,
		power(on) {
			setFlag('__bleOff', !on);
			note(on ? 'power on' : 'power off');
			if (!on) drop();
		},
		rememberDevice(on) {
			setFlag('__bleRemember', on);
			return 'reload to apply';
		},
		picker(ok) {
			setFlag('__blePickerCancel', !ok);
		},
		state: () => ({
			connected,
			notifying: characteristic.notifying,
			on: !flag('__bleOff'),
			remember: flag('__bleRemember'),
			granted: flag('__bleGranted'),
			events,
		}),
	};
})();

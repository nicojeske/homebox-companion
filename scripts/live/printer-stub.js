// Stub M110 printer for live checks: a fake navigator.serial that answers like the Phomemo M110.
// Loaded before the app (pw.py --printer adds it as an init script; up.sh --printer-stub injects
// it into the built index.html for Orca). It does nothing until a mode is set, then the app must
// reload, because printing support is feature-detected at load.
//
// localStorage '__printerStub' (the mode):
//   'serial'  fake Web Serial printer: answers each job with 1a 0f 0c (done) and the battery
//             query 1f 11 08 with 1a 04 <pct>; navigator.bluetooth is hidden
//   'none'    hide navigator.serial and navigator.bluetooth (a browser that cannot print;
//             Orca's browser has Web Serial, so this state needs the stub too)
//   unset     leave the browser as it is
// Knobs, read on every job (localStorage):
//   '__stubSilent'='1'       stop answering jobs (the printer was switched off)
//   '__stubSilentAfter'=N    answer N more jobs, then go silent
//   '__stubDismissPicker'='1' the port picker is dismissed
//   '__stubDelay'=ms          delay before the done reply (default 150)
//   '__stubBattery'=pct       battery reply (default 73)
// Inspect: window.__stubJobBytes (base64 per job, for decode-jobs.py), sessionStorage '__stubLog'
// (open/close/job/battery events), localStorage '__stubJobs' (job count).
(() => {
	const mode = localStorage.getItem('__printerStub');
	if (!mode) return;
	const define = (name, value) =>
		Object.defineProperty(navigator, name, { configurable: true, get: () => value });
	define('bluetooth', undefined);
	if (mode === 'none') {
		define('serial', undefined);
		return;
	}
	const SPP = '00001101-0000-1000-8000-00805f9b34fb';
	const log = JSON.parse(sessionStorage.getItem('__stubLog') || '[]');
	const note = (entry) => {
		log.push(entry);
		sessionStorage.setItem('__stubLog', JSON.stringify(log.slice(-200)));
	};
	const knob = (key, fallback) => localStorage.getItem(key) ?? fallback;

	class FakePort {
		readable = null;
		writable = null;
		#ctrl = null;
		getInfo() {
			return { bluetoothServiceClassId: SPP };
		}
		async open() {
			note('open');
			this.readable = new ReadableStream({ start: (c) => (this.#ctrl = c) });
			const port = this;
			this.writable = new WritableStream({
				write(chunk) {
					const b = Array.from(chunk);
					if (b.length === 3 && b[0] === 0x1f && b[1] === 0x11 && b[2] === 0x08) {
						note('battery?');
						setTimeout(() => port.#push([0x1a, 0x04, Number(knob('__stubBattery', '73'))]), 30);
						return;
					}
					const n = Number(knob('__stubJobs', '0')) + 1;
					localStorage.setItem('__stubJobs', String(n));
					let silent = knob('__stubSilent', '') === '1';
					const after = localStorage.getItem('__stubSilentAfter');
					if (!silent && after !== null) {
						if (Number(after) <= 0) {
							silent = true;
							localStorage.setItem('__stubSilent', '1');
							localStorage.removeItem('__stubSilentAfter');
						} else localStorage.setItem('__stubSilentAfter', String(Number(after) - 1));
					}
					note(`job ${n} ${b.length}B ${silent ? 'silent' : 'done'}`);
					(window.__stubJobBytes ||= []).push(btoa(String.fromCharCode(...b)));
					if (!silent)
						setTimeout(() => port.#push([0x1a, 0x0f, 0x0c]), Number(knob('__stubDelay', '150')));
				},
			});
		}
		#push(bytes) {
			try {
				this.#ctrl?.enqueue(Uint8Array.from(bytes));
			} catch {
				// the link was closed before the reply
			}
		}
		async close() {
			note('close');
			try {
				this.#ctrl?.close();
			} catch {
				// already closed
			}
			this.readable = null;
			this.writable = null;
		}
		async forget() {
			note('forget');
			localStorage.removeItem('__stubGranted');
		}
	}

	const port = new FakePort();
	define('serial', {
		async getPorts() {
			return localStorage.getItem('__stubGranted') ? [port] : [];
		},
		async requestPort() {
			note('requestPort');
			if (knob('__stubDismissPicker', '') === '1')
				throw new DOMException('No port selected by the user.', 'NotFoundError');
			localStorage.setItem('__stubGranted', '1');
			return port;
		},
		addEventListener() {},
		removeEventListener() {},
	});
})();

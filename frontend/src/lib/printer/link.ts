import { BATTERY_QUERY, readReplies, type M110Job, type M110Replies } from './m110';

/**
 * The printer link seam: how print jobs reach the M110. One interface, one implementation per
 * transport (Web Serial, Web Bluetooth), plus a fake for tests (`fakeLink.ts`).
 * The driver (`driver.ts`) only talks to this interface.
 */

/** The browser API a link runs over. Picked by feature detection (`transport.ts`), no setting. */
export type PrinterTransport = 'web-serial' | 'web-bluetooth';

/** The user closed the printer picker without choosing a printer. */
export class PickerDismissedError extends Error {
	constructor(options?: ErrorOptions) {
		super('No printer was chosen', options);
		this.name = 'PickerDismissedError';
	}
}

/** How the printer answered a job. */
export type JobReply = 'done' | 'rejected' | 'timeout';

export interface PrinterLink {
	/**
	 * Open the link to this browser's remembered printer, or show the picker when there is none
	 * (or the browser cannot reopen it). Must run inside the user's click. Resolves with the
	 * printer's name; rejects with PickerDismissedError when the picker is closed unchosen.
	 */
	connect(): Promise<string>;
	/** Send one job (one row). */
	writeJob(job: M110Job): Promise<void>;
	/** The printer's answer to the job last written; 'timeout' when none came in time. */
	waitForDone(timeoutMs: number): Promise<JobReply>;
	/** Ask the battery level (percent); null when the printer doesn't answer in time. */
	queryBattery(timeoutMs: number): Promise<number | null>;
	/** False once closed, or when the printer or the browser dropped the link. */
	readonly isOpen: boolean;
	/** Close the link so another device can connect next. Never throws. */
	close(): Promise<void>;
}

/** Pairing for one transport: the picker, forgetting, and links to the remembered printer. */
export interface PrinterTransportAdapter {
	readonly transport: PrinterTransport;
	/** Shown in Settings → Printer, e.g. "Web Serial". */
	readonly label: string;
	/**
	 * Show the picker (always) and remember the chosen printer. Resolves with its name; rejects
	 * with PickerDismissedError when the picker is closed without a choice.
	 */
	pick(): Promise<string>;
	/** Make this browser forget the remembered printer, so the next print shows the picker. */
	forget(): Promise<void>;
	/** A closed link to the remembered printer; `connect()` opens it. */
	link(): PrinterLink;
}

/**
 * Base for links over a byte stream: implementations send bytes and feed what the printer
 * sends back into `received`; replies (done, rejected, battery) are read here.
 */
export abstract class ByteStreamLink implements PrinterLink {
	#received: number[] = [];
	#listeners = new Set<() => void>();

	abstract connect(): Promise<string>;
	abstract get isOpen(): boolean;
	abstract close(): Promise<void>;
	/** Send one job the way this transport needs it. */
	protected abstract sendJob(job: M110Job): Promise<void>;
	/** Send a short command. */
	protected abstract send(bytes: Uint8Array): Promise<void>;

	/** Bytes the printer sent. */
	protected received(bytes: Uint8Array): void {
		this.#received.push(...bytes);
		for (const listener of [...this.#listeners]) listener();
	}

	async writeJob(job: M110Job): Promise<void> {
		// Replies count from here, so a done that arrives while the job is still being written
		// is not missed, and an earlier job's done is not mistaken for this one's.
		this.#received = [];
		await this.sendJob(job);
	}

	waitForDone(timeoutMs: number): Promise<JobReply> {
		return this.#waitFor<JobReply>(
			(r) => (r.done ? 'done' : r.rejected ? 'rejected' : undefined),
			timeoutMs,
			'timeout'
		);
	}

	async queryBattery(timeoutMs: number): Promise<number | null> {
		this.#received = [];
		const reading = this.#waitFor((r) => r.battery ?? undefined, timeoutMs, null);
		try {
			await this.send(BATTERY_QUERY);
		} catch {
			return null;
		}
		return reading;
	}

	#waitFor<T>(
		read: (r: M110Replies) => T | undefined,
		timeoutMs: number,
		onTimeout: T
	): Promise<T> {
		return new Promise((resolve) => {
			const check = () => {
				const value = read(readReplies(Uint8Array.from(this.#received)));
				if (value === undefined) return;
				finish();
				resolve(value);
			};
			const timer = setTimeout(() => {
				finish();
				resolve(onTimeout);
			}, timeoutMs);
			const finish = () => {
				clearTimeout(timer);
				this.#listeners.delete(check);
			};
			this.#listeners.add(check);
			check();
		});
	}
}

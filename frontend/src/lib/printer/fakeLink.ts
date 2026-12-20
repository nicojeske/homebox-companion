import {
	ByteStreamLink,
	PickerDismissedError,
	type PrinterTransport,
	type PrinterTransportAdapter,
} from './link';
import { BATTERY_QUERY, type M110Job } from './m110';

/**
 * A printer link for tests: answers jobs and battery queries like an M110 would, and records
 * what was sent. Not used by the app.
 */

export type FakeReply = 'done' | 'rejected' | 'silent';

export interface FakePrinterOptions {
	name?: string;
	/** The answer to each job in turn; jobs past the end are answered 'done'. */
	replies?: FakeReply[];
	/** 'later' (default) answers after the write finished; 'during-write' while it is going out. */
	replyTiming?: 'later' | 'during-write';
	/** Answer to the battery query; null stays silent. */
	battery?: number | null;
	connectError?: Error;
	/** Index of the job whose write fails. */
	writeErrorAtJob?: number;
	/** The printer drops the link right after answering the last job it was given. */
	dropAfterLastJob?: boolean;
}

const REPLY_BYTES: Record<Exclude<FakeReply, 'silent'>, number[]> = {
	done: [0x1a, 0x0f, 0x0c],
	rejected: [0x1a, 0x0b, 0xb8],
};

export class FakePrinterLink extends ByteStreamLink {
	readonly transport: PrinterTransport = 'web-serial';
	/** Every job written, in order. */
	readonly jobs: M110Job[] = [];
	/** Every short command sent (battery queries). */
	readonly sent: Uint8Array[] = [];
	/** What happened, in order: 'job', the reply given ('done', 'rejected', 'silent'), 'battery?'. */
	readonly log: string[] = [];
	connectCount = 0;
	closeCount = 0;
	#open = false;
	readonly #options: FakePrinterOptions;

	constructor(options: FakePrinterOptions = {}) {
		super();
		this.#options = options;
	}

	get isOpen(): boolean {
		return this.#open;
	}

	async connect(): Promise<string> {
		this.connectCount++;
		if (this.#options.connectError) throw this.#options.connectError;
		this.#open = true;
		return this.#options.name ?? 'M110';
	}

	async close(): Promise<void> {
		if (this.#open) this.closeCount++;
		this.#open = false;
	}

	protected async sendJob(job: M110Job): Promise<void> {
		const index = this.jobs.length;
		if (index === this.#options.writeErrorAtJob) throw new Error('The device has been lost.');
		this.jobs.push(job);
		this.log.push('job');
		const reply = this.#options.replies?.[index] ?? 'done';
		const answer = () => {
			this.log.push(reply);
			if (reply !== 'silent') this.received(Uint8Array.from(REPLY_BYTES[reply]));
			if (this.#options.dropAfterLastJob) this.#open = false;
		};
		if (this.#options.replyTiming === 'during-write') answer();
		else setTimeout(answer, 1);
	}

	protected async send(bytes: Uint8Array): Promise<void> {
		this.sent.push(bytes);
		const battery = this.#options.battery;
		if (bytes.length === BATTERY_QUERY.length && bytes.every((b, i) => b === BATTERY_QUERY[i])) {
			this.log.push('battery?');
			if (battery !== undefined && battery !== null) {
				setTimeout(() => this.received(Uint8Array.from([0x1a, 0x04, battery])), 1);
			}
		}
	}
}

export interface FakeTransport extends PrinterTransportAdapter {
	/** Every link handed out, in order (one per print). */
	readonly links: FakePrinterLink[];
	pickCount: number;
	forgetCount: number;
}

/**
 * A transport whose links are FakePrinterLinks with `options` (or, given a function, the options
 * for the n-th link handed out, counted from 0). `picked` is the name the picker returns; null
 * means the picker is dismissed.
 */
export function fakePrinterTransport(
	options: FakePrinterOptions | ((linkIndex: number) => FakePrinterOptions) = {},
	picked: string | null = 'M110'
): FakeTransport {
	const transport: FakeTransport = {
		transport: 'web-serial',
		label: 'Web Serial',
		links: [],
		pickCount: 0,
		forgetCount: 0,
		async pick() {
			transport.pickCount++;
			if (picked === null) throw new PickerDismissedError();
			return picked;
		},
		async forget() {
			transport.forgetCount++;
		},
		link() {
			const link = new FakePrinterLink(
				typeof options === 'function' ? options(transport.links.length) : options
			);
			transport.links.push(link);
			return link;
		},
	};
	return transport;
}

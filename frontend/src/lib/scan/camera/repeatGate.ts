/**
 * In continuous mode the camera sees the same code on frame after frame. The gate lets a code
 * through once, then holds it back while it stays in view; it counts again after it was out of
 * view for `pauseMs`, or as soon as another code was read in between.
 */
export class RepeatGate {
	private last: string | null = null;
	private lastSeen = Number.NEGATIVE_INFINITY;

	constructor(private readonly pauseMs: number) {}

	/** Whether `code`, seen at `now` (ms), is a new read. */
	pass(code: string, now: number): boolean {
		const fresh = code !== this.last || now - this.lastSeen > this.pauseMs;
		this.last = code;
		this.lastSeen = now;
		return fresh;
	}
}

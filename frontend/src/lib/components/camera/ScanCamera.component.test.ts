import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	submit: vi.fn(() => Promise.resolve()),
	read: vi.fn<(image: unknown) => Promise<string[]>>(),
	loadCodeReader: vi.fn(),
	ble: {
		isSupported: true,
		status: 'off',
		deviceName: null as string | null,
		get connecting() {
			return this.status === 'connecting' || this.status === 'reconnecting';
		},
	},
	capabilities: {} as Record<string, unknown>,
	stop: vi.fn(),
	applyConstraints: vi.fn(() => Promise.resolve()),
	getUserMedia: vi.fn(),
	pushState: vi.fn(),
	page: { state: {} as Record<string, unknown> },
}));

vi.mock('$app/navigation', () => ({ beforeNavigate: vi.fn(), pushState: mocks.pushState }));
vi.mock('$app/state', () => ({ page: mocks.page }));
vi.mock('$lib/stores/device.svelte', () => ({ device: { isTouch: true } }));
vi.mock('$lib/scan/scanRouter.svelte', () => ({ scanRouter: { submit: mocks.submit } }));
vi.mock('$lib/services/bleScanner.svelte', () => ({ bleScanner: mocks.ble }));
vi.mock('$lib/scan/camera/codeReader', () => ({ loadCodeReader: mocks.loadCodeReader }));

import ScanCamera from './ScanCamera.svelte';
import { cameraResult } from '$lib/scan/camera/cameraResult.svelte';
import { cameraScan, type CameraMode } from '$lib/scan/camera/cameraScan.svelte';

function fakeStream() {
	const track = {
		stop: mocks.stop,
		getCapabilities: () => mocks.capabilities,
		applyConstraints: mocks.applyConstraints,
	};
	return { getTracks: () => [track], getVideoTracks: () => [track] };
}

function open(mode: CameraMode) {
	cameraScan.open(mode);
	return render(ScanCamera, { mode });
}

describe('ScanCamera', () => {
	beforeEach(() => {
		mocks.submit.mockClear();
		mocks.read.mockReset().mockResolvedValue([]);
		mocks.loadCodeReader.mockReset().mockResolvedValue({ read: mocks.read });
		mocks.capabilities = {};
		mocks.stop.mockClear();
		mocks.applyConstraints.mockClear();
		mocks.getUserMedia.mockReset().mockImplementation(async () => fakeStream());
		Object.assign(mocks.ble, { isSupported: true, status: 'off', deviceName: null });
		vi.stubGlobal('isSecureContext', true);
		Object.defineProperty(navigator, 'mediaDevices', {
			configurable: true,
			value: { getUserMedia: mocks.getUserMedia },
		});
		vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
		vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(1080);
		vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(1920);
		vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
			drawImage: vi.fn(),
			getImageData: (_x: number, _y: number, width: number, height: number) => ({ width, height }),
		} as never);
		vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) =>
			setTimeout(() => cb(0), 5)
		);
	});

	afterEach(() => {
		cameraScan.close();
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	it('asks for the back camera at a high resolution', async () => {
		open('single');
		await waitFor(() => expect(mocks.getUserMedia).toHaveBeenCalled());
		expect(mocks.getUserMedia.mock.calls[0][0]).toMatchObject({
			video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } },
		});
	});

	it('single: reads one code, closes the camera and hands the code to the router', async () => {
		mocks.read.mockResolvedValueOnce([]).mockResolvedValue(['a1281']);
		open('single');
		await waitFor(() => expect(mocks.submit).toHaveBeenCalledWith('a1281'));
		expect(mocks.submit).toHaveBeenCalledTimes(1);
		expect(cameraScan.mode).toBeNull();
		expect(mocks.stop).toHaveBeenCalled();
	});

	it('decodes more than the old 400 px square of the frame', async () => {
		open('single');
		await waitFor(() => expect(mocks.read).toHaveBeenCalled());
		const image = mocks.read.mock.calls[0][0] as { width: number; height: number };
		expect(Math.max(image.width, image.height)).toBeGreaterThan(400);
	});

	it('continuous: keeps reading, sends a code once while it stays in view', async () => {
		mocks.read.mockResolvedValue(['a1281']);
		open('continuous');
		await waitFor(() => expect(mocks.read.mock.calls.length).toBeGreaterThan(3));
		expect(mocks.submit.mock.calls).toEqual([['a1281']]);
		expect(cameraScan.mode).toBe('continuous');
		mocks.read.mockResolvedValue(['4006381333931']);
		await waitFor(() => expect(mocks.submit).toHaveBeenCalledWith('4006381333931'));
		expect(cameraScan.mode).toBe('continuous');
	});

	it('shows what was read on a card that updates in place and pulls up for each new read', async () => {
		open('continuous');
		expect(screen.queryByTestId('camera-result')).not.toBeInTheDocument();
		const update = cameraResult.start({ tone: 'wait', text: 'Looking up 4006381333931…' });
		const card = await screen.findByTestId('camera-result');
		expect(card).toHaveTextContent('Looking up 4006381333931…');
		expect(card).toHaveClass('animate-card-pull');
		update?.({ tone: 'ok', text: 'Bosch drill found' });
		await waitFor(() => expect(card).toHaveTextContent('Bosch drill found'));
		expect(screen.getByTestId('camera-result')).toBe(card);
		expect(screen.getByRole('status')).toContainElement(card);

		cameraResult.start({ tone: 'ok', text: 'Tag 000-107 set' });
		await waitFor(() =>
			expect(screen.getByTestId('camera-result')).toHaveTextContent('Tag 000-107 set')
		);
		expect(screen.getByTestId('camera-result')).not.toBe(card);
		expect(cameraScan.mode).toBe('continuous');
	});

	it("the card has the result's button", async () => {
		const run = vi.fn();
		open('continuous');
		cameraResult.start({ tone: 'fail', text: 'Not for adding', action: { label: 'Open', run } });
		await fireEvent.click(await screen.findByRole('button', { name: 'Open' }));
		expect(run).toHaveBeenCalledTimes(1);
	});

	it('toasts stay clear of the card and hint while the camera is open', () => {
		vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(132);
		const clear = () => document.documentElement.style.getPropertyValue('--camera-foot-height');
		const { unmount } = open('continuous');
		expect(clear()).toBe('132px');
		unmount();
		expect(clear()).toBe('');
	});

	it('the safe area adds to the padding of the hint and the top bar', () => {
		open('continuous');
		// `pb-safe` and `pt-safe` set the padding outright: on their own they are 0 without a notch.
		const hint = screen.getByText('Keeps reading until you close it.');
		expect(hint.closest('.pb-safe')).not.toHaveClass('py-md');
		expect(hint.closest('.py-md')).toBeInTheDocument();
		const close = screen.getByRole('button', { name: 'Close camera' });
		expect(close.closest('.pt-safe')).not.toHaveClass('py-sm');
		expect(close.closest('.py-sm')).toBeInTheDocument();
	});

	it('closed from outside (a question needs an answer) takes its history entry off', () => {
		const back = vi.spyOn(history, 'back').mockImplementation(() => {});
		const { unmount } = open('continuous');
		cameraScan.close();
		unmount();
		expect(back).toHaveBeenCalledTimes(1);
	});

	it('shows the torch only when the camera track has one', async () => {
		const { unmount } = open('single');
		await waitFor(() => expect(mocks.read).toHaveBeenCalled());
		expect(screen.queryByRole('button', { name: /torch/i })).not.toBeInTheDocument();
		unmount();

		mocks.capabilities = { torch: true };
		open('single');
		const torch = await screen.findByRole('button', { name: 'Torch on' });
		await fireEvent.click(torch);
		expect(mocks.applyConstraints).toHaveBeenCalledWith({ advanced: [{ torch: true }] });
		expect(await screen.findByRole('button', { name: 'Torch off' })).toBeInTheDocument();
	});

	it('opening adds a same-page history entry, so Back closes only the camera', () => {
		mocks.pushState.mockClear();
		open('single');
		expect(mocks.pushState).toHaveBeenCalledWith('', { scanCamera: true });
	});

	it('closing with ✕ takes its history entry off again', async () => {
		const back = vi.spyOn(history, 'back').mockImplementation(() => {});
		open('continuous');
		mocks.page.state = { scanCamera: true };
		await fireEvent.click(screen.getByRole('button', { name: 'Close camera' }));
		expect(back).toHaveBeenCalledTimes(1);
		mocks.page.state = {};
		back.mockRestore();
	});

	it('close stops the camera', async () => {
		open('continuous');
		await waitFor(() => expect(mocks.read).toHaveBeenCalled());
		await fireEvent.click(screen.getByRole('button', { name: 'Close camera' }));
		expect(cameraScan.mode).toBeNull();
	});

	it('shows the BLE scanner state at the top', async () => {
		Object.assign(mocks.ble, { status: 'connected', deviceName: 'BCST-47' });
		const { unmount } = open('single');
		expect(screen.getByTestId('camera-ble')).toHaveTextContent('BCST-47 connected');
		unmount();
		mocks.ble.status = 'lost';
		open('single');
		expect(screen.getByTestId('camera-ble')).toHaveTextContent('BLE scanner disconnected');
	});

	it('without HTTPS offers a photo instead', async () => {
		vi.stubGlobal('isSecureContext', false);
		open('single');
		expect(await screen.findByText(/needs HTTPS/)).toBeInTheDocument();
		expect(screen.getByRole('button', { name: /Take a photo/ })).toBeInTheDocument();
		expect(mocks.getUserMedia).not.toHaveBeenCalled();
	});

	it('a refused camera says so and offers a photo and a retry', async () => {
		mocks.getUserMedia.mockRejectedValue(
			Object.assign(new Error('denied'), { name: 'NotAllowedError' })
		);
		open('single');
		expect(await screen.findByText(/permission denied/)).toBeInTheDocument();
		expect(screen.getByRole('button', { name: /Try the camera again/ })).toBeInTheDocument();
	});
});

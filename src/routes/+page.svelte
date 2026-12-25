<script lang="ts">
	import { browser } from '$app/env';
	import { DEVICES, resolveDeviceModel, type BusinessCard } from '#lib/card/types.ts';
	import { renderBusinessCard } from '#lib/card/renderer.ts';
	import { renderImageBmp, type ImageFit, type LoadedImage } from '#lib/card/image.ts';
	import { validateCard } from '#lib/card/validation.ts';
	import { CrossPointClient } from '#lib/crosspoint/client.ts';
	import type { ConnectionState, DeviceConfig } from '#lib/crosspoint/types.ts';
	import {
		loadCard,
		saveCard,
		clearCard,
		loadDeviceConfig,
		saveDeviceConfig
	} from '#lib/storage/local-card.ts';
	import DeviceStatus from '#lib/ui/DeviceStatus.svelte';
	import CardPreview from '#lib/ui/CardPreview.svelte';
	import CardForm from '#lib/ui/CardForm.svelte';
	import OrientationSelector from '#lib/ui/OrientationSelector.svelte';
	import DeviceSelector from '#lib/ui/DeviceSelector.svelte';
	import SendButton, { type SendState } from '#lib/ui/SendButton.svelte';
	import ImagePicker from '#lib/ui/ImagePicker.svelte';

	const CARD_FILENAME = 'business-card.bmp';
	const IMAGE_FILENAME = 'cover-image.bmp';
	const POLL_MS = 3000;

	let card: BusinessCard = $state(loadCard());
	let deviceConfig: DeviceConfig = $state(loadDeviceConfig());

	let connection: ConnectionState = $state('unknown');
	let detectedDevice = $state('');
	let sendState: SendState = $state('idle');
	let sendMessage = $state('');
	let showSettings = $state(false);
	// Kept in memory only: decoded images are too big for localStorage.
	let image: LoadedImage | null = $state.raw(null);
	/** Which panel is open: decides what the preview shows and what gets generated and sent. */
	let mode = $state<'card' | 'image'>('card');
	const TABS = [
		{ value: 'card', label: 'Information' },
		{ value: 'image', label: 'Cover' }
	] as const;

	/** ARIA tabs pattern: arrow keys switch tabs and move focus. */
	function tabKey(e: KeyboardEvent) {
		if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
		mode = mode === 'card' ? 'image' : 'card';
		document.getElementById(`tab-${mode}`)?.focus();
	}
	let fit: ImageFit = $state('cover');

	const client = $derived(new CrossPointClient({ ...deviceConfig }));
	const validation = $derived(validateCard(card));
	const canGenerate = $derived(mode === 'image' ? image !== null : validation.valid);
	const filename = $derived(mode === 'image' ? IMAGE_FILENAME : CARD_FILENAME);
	const what = $derived(mode === 'image' ? 'Image' : 'Card');

	// Persist card + device config on change.
	$effect(() => {
		saveCard($state.snapshot(card));
	});
	$effect(() => {
		saveDeviceConfig($state.snapshot(deviceConfig));
	});

	// Device detection polling.
	async function checkDevice() {
		if (!browser || document.visibilityState === 'hidden') return;
		if (connection === 'unknown') connection = 'checking';
		try {
			const status = await client.status();
			const model = resolveDeviceModel(status.device);
			if (model) {
				// A supported device was found — switch to it automatically.
				if (model !== card.device) card.device = model;
				detectedDevice = DEVICES[model].short;
				connection = 'connected';
			} else {
				detectedDevice = status.device;
				connection = 'unsupported';
			}
		} catch {
			connection = 'disconnected';
		}
	}

	$effect(() => {
		if (!browser) return;
		checkDevice();
		const timer = setInterval(checkDevice, POLL_MS);
		return () => clearInterval(timer);
	});

	async function generateBmp(): Promise<Blob> {
		if (mode === 'image' && image) {
			return renderImageBmp(image, fit, card.device, card.orientation);
		}
		return renderBusinessCard($state.snapshot(card));
	}

	async function send() {
		if (!canGenerate) return;
		sendMessage = '';
		try {
			sendState = 'generating';
			const blob = await generateBmp();
			sendState = 'uploading';
			if (deviceConfig.setAsSleepScreen) {
				await client.setAsSleepScreen(blob, filename, deviceConfig.onlyLatestSleepImage);
				sendState = 'success';
				sendMessage = `${what} uploaded and set as sleep screen. It will appear whenever the device sleeps.`;
			} else {
				await client.upload(blob, filename);
				sendState = 'success';
				sendMessage = `${what} uploaded. Open the image from the device file browser to display it.`;
			}
		} catch (err) {
			sendState = 'error';
			sendMessage = err instanceof Error ? err.message : 'Unknown error.';
		} finally {
			setTimeout(() => (sendState = 'idle'), 4000);
		}
	}

	async function download() {
		if (!canGenerate) return;
		const blob = await generateBmp();
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = filename;
		a.click();
		URL.revokeObjectURL(url);
	}

	function reset() {
		if (confirm('Clear all card information?')) {
			clearCard();
			card = loadCard();
		}
	}
</script>

<svelte:head>
	<title>E-ink Business Card</title>
	<meta
		name="description"
		content="Create and send a business card to your Xteink X3, X4, X4 Pro or X4 Classic e-reader."
	/>
</svelte:head>

<div class="app">
	<header class="header">
		<div class="brand">
			<h1>E-ink Card</h1>
			<DeviceSelector bind:device={card.device} />
		</div>
		<DeviceStatus state={connection} device={detectedDevice} />
	</header>

	<main class="layout">
		<section class="preview-col" aria-label="Preview">
			<div class="orientation">
				<OrientationSelector bind:orientation={card.orientation} />
			</div>
			<CardPreview {card} image={mode === 'image' ? image : null} {fit} />
		</section>

		<section class="editor-col" aria-label="Editor">
			<div class="panel">
				<div class="tabs" role="tablist" aria-label="Content">
					{#each TABS as t (t.value)}
						<button
							type="button"
							role="tab"
							id="tab-{t.value}"
							class="tab"
							class:active={mode === t.value}
							aria-selected={mode === t.value}
							aria-controls="tabpanel"
							tabindex={mode === t.value ? 0 : -1}
							onclick={() => (mode = t.value)}
							onkeydown={tabKey}
						>
							{t.label}
						</button>
					{/each}
				</div>
				<div id="tabpanel" role="tabpanel" aria-labelledby="tab-{mode}">
					{#if mode === 'card'}
						<CardForm bind:card />
					{:else}
						<ImagePicker bind:image bind:fit />
					{/if}
				</div>
			</div>

			<div class="panel settings">
				<button
					type="button"
					class="panel-toggle"
					aria-expanded={showSettings}
					onclick={() => (showSettings = !showSettings)}
				>
					Device settings {showSettings ? '▴' : '▾'}
				</button>
				{#if showSettings}
					<div class="field">
						<label for="device-url">Device address</label>
						<input id="device-url" type="url" bind:value={deviceConfig.baseUrl} />
					</div>
					<div class="field cover-toggle">
						<input
							id="set-sleep-screen"
							type="checkbox"
							bind:checked={deviceConfig.setAsSleepScreen}
						/>
						<label for="set-sleep-screen">Set as sleep screen (cover) after upload</label>
					</div>
					{#if deviceConfig.setAsSleepScreen}
						<div class="field cover-toggle">
							<input
								id="only-latest-sleep"
								type="checkbox"
								bind:checked={deviceConfig.onlyLatestSleepImage}
							/>
							<label for="only-latest-sleep">Show only this upload (don't rotate other sleep images)</label>
						</div>
					{/if}
					<p class="hint-small">
						With several images in the sleep folder, the device picks one at random each time. “Show
						only this upload” saves the card as /sleep.bmp instead, which the device always shows first.
						Otherwise it uploads the card into /.sleep (or /sleep if that folder doesn't exist yet) and switches
						the device sleep screen mode to “Custom”, so the card shows whenever the device sleeps.
					</p>
					<button type="button" class="btn" onclick={checkDevice}>Check again</button>
					{#if deviceConfig.baseUrl.startsWith('http://') && !/crosspoint\.local|192\.168\.|10\.|172\./.test(deviceConfig.baseUrl)}
						<p class="warning">Warning: this does not look like a local network address.</p>
					{/if}
				{/if}
			</div>

			<button type="button" class="reset" onclick={reset}>Reset card</button>
		</section>
	</main>

	<div class="actions">
		<SendButton
			state={sendState}
			disabled={!canGenerate || connection !== 'connected'}
			onsend={send}
		/>
		<button type="button" class="btn" disabled={!canGenerate} onclick={download}>
			Download BMP
		</button>
		{#if sendMessage}
			<p class="message" role="status" aria-live="polite">{sendMessage}</p>
		{/if}
		{#if mode === 'image' && !image}
			<p class="hint">Choose an image to enable generation.</p>
		{:else if !canGenerate && card.name === ''}
			<p class="hint">Enter your name to enable generation.</p>
		{/if}
	</div>
</div>

<style>
	.app {
		max-width: 1100px;
		margin: 0 auto;
		padding: 0 16px 140px;
	}

	.header {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		align-items: center;
		justify-content: space-between;
		padding: 16px 0;
		border-bottom: 2px solid var(--ink);
		margin-bottom: 20px;
	}

	.header h1 {
		font-size: 18px;
		margin: 0;
	}

	.brand {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 14px;
	}

	.layout {
		display: grid;
		grid-template-columns: 1fr;
		gap: 24px;
	}

	@media (min-width: 900px) {
		.layout {
			grid-template-columns: 1fr 1fr;
			align-items: start;
		}

		.preview-col {
			position: sticky;
			top: 16px;
		}
	}

	.orientation {
		margin-bottom: 16px;
	}

	.editor-col {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}

	.panel-toggle {
		width: 100%;
		min-height: 44px;
		background: none;
		border: none;
		font-family: var(--font);
		font-size: 12px;
		font-weight: 700;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: var(--dark-gray);
		cursor: pointer;
		text-align: left;
		padding: 0;
	}

	.tabs {
		display: grid;
		grid-template-columns: 1fr 1fr;
		border-bottom: 1px solid var(--light-gray);
		margin: -4px 0 16px;
	}

	.tab {
		min-height: 44px;
		background: none;
		border: none;
		border-bottom: 3px solid transparent;
		margin-bottom: -1px;
		font-family: var(--font);
		font-size: 12px;
		font-weight: 700;
		letter-spacing: 0.15em;
		text-transform: uppercase;
		color: var(--mid-gray);
		cursor: pointer;
	}

	.tab.active {
		color: var(--ink);
		border-bottom-color: var(--ink);
	}

	.tab:focus-visible {
		outline: 2px solid var(--ink);
		outline-offset: -2px;
	}

	.settings .field {
		margin: 12px 0;
	}

	.cover-toggle {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 44px;
	}

	.cover-toggle label {
		margin: 0;
	}

	.cover-toggle input[type='checkbox'] {
		width: 22px;
		height: 22px;
		accent-color: var(--ink);
	}

	.hint-small {
		font-size: 12px;
		color: var(--mid-gray);
		margin: 4px 0 12px;
	}

	.warning {
		font-size: 13px;
		color: var(--dark-gray);
		border-left: 3px solid var(--ink);
		padding-left: 8px;
	}

	.reset {
		background: none;
		border: none;
		min-height: 44px;
		font-family: var(--font);
		font-size: 12px;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--mid-gray);
		text-decoration: underline;
		cursor: pointer;
	}

	.actions {
		position: fixed;
		bottom: 0;
		left: 0;
		right: 0;
		background: var(--paper);
		border-top: 2px solid var(--ink);
		padding: 12px 16px calc(12px + env(safe-area-inset-bottom));
		display: grid;
		gap: 10px;
		max-width: 1100px;
		margin: 0 auto;
	}

	.message,
	.hint {
		margin: 0;
		font-size: 13px;
		color: var(--dark-gray);
		text-align: center;
	}
</style>

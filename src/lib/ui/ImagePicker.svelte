<script lang="ts">
	import { IMAGE_ACCEPT, loadImage, type ImageFit, type LoadedImage } from '#lib/card/image.ts';

	let { image = $bindable(), fit = $bindable() }: { image: LoadedImage | null; fit: ImageFit } =
		$props();

	let error = $state('');
	let name = $state('');
	let input: HTMLInputElement | undefined = $state();

	const FITS: { value: ImageFit; label: string }[] = [
		{ value: 'stretch', label: 'Stretch' },
		{ value: 'cover', label: 'Cover' },
		{ value: 'zoom', label: 'Zoom' },
		{ value: 'original', label: 'Original' },
		{ value: 'scaledown', label: 'Scale down' }
	];

	async function onchange(e: Event) {
		const file = (e.currentTarget as HTMLInputElement).files?.[0];
		if (!file) return;
		error = '';
		try {
			image = await loadImage(file);
			name = file.name;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not read the image.';
		}
	}

	function clear() {
		image = null;
		error = '';
		if (input) input.value = '';
	}
</script>

<div class="picker">
	<div class="field">
		<span class="field-label">Image</span>
		<div class="actions" class:loaded={image}>
			<!-- Native file input is hidden: its button can't be styled to match. -->
			<label class="btn upload">
				<input bind:this={input} type="file" accept={IMAGE_ACCEPT} {onchange} />
				{image ? 'Change image' : 'Choose image'}
			</label>
			{#if image}
				<button type="button" class="btn" onclick={clear}>Remove</button>
			{/if}
		</div>
		<p class="hint">
			{#if image}
				{name} · {Math.round(image.width)}×{Math.round(image.height)}{image.vector
					? ' · vector'
					: ''}
			{:else}
				Use a picture instead of the card. JPEG, PNG, WebP, TIFF, SVG…
			{/if}
		</p>
	</div>

	{#if image}
		<div class="field">
			<span class="field-label" id="fit-label">Fit</span>
			<div class="selector" role="radiogroup" aria-labelledby="fit-label">
				{#each FITS as f (f.value)}
					<button
						type="button"
						class="btn"
						class:active={fit === f.value}
						role="radio"
						aria-checked={fit === f.value}
						onclick={() => (fit = f.value)}
					>
						{f.label}
					</button>
				{/each}
			</div>
		</div>
	{/if}

	{#if error}
		<p class="error" role="alert">{error}</p>
	{/if}
</div>

<style>
	.field {
		margin-bottom: 14px;
	}

	.field:last-child {
		margin-bottom: 0;
	}

	/* Same look as the global label, for headings that aren't tied to one input. */
	.field-label {
		display: block;
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: var(--dark-gray);
		margin-bottom: 6px;
	}

	.actions,
	.selector {
		display: grid;
		gap: 12px;
	}

	.actions.loaded {
		grid-template-columns: 2fr 1fr;
	}

	/* Flex, not grid, so a short last row (5 fits in 3 columns) stays centred. */
	.selector {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
	}

	.selector .btn {
		flex: 0 1 calc((100% - 24px) / 3);
		padding: 0 8px;
	}

	.upload {
		position: relative;
		margin: 0;
		font-size: 14px;
		color: var(--ink);
	}

	.upload input {
		position: absolute;
		width: 1px;
		height: 1px;
		opacity: 0;
		pointer-events: none;
	}

	.upload:focus-within {
		outline: 2px solid var(--ink);
		outline-offset: 2px;
	}

	.btn.active {
		background: var(--ink);
		color: var(--paper);
	}

	.hint,
	.error {
		font-size: 12px;
		color: var(--mid-gray);
		margin: 8px 0 0;
		overflow-wrap: anywhere;
	}

	.error {
		color: var(--dark-gray);
		border-left: 3px solid var(--ink);
		padding-left: 8px;
	}
</style>

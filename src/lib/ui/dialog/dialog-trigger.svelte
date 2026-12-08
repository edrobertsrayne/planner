<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLButtonAttributes } from 'svelte/elements';
	import { getDialogContext } from './context';

	let {
		child,
		children,
		...rest
	}: HTMLButtonAttributes & {
		child?: Snippet<[{ props: Record<string, unknown> }]>;
	} = $props();

	const ctx = getDialogContext();
	const triggerProps = $derived({
		type: 'button' as const,
		'aria-haspopup': 'dialog' as const,
		'aria-expanded': ctx.open,
		onclick: () => {
			ctx.setOpen(true);
		},
		...rest
	});
</script>

{#if child}
	{@render child({ props: triggerProps })}
{:else}
	<button {...triggerProps}>{@render children?.()}</button>
{/if}

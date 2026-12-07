<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from '$lib/utils';

	let {
		variant = 'line',
		class: className,
		children
	}: { variant?: 'line' | 'segmented'; class?: string; children?: Snippet } = $props();

	// Arrow keys move between tabs and select as they go, the pattern for tabs that swap a view
	// at once: roving tabindex keeps one tab in the Tab order.
	function onkeydown(e: KeyboardEvent & { currentTarget: HTMLElement }) {
		const tabs = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')];
		const focused = document.activeElement;
		const at = focused instanceof HTMLElement ? tabs.indexOf(focused) : -1;
		const next =
			e.key === 'ArrowRight'
				? tabs[(at + 1) % tabs.length]
				: e.key === 'ArrowLeft'
					? tabs[(at - 1 + tabs.length) % tabs.length]
					: e.key === 'Home'
						? tabs[0]
						: e.key === 'End'
							? tabs[tabs.length - 1]
							: null;
		if (!next) return;
		e.preventDefault();
		next.focus();
		next.click();
	}
</script>

<div
	role="tablist"
	tabindex="-1"
	{onkeydown}
	class={cn('ui-tabs', variant === 'segmented' && 'ui-tabs-segmented', className)}
>
	{@render children?.()}
</div>

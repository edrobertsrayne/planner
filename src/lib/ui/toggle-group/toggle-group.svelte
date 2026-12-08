<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from '$lib/utils';
	import { setToggleGroupContext } from './context';

	let {
		value = $bindable(''),
		onValueChange,
		class: className,
		'aria-labelledby': labelledBy,
		children
	}: {
		value?: string;
		onValueChange?: (value: string) => void;
		class?: string;
		'aria-labelledby'?: string;
		children?: Snippet;
	} = $props();

	setToggleGroupContext({
		get value() {
			return value;
		},
		select(next) {
			if (next === value) return;
			value = next;
			onValueChange?.(next);
		}
	});

	// The direction each arrow key steps, in the row or the column a radio group reads.
	const STEP: Partial<Record<string, 1 | -1>> = {
		ArrowRight: 1,
		ArrowDown: 1,
		ArrowLeft: -1,
		ArrowUp: -1
	};

	// One Tab stop (the checked radio, by the item's roving tabindex); arrow keys move the choice
	// and select as they go, as a native radio group does.
	function onkeydown(e: KeyboardEvent & { currentTarget: HTMLElement }) {
		const radios = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')];
		const focused = document.activeElement;
		const at = focused instanceof HTMLElement ? radios.indexOf(focused) : -1;
		const step = STEP[e.key];
		if (!step || at < 0) return;
		e.preventDefault();
		const next = radios[(at + step + radios.length) % radios.length];
		next.focus();
		next.click();
	}
</script>

<!-- svelte-ignore a11y_interactive_supports_focus -->
<div
	role="radiogroup"
	aria-labelledby={labelledBy}
	{onkeydown}
	class={cn('ui-segmented', className)}
>
	{@render children?.()}
</div>

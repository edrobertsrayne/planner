<script lang="ts">
	import { enhance } from '$app/forms';
	import LinkIcon from '@lucide/svelte/icons/link';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import XIcon from '@lucide/svelte/icons/x';
	import ReorderButtons from '$lib/components/reorder-buttons.svelte';
	import { Button, Input } from '$lib/ui';

	let {
		link,
		owner,
		first,
		last
	}: {
		link: { id: string; label: string; url: string };
		// The Lesson or Class the Link belongs to, as the form field that names it (ADR-0032).
		owner: { lessonId: string } | { classId: string };
		first: boolean;
		last: boolean;
	} = $props();

	let editing = $state(false);
</script>

{#if editing}
	<form
		method="POST"
		action="?/updateLink"
		use:enhance={() => {
			return async ({ result, update }) => {
				await update({ reset: false });
				if (result.type === 'success') editing = false;
			};
		}}
		class="space-y-1"
	>
		<input type="hidden" name="id" value={link.id} />
		<Input
			autofocus
			name="label"
			value={link.label}
			required
			autocomplete="off"
			class="h-7 text-xs md:text-xs"
			placeholder="Label"
			onkeydown={(e: KeyboardEvent) => {
				if (e.key === 'Escape') {
					e.preventDefault();
					editing = false;
				}
			}}
		/>
		<div class="flex gap-1">
			<Input
				name="url"
				type="url"
				value={link.url}
				required
				autocomplete="off"
				class="h-7 min-w-0 flex-1 text-xs md:text-xs"
				placeholder="https://…"
			/>
			<Button type="submit" size="sm" class="shrink-0">Save</Button>
			<Button
				type="button"
				variant="ghost"
				size="sm"
				class="shrink-0"
				onclick={() => (editing = false)}
			>
				Cancel
			</Button>
		</div>
	</form>
{:else}
	<!-- As tall as the controls, so showing them on hover moves nothing. -->
	<div class="group flex min-h-8 items-center gap-2">
		<LinkIcon class="size-3.5 shrink-0 text-muted-foreground" />
		<a
			href={link.url}
			target="_blank"
			rel="noopener noreferrer"
			class="min-w-0 flex-1 truncate hover:underline"
		>
			{link.label}
		</a>
		<span class="row-control-collapsed shrink-0 items-center gap-0.5">
			<Button
				variant="ghost"
				size="icon-sm"
				onclick={() => (editing = true)}
				aria-label="Edit {link.label}"
			>
				<PencilIcon class="size-3.5" />
			</Button>
			<ReorderButtons
				action="?/moveLink"
				fields={{ ...owner, id: link.id }}
				label={link.label}
				{first}
				{last}
			/>
			<form method="POST" action="?/deleteLink" use:enhance>
				<input type="hidden" name="id" value={link.id} />
				<Button
					type="submit"
					variant="ghost"
					size="icon-sm"
					class="hover:text-destructive"
					aria-label="Remove {link.label}"
				>
					<XIcon class="size-3.5" />
				</Button>
			</form>
		</span>
	</div>
{/if}

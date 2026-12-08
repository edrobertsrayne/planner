<script lang="ts">
	import type { Pick } from './dialog-picks';
	import { enhance } from '$app/forms';
	import { failureReason } from '$lib/client/enhance';
	import * as Dialog from '$lib/ui/dialog';
	import { Button, Input } from '$lib/ui';
	import AbsentField from '$lib/components/absent-field.svelte';

	// The note form for blocking one Slot, opened from the Calendar's day menu or from an Agenda row. A dialog, not a popover
	// over the tile, so it works by touch as by mouse (issue #345) and cannot be clipped by the
	// grid's edges. Its only caller is the block-Slot case, so the case is what it takes — the
	// picked Slot — and the action, the fields and the wording are the component's own. The
	// note is the whole point of a Blocked Slot — a hole in the week is otherwise unexplainable
	// months later — so it is required.
	//
	// Mounted once, closed and opened through the bound pick, the way ConfirmDeleteDialog is:
	// `pick` null is closed, a picked Slot is open. The page owns the pick; writing it null
	// here closes the dialog through its binding, and the dialog hands focus back to where the
	// dialog found it — the day's menu trigger.
	let { pick = $bindable(null) }: { pick?: Pick | null } = $props();

	// P4, or P5–P6 for a double.
	function periods(pick: Pick): string {
		if (!pick.periodTo || pick.periodTo === pick.period) return `P${pick.period}`;
		return `P${pick.period}–P${pick.periodTo}`;
	}

	const label = $derived(pick ? `Block ${pick.classLabel}, ${periods(pick)}` : '');

	// The server's refusal — a note of spaces only passes the browser's required check but not
	// the seam's — is named under the field, kept with the pick it answers: a new pick is a new
	// object, so a refusal never outlives its form.
	let refusal = $state<{ pick: Pick; message: string } | null>(null);
	const error = $derived(refusal?.pick === pick ? refusal.message : null);
</script>

<Dialog.Root
	open={pick !== null}
	onOpenChange={(open) => {
		if (!open) pick = null;
	}}
>
	<Dialog.Content class="sm:max-w-sm">
		<Dialog.Header>
			<Dialog.Title>{label}</Dialog.Title>
			<Dialog.Description
				>The Class is not taught this Period; the school is open.</Dialog.Description
			>
		</Dialog.Header>
		<form
			method="POST"
			action="?/blockSlot"
			use:enhance={() =>
				async ({ result, update }) => {
					// reset stays manual: a failed action (the server rejects the note) must leave the
					// dialog open with what was typed still in it, not silently discarded.
					await update({ invalidateAll: true, reset: false });
					if (result.type === 'success') pick = null;
					else if (result.type === 'failure' && pick)
						refusal = { pick, message: failureReason(result, 'The block was refused.') };
				}}
		>
			{#if pick}
				<input type="hidden" name="classId" value={pick.classId} />
				<input type="hidden" name="date" value={pick.date} />
				{#each pick.slotIds as slotId (slotId)}
					<input type="hidden" name="slotId" value={slotId} />
				{/each}
			{/if}
			<Input name="note" aria-label={label} required placeholder="Why (required)" />
			<AbsentField hint="Leave it off for a trip, a fire drill or an assembly." />
			{#if pick?.lessonTitle !== undefined}
				<p class="mt-2 text-xs text-muted-foreground">
					{#if pick.lessonTitle}
						“{pick.lessonTitle}” moves to this Class's next Available Slot, and every Lesson after
						it moves along.
					{:else}
						This Period has no Lesson, so nothing moves.
					{/if}
				</p>
			{/if}
			{#if error}
				<p role="alert" class="mt-1.5 text-xs text-destructive">{error}</p>
			{/if}
			<Dialog.Footer>
				<Button type="submit">Block</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

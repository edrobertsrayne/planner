<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import ChevronLeftIcon from '@lucide/svelte/icons/chevron-left';
	import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
	import EllipsisIcon from '@lucide/svelte/icons/ellipsis';
	import { classTone } from '$lib/class-tone';
	import { courseHref } from '$lib/client/back.svelte';
	import { text } from '$lib/form';
	import { STATUS_LABEL } from '$lib/lesson-status';
	import { createDeleteAsk } from '$lib/client/confirm-delete.svelte';
	import { createInPlace, createThenSelect, onFail, submitForm } from '$lib/client/enhance';
	import { createListDrag } from '$lib/client/list-drag.svelte';
	import { plural } from '$lib/plural';
	import RenameableRow from '$lib/components/renameable-row.svelte';
	import DragGrip from '$lib/components/drag-grip.svelte';
	import TagChips from '$lib/components/tag-chips.svelte';
	import { Badge, Input, touchTarget } from '$lib/ui';
	import { topicColour } from '$lib/topic-colour';
	import * as DropdownMenu from '$lib/ui/menu';
	import { MediaQuery } from 'svelte/reactivity';
	import ConfirmDeleteDialog from '$lib/components/confirm-delete-dialog.svelte';
	import type { SubmitFunction } from '@sveltejs/kit';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const tone = $derived(classTone(data.course.tone));

	// The chosen Topic is marked in the Course's Tone; with none chosen the first is marked, from
	// `xl` only, because only there is it the one shown.
	function topicRowClass(marked: boolean): string {
		if (!marked) return '';
		if (!data.topic) return 'xl:border-(--tone) xl:bg-muted';
		return 'border-(--tone) bg-muted';
	}

	// Each create box clears itself once the write lands, so the next name can be typed straight in.
	let newTopicName = $state('');
	let newLessonTitle = $state('');

	// From `md` up the plan is written; below it, it is read: no rename, menu, reorder or create box.
	const wide = new MediaQuery('min-width: 768px', true);

	// A delete is asked unconfirmed first. The action answers `needsConfirm` with the reason when
	// Lessons would be detached, and the dialog then posts the delete with `confirmed`. An empty
	// Topic or Course goes at once. The row's name travels in the hidden form so the dialog can
	// say which one it is asking about.
	let deleteForm = $state<HTMLFormElement>();
	const deleter = createDeleteAsk((data) => ({
		id: text(data, 'id'),
		name: text(data, 'name')
	}));

	// Move to… files the shown Topic in another Course. One hidden form carries the chosen Course.
	let moveForm = $state<HTMLFormElement>();

	// A drag from a Lesson's grip onto another Lesson of the Topic gives it that Lesson's place, as
	// in the Sequence tab's List; the arrow keys on a focused grip give it its neighbour's place.
	// One hidden form carries the move. While a move is being written, another drop or press is
	// ignored: it reads its target from the order before that move, so it would send the same move
	// again and undo it.
	let lessonMoveForm = $state<HTMLFormElement>();
	let moving = false;
	// The Lesson whose grip a keyboard move came from, so its grip keeps the focus for the next
	// press.
	let refocus: string | null = null;
	function moveLesson(id: string, targetId: string, from: 'pointer' | 'keyboard') {
		if (moving) return;
		moving = true;
		refocus = from === 'keyboard' ? id : null;
		submitForm(lessonMoveForm, { fields: { id, targetId } });
	}
	const lessonDrag = createListDrag({
		order: () => data.lessons.map((lesson) => lesson.id),
		onDrop: (id, targetId) => {
			moveLesson(id, targetId, 'pointer');
		}
	});
	const draggedLesson = $derived(data.lessons.find((l) => l.id === lessonDrag.draggedId));

	// Off either end does nothing.
	function stepLesson(index: number, direction: 'up' | 'down') {
		const to = direction === 'up' ? index - 1 : index + 1;
		// Off either end does nothing: `.at(-1)` would wrap the first Lesson round to the last.
		if (to < 0 || to >= data.lessons.length) return;
		moveLesson(data.lessons[index].id, data.lessons[to].id, 'keyboard');
	}
	// SvelteKit resets the focus after a successful action, so the focus goes back where it was
	// when the answer came: on another control Ed moved to, or on the moved Lesson's grip when it
	// was there or had already been lost.
	const afterMove: SubmitFunction = async (input) => {
		const after = await onFail('Could not move the Lesson.')(input);
		return async (opts) => {
			const held = document.activeElement;
			await after?.(opts);
			moving = false;
			const id = refocus;
			refocus = null;
			const lost = !held || held === document.body || !held.isConnected;
			const focus = lost && id ? document.querySelector(`[data-drop="${id}"] button`) : held;
			if (focus instanceof HTMLElement && focus !== document.activeElement) focus.focus();
		};
	};

	function submitDelete(kind: 'course' | 'topic', id: string, name: string): void {
		submitForm(deleteForm, {
			action: kind === 'topic' ? '?/deleteTopic' : '?/deleteCourse',
			fields: { id, name }
		});
	}
</script>

<svelte:head><title>{data.course.name}</title></svelte:head>

<svelte:window
	onpointermove={lessonDrag.move}
	onpointerup={() => {
		lessonDrag.end(true);
	}}
	onpointercancel={() => {
		lessonDrag.end(false);
	}}
	onkeydown={(event: KeyboardEvent) => {
		if (event.key === 'Escape') lessonDrag.end(false);
	}}
/>

{#snippet menu(label: string, onDelete: () => void, itemLabel: string)}
	<DropdownMenu.Root>
		<DropdownMenu.Trigger
			class="{touchTarget} rounded px-1 text-muted-foreground hover:text-foreground [&_svg]:size-4"
			aria-label={label}
		>
			<EllipsisIcon />
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="end">
			<DropdownMenu.Item variant="destructive" onSelect={onDelete}>{itemLabel}</DropdownMenu.Item>
		</DropdownMenu.Content>
	</DropdownMenu.Root>
{/snippet}

<div class="mx-auto w-full max-w-6xl px-6 py-6">
	<a
		href={resolve('/courses')}
		class="mb-2 -ml-2 inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-muted-foreground hover:text-foreground pointer-coarse:min-h-11"
	>
		<ChevronLeftIcon class="size-4" />
		Back to Courses
	</a>

	<header class="flex items-start gap-2 pb-4">
		<span
			class="mt-3.5 size-3 shrink-0 rounded-full"
			style:background-color={tone.dot}
			aria-hidden="true"
		></span>
		<div class="min-w-0 flex-1">
			<RenameableRow
				name={data.course.name}
				action="?/renameCourse"
				hidden={{ id: data.course.id }}
				editable={wide.current}
			/>
			<p class="mt-1 text-sm text-muted-foreground">
				{plural(data.topics.length, 'Topic')} · {plural(data.lessonTotal, 'Lesson')}
			</p>
			<p class="mt-1 text-sm text-muted-foreground">
				{#if data.classes.length}
					Taught to
					{#each data.classes as c, i (c.id)}
						{i ? ', ' : ''}<a
							href={resolve(`/classes/${c.id}`)}
							class="underline underline-offset-2 hover:text-foreground">{c.label}</a
						>
					{/each}
				{:else}
					No Class follows this Course.
				{/if}
			</p>
		</div>
		{#if wide.current}
			{@render menu(
				'Course actions',
				() => {
					submitDelete('course', data.course.id, data.course.name);
				},
				'Delete Course'
			)}
		{/if}
	</header>

	{#if form?.error}
		<p role="alert" class="mb-3 text-sm text-destructive">{form.error}</p>
	{/if}

	<!-- From `xl` the Topics and the chosen Topic's Lessons sit side by side. Below it one column
	     shows at a time: the Topic list until the address names a Topic, then its Lessons. -->
	<div class="xl:grid xl:grid-cols-[20rem_minmax(0,1fr)] xl:items-start xl:gap-6">
		<section class="{data.topic ? 'hidden xl:block' : ''} rounded-lg border" aria-label="Topics">
			<ul class="divide-y">
				{#each data.topics as topic, i (topic.id)}
					{@const marked = data.topic ? topic.id === data.topic.id : i === 0}
					<li>
						<a
							href={courseHref(data.course.id, topic.id)}
							style:--tone={tone.dot}
							class="flex min-h-12 items-center gap-3 border-l-[3px] border-transparent px-4 text-[15px] hover:bg-muted pointer-coarse:min-h-11 {topicRowClass(
								marked
							)}"
						>
							<span
								class="size-[9px] shrink-0 rounded-full"
								style:background-color={topicColour(topic.id, 1)}
								aria-hidden="true"
							></span>
							<span class="min-w-0 flex-1 break-words {marked ? 'font-semibold' : 'font-medium'}"
								>{topic.name}</span
							>
							<span class="shrink-0 text-[13px] text-muted-foreground tabular-nums">
								{topic.lessonCount}<span class="xl:hidden"
									>&nbsp;{topic.lessonCount === 1 ? 'Lesson' : 'Lessons'}</span
								>
							</span>
							<ChevronRightIcon class="mt-0.5 size-4 shrink-0 text-muted-foreground xl:hidden" />
						</a>
					</li>
				{/each}
				{#if !data.topics.length}
					<li class="px-4 py-3 text-sm text-muted-foreground">No Topics yet.</li>
				{/if}
			</ul>
			{#if wide.current}
				<form
					method="POST"
					action="?/createTopic"
					class="border-t p-3"
					use:enhance={createThenSelect(
						'topic',
						(id) => `?topic=${id}`,
						() => (newTopicName = '')
					)}
				>
					<input type="hidden" name="courseId" value={data.course.id} />
					<Input
						bind:value={newTopicName}
						name="name"
						required
						autocomplete="off"
						class="h-8 w-full"
						placeholder="New Topic name — press Enter"
					/>
				</form>
			{/if}
		</section>

		<section
			class="{data.topic ? '' : 'hidden xl:block'} min-w-0 rounded-lg border"
			aria-label="Lessons"
		>
			{#if !data.shown}
				<p class="p-6 text-sm text-muted-foreground">Create a Topic to add Lessons.</p>
			{:else}
				{@const shown = data.shown}
				<div class="border-b px-4 py-3">
					<a
						href={resolve(`/courses/${data.course.id}`)}
						class="mb-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground xl:hidden pointer-coarse:min-h-11"
					>
						<ChevronLeftIcon class="size-3" />
						Topics
					</a>
					<div class="flex items-start gap-2">
						<div class="min-w-0 flex-1">
							<RenameableRow
								name={data.shown.name}
								action="?/renameTopic"
								hidden={{ id: data.shown.id }}
								level={2}
								editable={wide.current}
							/>
							<p class="mt-0.5 text-[13px] text-muted-foreground">
								{plural(data.lessons.length, 'Lesson')} · Assign Topic adds these Lessons to a Class in
								this order
							</p>
						</div>
						{#if wide.current && data.otherCourses.length}
							<form
								bind:this={moveForm}
								method="POST"
								action="?/moveTopic"
								use:enhance
								class="hidden"
							>
								<input type="hidden" name="id" value={shown.id} />
								<input type="hidden" name="courseId" />
							</form>
							<DropdownMenu.Root>
								<DropdownMenu.Trigger
									class="{touchTarget} shrink-0 rounded px-1 text-xs text-muted-foreground hover:text-foreground"
								>
									Move to…
								</DropdownMenu.Trigger>
								<DropdownMenu.Content align="end">
									{#each data.otherCourses as c (c.id)}
										<DropdownMenu.Item
											onSelect={() => {
												submitForm(moveForm, { fields: { courseId: c.id } });
											}}>{c.name}</DropdownMenu.Item
										>
									{/each}
								</DropdownMenu.Content>
							</DropdownMenu.Root>
						{/if}
						{#if wide.current}
							{@render menu(
								'Topic actions',
								() => {
									submitDelete('topic', shown.id, shown.name);
								},
								'Delete Topic'
							)}
						{/if}
					</div>
				</div>

				<ol class="divide-y">
					{#each data.lessons as lesson, i (lesson.id)}
						{@const tags = data.tagsByLesson.get(lesson.id) ?? []}
						{@const dropLine = lessonDrag.dropLine(lesson.id)}
						<li
							class="relative flex min-h-14 items-center gap-3 py-1.5 {wide.current
								? 'pl-0'
								: 'pl-4'} {lessonDrag.draggedId === lesson.id ? 'opacity-40' : ''}"
							data-drop={lesson.id}
						>
							{#if dropLine}
								<span
									class="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-primary {dropLine ===
									'above'
										? '-top-px'
										: '-bottom-px'}"
									data-drop-line
								></span>
							{/if}
							{#if wide.current}
								<DragGrip
									label={lesson.title}
									class="w-7 self-stretch"
									onstart={(event: PointerEvent) => {
										lessonDrag.start(event, lesson.id);
									}}
									onmove={(direction: 'up' | 'down') => {
										stepLesson(i, direction);
									}}
								/>
							{/if}
							<span class="w-5 shrink-0 text-[13px] text-muted-foreground tabular-nums">
								{i + 1}
							</span>
							<div class="min-w-0 flex-1 py-1 text-[15px] font-medium">
								<a
									href={resolve(`/lessons/${lesson.id}`)}
									class="inline-block break-words hover:underline pointer-coarse:min-h-11 pointer-coarse:py-2"
									>{lesson.title}</a
								>
								<TagChips {tags} class="mt-1" />
							</div>
							<Badge
								variant="outline"
								class="mr-4 h-6 {lesson.status === 'planned'
									? 'border-transparent bg-ready text-ready-foreground'
									: 'border-outline text-muted-foreground'}"
							>
								{STATUS_LABEL[lesson.status]}
							</Badge>
						</li>
					{/each}
					{#if !data.lessons.length}
						<li class="px-4 py-4 text-sm text-muted-foreground">No Lessons yet.</li>
					{/if}
				</ol>

				{#if wide.current}
					<form
						method="POST"
						action="?/moveLesson"
						bind:this={lessonMoveForm}
						use:enhance={afterMove}
						hidden
					>
						<input type="hidden" name="topicId" value={shown.id} />
						<input type="hidden" name="id" />
						<input type="hidden" name="targetId" />
					</form>
					<form
						method="POST"
						action="?/createLesson"
						class="border-t px-4 py-3"
						use:enhance={createInPlace(() => (newLessonTitle = ''))}
					>
						<input type="hidden" name="topicId" value={data.shown.id} />
						<Input
							bind:value={newLessonTitle}
							name="title"
							required
							autocomplete="off"
							class="h-8 w-full"
							placeholder="New Lesson title — press Enter"
						/>
						<p class="mt-1.5 text-[11px] text-muted-foreground">
							Title alone is a complete Lesson. Add notes and links whenever.
						</p>
					</form>
				{/if}
			{/if}
		</section>
	</div>
</div>

{#if draggedLesson}
	<div
		class="pointer-events-none fixed z-50 rounded-lg border bg-background px-2 py-1 text-xs font-medium shadow-lg"
		style:left="{lessonDrag.ghost.x + 12}px"
		style:top="{lessonDrag.ghost.y + 12}px"
	>
		{draggedLesson.title}
	</div>
{/if}

<ConfirmDeleteDialog bind:target={deleter.pending} />

<form method="POST" use:enhance={deleter.ask} bind:this={deleteForm} hidden>
	<input type="hidden" name="id" />
</form>

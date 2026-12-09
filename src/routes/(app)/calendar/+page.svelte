<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto, afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import ChevronLeftIcon from '@lucide/svelte/icons/chevron-left';
	import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
	import EllipsisIcon from '@lucide/svelte/icons/ellipsis';
	import { dayRows, type DayRow } from '$lib/bell';
	import { classTone } from '$lib/class-tone';
	import { formatDayMonth } from '$lib/date';
	import { positionLabel } from '$lib/events';
	import { onFail, submitForm } from '$lib/client/enhance';
	import { sessionHref } from '$lib/client/session-href';
	import AbsentMarker from '$lib/components/absent-marker.svelte';
	import RewindReport from '$lib/components/rewind-report.svelte';
	import SetCoverDialog from '$lib/components/set-cover-dialog.svelte';
	import type { CoverPick } from '$lib/components/dialog-picks';
	import { Button, touchTarget } from '$lib/ui';
	import { cn } from '$lib/utils.js';
	import * as DropdownMenu from '$lib/ui/menu';
	import PageHeader from '$lib/components/page-header.svelte';
	import BlockSlotDialog from '$lib/components/block-slot-dialog.svelte';
	import type { Pick } from '$lib/components/dialog-picks';
	import CalendarSetup from './CalendarSetup.svelte';
	import {
		absentSlotLines,
		availableSlotLines,
		blockedSlotLines,
		eventSpans,
		toEventGrid,
		toGrid
	} from './calendar-grid';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	// Setup mode replaces the week grid in place, on the same route. It opens by itself when no
	// Term is set — the first-run empty state of the year — and closing lands on the week the
	// teacher was on, because opening it never navigated away. Opening by itself is a
	// first-render fact, not a live one: a later load must not force the mode open or shut.
	// svelte-ignore state_referenced_locally
	let setup = $state(data.terms.length === 0);

	// A saved year says so even when it moved no Placement — silence would read as unsaved.
	const savedYearNone = 'The year is saved.';

	const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
	const DAY_LONG: Record<string, string> = {
		Mon: 'Monday',
		Tue: 'Tuesday',
		Wed: 'Wednesday',
		Thu: 'Thursday',
		Fri: 'Friday'
	};

	// The ribbon, the two arrows and Today all navigate by query string. Each carries a week
	// commencing date, not a URL, so the link is built here.
	const weekHref = (weekCommencing: string) => resolve(`/calendar?week=${weekCommencing}`);

	function openToPlace(classId: string, date: string, period: number) {
		return goto(sessionHref({ classId, date, period }));
	}

	// The day as the Bell Schedules draw it (ADR-0033): Before school, the timed rows by start time,
	// After school. With no Bell Schedule that is the six Periods between the untimed bands, the day
	// the Calendar drew before one was set up.
	const rows = $derived(dayRows(data.bell.schedules));
	// One entry per (day, row); see calendar-grid.ts. The explicit `h-16` on a start cell's <td> is
	// what lets the tile's `h-full` resolve, so a multi-Period Lesson renders as one tall tile
	// rather than silently collapsing to one Period.
	const grid = $derived(toGrid(data.week?.days ?? [], data.week?.cells ?? [], rows));
	// The Events of the week by day and row, so a Duty at Break or Lunch sits in its own band.
	const eventGrid = $derived(toEventGrid(data.week?.days ?? [], data.week?.events ?? [], rows));
	const eventSpanGrid = $derived(eventGrid.map((column) => eventSpans(column)));
	const blockedByDate = $derived(new Map((data.week?.blockedDays ?? []).map((b) => [b.date, b])));
	// A day with no teaching draws one panel over every row between the untimed bands: the six
	// Periods, and the Break and Lunch rows a Bell Schedule puts between them.
	const dayPanelAt = $derived(rows.findIndex((r) => r.position !== 0 && r.position !== 7));
	const dayPanelSpan = $derived(rows.filter((r) => r.position !== 0 && r.position !== 7).length);

	// The Slot the day menu picked to block, whose note is asked for in a dialog. The dialog
	// is mounted once and opens through the bound pick, the way ConfirmDeleteDialog is.
	let slotNote = $state<Pick | null>(null);

	// A pick names a Slot in the week's data, so it dies when the week it names is no longer
	// the one shown — a week navigated away from and back to must not reopen the note form by
	// itself. A form's own reload is not a navigation, so a refused note keeps its dialog and
	// what was typed in it.
	afterNavigate(() => {
		slotNote = null;
		coverPick = null;
	});

	// The Slot of an Absence a Cover is being set for, asked for in its own dialog.
	let coverPick = $state<CoverPick | null>(null);

	// The day head's menu acts through one hidden form rather than three: a Blocked Day records
	// no cause, so every act the menu offers is a single click. `submitForm` writes the action and
	// the one field the moment a menu item names them.
	let dayMenuForm = $state<HTMLFormElement | undefined>();

	function dayMenuAct(action: string, field: string, value: string) {
		submitForm(dayMenuForm, { action, fields: { [field]: value } });
	}
</script>

{#snippet rowHead(row: DayRow)}
	<th class="pr-1 text-right align-top">
		{#if row.position === 0 || row.position === 7}
			<!-- Before school and After school: the untimed bands, as compact as they were before a
			     Bell Schedule existed (ADR-0033). -->
			<div class="pt-1.5 text-[10px] leading-tight font-medium text-muted-foreground md:text-xs">
				<span aria-hidden="true" class="md:hidden">{row.position === 0 ? 'Bef.' : 'Aft.'}</span>
				<span class="max-md:sr-only">{positionLabel(row.position)}</span>
			</div>
		{:else}
			<!-- Periods, Break and Lunch: the label only. The Calendar shows the order of the day; its
			     clock times are the Agenda's (ADR-0033). -->
			<div
				class="pt-1.5 text-xs font-medium text-muted-foreground {row.position >= 8
					? 'max-md:text-[10px] max-md:leading-tight'
					: ''}"
			>
				<span class="block break-words">{row.label}</span>
			</div>
		{/if}
	</th>
{/snippet}

<!-- An Event: a neutral tile, never a Class's hue (ADR-0029). It opens the Event on that date. A
     past one takes the hatch to step back, as a past Lesson does. -->
{#snippet eventTile(event: (typeof eventGrid)[number][number], height: string)}
	{#if event}
		<a
			href="{resolve(`/events/${event.eventId}`)}?date={event.date}#date-{event.date}"
			class={cn(
				'flex w-full flex-col overflow-hidden rounded-lg border bg-muted px-0.5 py-1 text-left max-md:rounded-md md:px-2',
				height === 'h-10' ? 'h-10' : 'h-full min-h-16',
				event.date < data.today && 'hatched'
			)}
		>
			<!-- On a phone the name takes two short lines rather than being cut to "Yar…". -->
			<span
				class="text-xs font-semibold max-md:line-clamp-2 max-md:text-[10px] max-md:leading-tight max-md:tracking-tight max-md:break-words md:truncate"
				>{event.name}</span
			>
			<span class="hidden truncate text-[11px] text-muted-foreground md:block">
				{event.room ?? ''}
			</span>
		</a>
	{:else}
		<div class="{height === 'h-10' ? 'h-10' : 'h-16'} w-full rounded-lg bg-muted/40"></div>
	{/if}
{/snippet}

<svelte:head><title>Calendar</title></svelte:head>

<div class="mx-auto max-w-6xl px-6 py-6">
	<PageHeader>
		<!-- The top bar names the screen on a phone, so below `md` the heading is out of sight (a
	     screen reader still reads it) — the layout the prototype of issue #344 points to, as on
	     the Agenda (issue #342). -->
		<h1 class="sr-only text-[32px] leading-10 font-semibold tracking-tight md:not-sr-only">
			Calendar
		</h1>
		{#snippet actions()}
			<!-- Save year and Cancel sit in the setup mode's own header: the week controls here
			     would read a year that is not saved yet. -->
			{#if !setup}
				<!-- On a phone the year is not written, so Set up year is out below `md` (story
				     105). -->
				<Button
					size="sm"
					class="hidden h-9 md:inline-flex"
					variant={data.terms.length === 0 ? 'default' : 'outline'}
					onclick={() => (setup = true)}
				>
					<PencilIcon data-icon="inline-start" />Set up year
				</Button>
			{/if}
		{/snippet}
	</PageHeader>

	{#if !setup}
		<div class="mb-4 md:mt-1">
			{#if data.week}
				<!-- One row for both sizes, the size choosing what shows and where (stories 102
					     and 103). The DOM order is the `md` order — arrows around the ribbon, Today
					     beside the first arrow — so the keyboard path follows what a laptop shows.
					     Below `md` the arrows frame one label — the week's letter and its Monday —
					     with Today beside them: `max-md:order` moves the label between the arrows
					     and Today to the end. Each control exists once, so no name is doubled in the
					     accessibility tree. -->
				<div class="flex min-w-0 items-center gap-1 md:gap-2">
					<Button
						variant="outline"
						size="icon-sm"
						class="size-9 max-md:order-1 max-md:size-11"
						href={data.prev ? weekHref(data.prev) : undefined}
						disabled={!data.prev}
						aria-label="Previous Teaching Week"
					>
						<ChevronLeftIcon />
					</Button>

					<!-- The week ribbon is the one row that must fit beside the arrows and Today. It
						     shrinks and scrolls inside itself — the chip-row rule the Agenda
						     follows — so the page never scrolls sideways (issue #343). -->
					<div
						class="hidden max-w-full items-center gap-1 overflow-x-auto rounded-[10px] bg-muted p-[3px] md:flex md:flex-1"
					>
						{#each data.ribbon as w (w.weekCommencing)}
							{@const isSelected = w.weekCommencing === data.selected}
							<a
								href={weekHref(w.weekCommencing)}
								aria-current={isSelected ? 'true' : undefined}
								class="flex h-10 min-w-16 shrink-0 flex-col items-center justify-center rounded-lg px-2 text-xs leading-[15px] font-medium tabular-nums md:flex-1 {isSelected
									? 'bg-surface text-foreground shadow-(--shadow-raised)'
									: 'text-muted-foreground hover:bg-surface/60'}"
								title="w/c {formatDayMonth(w.weekCommencing)}"
							>
								<span class="font-semibold">Week {w.letter}</span>
								<span>{formatDayMonth(w.weekCommencing)}</span>
							</a>
						{/each}
					</div>

					<Button
						variant="outline"
						size="icon-sm"
						class="size-9 max-md:order-3 max-md:size-11"
						href={data.next ? weekHref(data.next) : undefined}
						disabled={!data.next}
						aria-label="Next Teaching Week"
					>
						<ChevronRightIcon />
					</Button>

					<!-- Today is the header's main action once the year exists; until then the week
					     controls do not render at all and setting the year keeps the emphasis. While
					     already on the week it would return to it stands down, a disabled button
					     without an href. -->
					<Button
						variant="secondary"
						size="sm"
						class="h-9 px-3.5 max-md:order-4 max-md:h-11"
						href={data.current && data.selected !== data.current
							? weekHref(data.current)
							: undefined}
						disabled={data.selected === data.current}
					>
						Today
					</Button>

					<span
						class="min-w-0 flex-1 truncate text-center text-[15px] font-semibold tabular-nums max-md:order-2 md:hidden"
					>
						Week {data.week.letter} · w/c {formatDayMonth(data.week.weekCommencing)}
					</span>
				</div>
			{/if}
		</div>
	{/if}

	<RewindReport
		report={form?.report}
		none={form && 'yearSaved' in form ? savedYearNone : undefined}
		class="mb-4 text-sm"
	/>

	{#if setup}
		<CalendarSetup
			terms={data.terms}
			blockedDays={data.blockedDays}
			schedules={data.bell.schedules}
			onclose={() => (setup = false)}
		/>
	{:else if data.ribbon.length === 0}
		<p class="text-sm text-muted-foreground">No Teaching Weeks are set up yet.</p>
	{:else if data.week}
		<!-- One hidden form serves every day's menu: its action and its one field are set beside
		     the value the moment a menu item names them, so one of each is enough no matter how
		     many days or Blocked Slots the week holds. A refusal — a stale tab, a double click, a
		     conflict — names its reason in a toast, as every other form on the app does. -->
		<form
			bind:this={dayMenuForm}
			method="POST"
			use:enhance={onFail('Could not change the day.')}
			class="hidden"
		></form>

		<div class="rounded-2xl border bg-surface p-1 md:p-3">
			<table class="w-full table-fixed border-separate border-spacing-1 md:border-spacing-1.5">
				<thead>
					<tr>
						<!-- A Lunch's Bell Schedule name needs more width than a Period label. Without a
						     Bell Schedule the column keeps its old width. -->
						<th class={data.bell.schedules.length > 0 ? 'w-14 md:w-24' : 'w-6 md:w-12'}></th>
						{#each DAY_NAMES as d, di (d)}
							{@const date = data.week.days[di].date}
							{@const blockedDay = blockedByDate.get(date)}
							{@const dayKind = data.week.days[di].kind}
							{@const blockedSlots = blockedSlotLines(data.week.cells, date)}
							{@const absentLines = absentSlotLines(data.week.cells, date)}
							<th class="rounded-lg pb-1 text-left align-bottom" data-day-kind={dayKind}>
								<div
									class="flex items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 max-md:justify-center max-md:px-1 {date ===
									data.today
										? 'bg-primary-container text-primary-container-foreground'
										: ''}"
								>
									<!-- On a phone a head reads a letter and a date ("M 5"), so the five day
									     columns fit the width; the day name and the month date return from
									     `md`. The wrapper spans own the visibility at each size. -->
									<span class="flex flex-col leading-[18px] max-md:items-center">
										<span
											class="text-xs font-medium text-muted-foreground max-md:text-[11px] max-md:font-semibold"
										>
											<span class="md:hidden">{d.slice(0, 1)}</span>
											<span class="hidden md:inline">{DAY_LONG[d]}</span>
										</span>
										<span class="text-[15px] font-semibold tabular-nums">
											<span class="md:hidden">{Number(date.slice(8))}</span>
											<span class="hidden md:inline">{Number(date.slice(8))}</span>
										</span>
									</span>
									<!-- The day menu writes the calendar, so it is out below `md` (story 105):
									     a hidden subtree is out of the accessibility tree, and no trigger
									     means no menu. -->
									<DropdownMenu.Root>
										<!-- The 44 px target on touch comes from the shared pointer rule, the same
									     as the Course page's own day-menu trigger. -->
										<DropdownMenu.Trigger
											id={`day-menu-${date}`}
											class="{touchTarget} ml-auto hidden rounded px-0.5 text-muted-foreground/50 hover:text-foreground md:inline-flex [&_svg]:size-4"
											aria-label={`${d} ${formatDayMonth(date)} actions`}
										>
											<EllipsisIcon />
										</DropdownMenu.Trigger>
										<DropdownMenu.Content class="w-60" align="end">
											<DropdownMenu.Group>
												{#if blockedDay}
													<DropdownMenu.Item
														onSelect={() => {
															dayMenuAct('?/unblockDay', 'date', blockedDay.date);
														}}>Unblock day</DropdownMenu.Item
													>
												{:else}
													<DropdownMenu.Item
														onSelect={() => {
															dayMenuAct('?/blockDay', 'date', date);
														}}>Block day</DropdownMenu.Item
													>
													<DropdownMenu.Item
														onSelect={() => {
															submitForm(dayMenuForm, {
																action: '?/blockDay',
																fields: { date, absent: 'on' }
															});
														}}>Block day as Absence</DropdownMenu.Item
													>
												{/if}
											</DropdownMenu.Group>
											<!-- An Absence's Slots, each offering its Cover. The line survives the
										     collapse of a day's column, like Unblock below (ADR-0030). -->
											{#if absentLines.length > 0}
												<DropdownMenu.Separator />
												<DropdownMenu.Group>
													<DropdownMenu.GroupHeading class="text-muted-foreground"
														>Absent</DropdownMenu.GroupHeading
													>
													{#each absentLines as slot (slot.slotId + slot.classId)}
														{@const cover = slot.cover}
														{#if cover}
															<DropdownMenu.Item
																onSelect={() => {
																	dayMenuAct('?/clearCover', 'id', cover.id);
																}}
																>Clear cover for {slot.classLabel}, P{slot.period}</DropdownMenu.Item
															>
														{:else}
															<DropdownMenu.Item
																onSelect={() =>
																	(coverPick = {
																		classId: slot.classId,
																		classLabel: slot.classLabel,
																		date,
																		slotId: slot.slotId,
																		period: slot.period
																	})}
																>Set cover for {slot.classLabel}, P{slot.period}…</DropdownMenu.Item
															>
														{/if}
													{/each}
												</DropdownMenu.Group>
											{/if}
											{#if dayKind === 'teaching'}
												{@const availableSlots = availableSlotLines(data.week.cells, date)}
												{#if availableSlots.length > 0}
													<DropdownMenu.Separator />
													<DropdownMenu.Group>
														<DropdownMenu.GroupHeading class="text-muted-foreground"
															>Block one Slot</DropdownMenu.GroupHeading
														>
														<!-- One line per real Slot, so a Lesson over two Periods appears
													     twice. Picking one opens the note dialog. -->
														{#each availableSlots as slot (slot.slotId)}
															<DropdownMenu.Item
																onSelect={() =>
																	(slotNote = { ...slot, slotIds: [slot.slotId], date })}
																>{slot.classLabel}, P{slot.period}…</DropdownMenu.Item
															>
														{/each}
													</DropdownMenu.Group>
												{/if}
												{@const placeableSlots = availableSlots.filter((s) => s.placeable)}
												{#if placeableSlots.length > 0}
													<DropdownMenu.Separator />
													<DropdownMenu.Group>
														<DropdownMenu.GroupHeading class="text-muted-foreground"
															>Place a Lesson</DropdownMenu.GroupHeading
														>
														<!-- Placing is future-and-today only (issue #254), unlike Block one
												     Slot above: a past date's lines all report `placeable: false`, so
												     the menu offers none. Every Available Slot is offered, an Open
												     one and one a Topic Lesson
												     holds alike (issue #256): a Placement claims its Slot ahead of
												     the Topic stream, so the Lesson there and every Lesson after it
												     shift right. Only a Slot already holding a placed Lesson is left
												     out, matching the Session page's own `canPlace` (sessions.ts). Lands on
												     the Session page's own Place-a-Lesson card, the one place the
												     title is typed. -->
														{#each placeableSlots as slot (slot.slotId)}
															<DropdownMenu.Item
																onSelect={() => openToPlace(slot.classId, date, slot.period)}
																>Open {slot.classLabel}, P{slot.period} to place…</DropdownMenu.Item
															>
														{/each}
													</DropdownMenu.Group>
												{/if}
											{/if}
											{#if blockedSlots.length > 0}
												<DropdownMenu.Separator />
												<DropdownMenu.Group>
													<DropdownMenu.GroupHeading class="text-muted-foreground"
														>Blocked Slots</DropdownMenu.GroupHeading
													>
													{#each blockedSlots as slot (slot.blockedSlotId)}
														<DropdownMenu.Item
															onSelect={() => {
																dayMenuAct('?/unblockSlot', 'id', slot.blockedSlotId);
															}}>Unblock {slot.classLabel}, P{slot.period}</DropdownMenu.Item
														>
													{/each}
												</DropdownMenu.Group>
											{/if}
										</DropdownMenu.Content>
									</DropdownMenu.Root>
								</div>
							</th>
						{/each}
					</tr>
				</thead>
				<tbody>
					{#each rows as row, ri (ri)}
						<tr>
							{@render rowHead(row)}
							{#each DAY_NAMES as d, di (d)}
								{@const date = data.week.days[di].date}
								{@const dayKind = data.week.days[di].kind}
								{#if row.position === 0 || row.position === 7}
									<!-- Before school and After school: bands no Bell Schedule times, so an
									     Event holds them and nothing else ever does. -->
									<td class="h-10 align-top">{@render eventTile(eventGrid[di][ri], 'h-10')}</td>
								{:else if dayKind !== 'teaching'}
									<!-- A day with no teaching drops its rows and reads as one panel spanning
									     the column, told apart from an empty Period by a step in shade — hatched
									     grey for a removal, a solid step for a School Holiday where nothing was
									     removed — never by a hue. The panel covers the Break and Lunch rows a
									     Bell Schedule puts between the Periods, as it covers the Periods. -->
									{#if ri === dayPanelAt}
										{@const blockedDay = blockedByDate.get(date)}
										{@const headline =
											dayKind === 'holiday'
												? 'School Holiday'
												: (blockedDay?.note ?? 'Blocked Day')}
										{@const under = dayKind === 'holiday' ? 'Outside every Term' : 'No teaching'}
										<td
											rowspan={dayPanelSpan}
											class="h-16 align-middle md:h-[92px]"
											data-day-kind={dayKind}
										>
											<div
												class={cn(
													'flex h-full flex-col items-center justify-center gap-1 rounded-lg px-2 py-3 text-center max-md:justify-start max-md:px-1 max-md:py-2',
													dayKind === 'holiday' ? 'day-panel-holiday' : 'bg-step-2 hatched'
												)}
											>
												{#if blockedDay?.absent}
													<AbsentMarker />
												{/if}
												<div class="text-xs font-semibold text-muted-foreground max-md:sr-only">
													{headline}
												</div>
												<div class="text-[11px] text-muted-foreground/70 max-md:sr-only">
													{under}
												</div>
												<!-- An Absence lists each Class and Period it takes with its Cover, since the
											     panel draws no tiles to carry them. -->
												{#if blockedDay?.absent}
													<ul
														class="mt-2 grid w-full gap-1.5 text-left max-md:mt-1 max-md:gap-2 max-md:text-center"
													>
														{#each absentSlotLines(data.week.cells, date) as line (line.slotId + line.classId)}
															<li
																class="rounded-[10px] bg-surface p-2.5 text-xs max-md:bg-transparent max-md:p-0 max-md:text-[11px] max-md:leading-[14px]"
															>
																<span class="block font-semibold text-foreground max-md:hidden"
																	>P{line.period} · {line.classLabel}</span
																>
																<span class="sr-only md:hidden">{line.classLabel}</span>
																{#if line.cover}
																	<a
																		href={resolve(`/lessons/${line.cover.lessonId}`)}
																		class="underline underline-offset-4"
																		><span class="max-md:hidden">Cover: {line.cover.title}</span
																		><span class="md:hidden">P{line.period} Cover</span></a
																	>
																{:else}
																	<span class="text-muted-foreground"
																		><span class="max-md:hidden">No Cover recorded</span><span
																			class="md:hidden">P{line.period} no Cover</span
																		></span
																	>
																{/if}
															</li>
														{/each}
													</ul>
												{/if}
											</div>
										</td>
									{/if}
								{:else if row.position > 7}
									<!-- Break and Lunch: bands only an Event holds, so a Duty sits here between
									     the Periods. No Lesson or Event block may span across them. -->
									<td class="h-10 align-top">{@render eventTile(eventGrid[di][ri], 'h-10')}</td>
								{:else}
									{@const entry = grid[di][ri]}
									{#if entry.type === 'start'}
										{@const cell = entry.cell}
										{@const tone = classTone(cell.tone)}
										<td rowspan={entry.span} class="relative h-16 align-top md:h-[92px]">
											{#if cell.kind === 'blocked'}
												<!-- A Blocked Slot on an otherwise teaching day: a removal, so it keeps
											the hatch and its note. Its unblock lives in the day's menu, like every
											other act on the day — no control sits on a tile. -->
												<div
													class="flex h-full min-h-16 flex-col rounded-lg border border-dashed border-outline bg-step-2 hatched px-1.5 py-1.5 max-md:rounded-md md:px-2"
												>
													{#if cell.absent}
														<AbsentMarker />
													{/if}
													<div class="text-xs font-semibold text-muted-foreground">
														{cell.classLabel}
													</div>
													<!-- The note is part of today's full tile, back from `md`; below it the
											     tile gives way to its Class alone (issue #343). -->
													<div class="mt-0.5 hidden md:block">
														<div class="line-clamp-2 text-xs text-muted-foreground/80 italic">
															{cell.blockedNote ?? 'Blocked'}
														</div>
														{#if cell.cover}
															<a
																href={resolve(`/lessons/${cell.cover.lessonId}`)}
																class="line-clamp-1 text-xs font-medium underline underline-offset-4"
																>{cell.cover.title}</a
															>
														{/if}
													</div>
												</div>
											{:else}
												<!-- A past tile is the record of what happened, not a removal: it keeps
											its Class Tone and text, and takes the hatch only to step back from the
											upcoming tiles. Its Session page opens like any other. -->
												<a
													href={sessionHref({
														classId: cell.classId,
														date: cell.date,
														period: cell.periodFrom
													})}
													class={cn(
														'relative flex h-full min-h-16 w-full flex-col overflow-hidden rounded-lg border px-1 py-1.5 text-left max-md:rounded-md sm:px-1.5 md:px-2',
														cell.past && 'hatched'
													)}
													style:background-color={tone.bg}
													style:border-color={tone.bg}
												>
													<span
														class="truncate text-xs font-semibold max-sm:text-[11px] max-sm:tracking-tight"
														style:color={tone.fg}
													>
														{cell.classLabel}
														{#if cell.room}<span class="hidden font-normal opacity-80 sm:inline">
																· {cell.room}</span
															>{/if}
													</span>
													{#if cell.kind === 'lesson'}
														<!-- The tiles give way, not the grid (issue #343): below `sm` a tile shows
											     its Class alone, the Lesson title returns from `sm`, and the Topic
											     line is today's full tile back from `md`. The wrapper spans own the
											     visibility at each size, so the clamps the inner spans own stay whole. -->
														<span class="mt-0.5 hidden sm:block">
															<span
																class="line-clamp-2 text-xs leading-tight font-medium"
																style:color={tone.fg}>{cell.lesson.title}</span
															>
														</span>
														{#if cell.lesson.topicName}
															<span class="hidden md:block">
																<span
																	class="line-clamp-1 text-[11px] opacity-80"
																	style:color={tone.fg}>{cell.lesson.topicName}</span
																>
															</span>
														{:else}
															<!-- A placed Lesson carries no Topic (issue #254): the dashed inner
													     ring plus this line are what tell it apart from a Topic Lesson's
													     tile at a glance, no change to the Class's own Tone. -->
															<span class="hidden md:block">
																<span
																	class="line-clamp-1 text-[11px] italic opacity-80"
																	style:color={tone.fg}>Standalone Lesson</span
																>
															</span>
															<span
																data-standalone-ring
																class="pointer-events-none absolute inset-1 rounded-md border border-dashed"
																style:border-color={tone.dot}
															></span>
														{/if}
													{:else}
														<span class="mt-0.5 text-xs italic" style:color={tone.fg}>
															<span class="md:hidden">Open</span><span class="hidden md:inline"
																>Open Slot</span
															>
														</span>
													{/if}
												</a>
											{/if}
										</td>
									{:else if entry.type === 'free'}
										<!-- No Class holds this Period, and an Event may: it never shares one. -->
										{@const event = eventGrid[di][ri]}
										{@const span = eventSpanGrid[di][ri]}
										{#if span === 0}
											<!-- covered by an earlier row's rowspan: one Event over adjacent
										     Periods is a single block, as a double Lesson is -->
										{:else if event}
											<td rowspan={span} class="h-16 align-top md:h-[92px]">
												{@render eventTile(event, 'h-full')}
											</td>
										{:else}
											<td class="h-16 rounded-lg bg-muted/40 md:h-[92px]"></td>
										{/if}
									{/if}
								{/if}
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>

		<ul class="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground max-md:hidden">
			<li class="flex items-center gap-1.5">
				<span class="h-3 w-[18px] rounded-[3px] hatched" style:background-color="var(--tone-0-bg)"
				></span>Taught
			</li>
			<li class="flex items-center gap-1.5">
				<span class="h-3 w-[18px] rounded-[3px]" style:background-color="var(--tone-0-bg)"
				></span>Upcoming
			</li>
			<li class="flex items-center gap-1.5">
				<span
					class="h-3 w-[18px] rounded-[3px] border border-dashed border-outline bg-step-2 hatched"
				></span>Blocked
			</li>
			<li class="flex items-center gap-1.5">
				<span class="h-3 w-[18px] rounded-[3px] border bg-muted"></span>Event
			</li>
		</ul>

		<!-- Mounted once for the whole grid: the menu sets the picked Slot, the dialog asks for
		     its note, and the binding carries the close back — Escape, the X, a click on the
		     overlay and a saved note all clear the pick. -->
		<BlockSlotDialog bind:pick={slotNote} />
		<SetCoverDialog bind:pick={coverPick} choices={data.coverChoices} />
	{:else}
		<p class="text-sm text-muted-foreground">This is not a Teaching Week.</p>
	{/if}
</div>

<style>
	/* A School Holiday is not a removal — nothing was taken away, the school is simply not
	   running — so its panel takes no hatch, only a step in shade deep enough to read as a solid
	   block rather than an empty Period. No hue: the same grey the hatch is built from. */
	.day-panel-holiday {
		background-color: color-mix(in oklab, var(--muted) 16%, transparent);
	}
</style>

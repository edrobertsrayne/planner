import { formatDate } from '$lib/date';

// The "as at" options the Class and Event Timetables offer: start of year, today, the date shown,
// and every date one of the page's own Slots starts or stops holding — deduped, sorted, and
// labelled so the two named stops are recognisable among the rest (issue #93).
export function asAtOptions({
	today,
	yearStart,
	on,
	dated
}: {
	today: string;
	// Null until the year is set up, when there is no start of year to name.
	yearStart: string | null;
	on: string;
	dated: readonly { holdsFrom: string | null; holdsTo: string | null }[];
}): { value: string; label: string }[] {
	const dates: (string | null)[] = [today, yearStart, on];
	for (const entry of dated) dates.push(entry.holdsFrom, entry.holdsTo);

	const unique = dates.filter(
		(date, i): date is string => date !== null && dates.indexOf(date) === i
	);

	const label = (date: string) => {
		if (date === yearStart) return `Start of year — ${formatDate(date)}`;
		if (date === today) return `Today — ${formatDate(date)}`;
		return formatDate(date);
	};

	return unique.sort().map((date) => ({ value: date, label: label(date) }));
}

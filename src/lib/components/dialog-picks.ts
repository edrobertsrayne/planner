// `lessonTitle` is the Agenda's to give: it knows the Lesson in the Slot, so the dialog can say
// that it moves on. The Calendar names none and gets no line about one.
export interface Pick {
	classId: string;
	classLabel: string;
	slotIds: string[];
	period: number;
	// The last Period of a double: the Slots are one per Period and block together.
	periodTo?: number;
	date: string;
	lessonTitle?: string | null;
}

// The Slot of an Absence a Cover is being set for. The Agenda and the Calendar both open this
// dialog, so both build this shape.
export interface CoverPick {
	classId: string;
	classLabel: string;
	date: string;
	slotId: string;
	period: number;
}

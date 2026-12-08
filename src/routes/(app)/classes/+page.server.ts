import { today } from '$lib/date';
import { db } from '$lib/server/db/client';
import { formAction, trimmed } from '$lib/server/form';
import {
	assignTopic,
	classLanes,
	createClass,
	listBellSchedules,
	listCourses,
	reportOf,
	topicOptions
} from '$lib/server/planner';
import { assignLines, sequenceAnswer } from '$lib/sequence-text';
import { text } from '$lib/form';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	const courses = listCourses(db);
	const lanes = classLanes(db, { today: today() });

	const topics = Object.fromEntries(
		lanes.map((lane) => [
			lane.classId,
			topicOptions(db, { classId: lane.classId, courseId: lane.courseId })
		])
	);

	return { courses, lanes, topics, schedules: listBellSchedules(db) };
};

export const actions: Actions = {
	assignTopic: formAction((data) => {
		const result = assignTopic(db, {
			classId: trimmed(data, 'classId'),
			topicId: trimmed(data, 'topicId'),
			today: today()
		});
		return sequenceAnswer('assign', {
			report: reportOf(result),
			changed: result.changed,
			lines: assignLines(result)
		});
	}),
	createClass: formAction((data) => ({
		class: createClass(db, {
			label: text(data, 'label'),
			courseId: trimmed(data, 'courseId'),
			scheduleId: trimmed(data, 'scheduleId') || undefined
		})
	}))
};

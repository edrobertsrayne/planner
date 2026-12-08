// The seam's one refusal. Every write the planner refuses — a malformed input, a clash with what
// is already on record, or a record the request body names that is not there — leaves as a
// `Refused` throw, carrying a message already written for the teacher to read. A record addressed
// by a URL `:id` that does not exist is not a refusal: those functions return `undefined`, as
// they always have, and each door answers 404 itself.
//
// The kind says which class of refusal it is, and each door maps it with one helper of its own —
// `refusal` for form actions, `apiRoute` for the API, the Session routes' helper for `/session`.
// The table lives here so no door can drift from the others.
export type RefusalKind = 'invalid' | 'conflict' | 'missing' | 'unconfirmed';

export class Refused extends Error {
	constructor(
		readonly kind: RefusalKind,
		message: string
	) {
		super(message);
		this.name = 'Refused';
	}
}

// `invalid` — the request was bad on its own terms: 400.
// `conflict` — the request was fine but the write is refused as unsafe: 409.
// `missing` — the request body names a record that does not exist: 404.
// `unconfirmed` — the write would go ahead on a second, confirmed request: 409. The form door
// marks that answer `needsConfirm`; the API, which has no confirm, shows only the reason.
export function refusalStatus(kind: RefusalKind): 400 | 404 | 409 {
	switch (kind) {
		case 'invalid':
			return 400;
		case 'missing':
			return 404;
		case 'conflict':
		case 'unconfirmed':
			return 409;
	}
}

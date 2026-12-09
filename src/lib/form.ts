// A field the browser form posted as text. These fields carry no File upload, so one reads as
// empty, exactly as a missing field does.
export function text(data: FormData, field: string): string {
	const value = data.get(field);
	return typeof value === 'string' ? value : '';
}

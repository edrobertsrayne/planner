// A JSON body from this app's own API, typed by the caller. Nothing checks its shape at runtime:
// the route that writes the body defines the type the caller names.
export async function jsonAs<T>(response: Response): Promise<T> {
	// eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- SAFETY: the caller names the route's response type.
	return (await response.json()) as T;
}

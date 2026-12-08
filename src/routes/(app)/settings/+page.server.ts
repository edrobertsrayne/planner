import { fail } from '@sveltejs/kit';
import { APIError } from 'better-auth/api';
import { auth, MIN_PASSWORD_LENGTH } from '$lib/server/auth';
import { expectedBackupSize } from '$lib/server/backup/backup';
import { client } from '$lib/server/db/client';
import { regenerateApiKey, standingApiKey } from '$lib/server/api-key';
import { text } from '$lib/form';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	const key = await standingApiKey();
	return { key, backupSize: expectedBackupSize(client), minPasswordLength: MIN_PASSWORD_LENGTH };
};

export const actions: Actions = {
	changePassword: async (event) => {
		const data = await event.request.formData();
		const currentPassword = text(data, 'currentPassword');
		const newPassword = text(data, 'newPassword');
		const confirmPassword = text(data, 'confirmPassword');

		if (newPassword.length < MIN_PASSWORD_LENGTH) {
			return fail(400, {
				field: 'newPassword' as const,
				error: `Choose a password of at least ${MIN_PASSWORD_LENGTH} characters.`
			});
		}
		if (newPassword !== confirmPassword) {
			return fail(400, {
				field: 'confirmPassword' as const,
				error: 'The two passwords do not match.'
			});
		}

		try {
			await auth.api.changePassword({
				body: { currentPassword, newPassword, revokeOtherSessions: true },
				headers: event.request.headers
			});
		} catch (error) {
			if (!(error instanceof APIError)) throw error;
			// Only a wrong current password blames that field; anything else is better-auth's own
			// reason, and blaming the field the teacher typed would be a lie.
			if (error.body?.code === 'INVALID_PASSWORD')
				return fail(400, {
					field: 'currentPassword' as const,
					error: 'Current password is incorrect.'
				});
			return fail(400, { error: error.message });
		}

		return { success: true };
	},

	regenerateKey: async () => {
		await regenerateApiKey();

		return {};
	}
};

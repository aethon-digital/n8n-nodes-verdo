import type { IAuthenticateGeneric, ICredentialTestRequest, ICredentialType, Icon, INodeProperties } from 'n8n-workflow';

export class VerdoApi implements ICredentialType {
	name = 'verdoApi';

	displayName = 'Verdo API';

	icon: Icon = { light: 'file:../nodes/Verdo/verdo.svg', dark: 'file:../nodes/Verdo/verdo.dark.svg' };

	documentationUrl = 'https://verdo.ink/agents';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			placeholder: 'vdok_...',
			description:
				'A full-access Verdo API key, from Settings > API keys in Verdo. Draft-only keys can read but cannot create, cancel or edit.',
		},
		{
			displayName: 'Base URL',
			name: 'baseUrl',
			type: 'string',
			default: 'https://verdo.ink/api',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	// Checks the key and that the workspace is active.
	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl.replace(/\\/$/, "")}}',
			url: '/zapier/auth/test',
			method: 'GET',
		},
	};
}

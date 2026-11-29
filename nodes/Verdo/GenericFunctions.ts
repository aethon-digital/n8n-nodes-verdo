import type { IDataObject, IExecuteFunctions, IHttpRequestMethods, IHttpRequestOptions, JsonObject } from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

/**
 * One call to the Verdo REST API, authenticated with the verdoApi credential.
 * Routes are the same ones the verdo-mcp package uses:
 * /zapier/decisions (create, read, list, search, precedent) and
 * /v1/decisions/{id}/cancel and /edit.
 */
export async function verdoApiRequest(
	this: IExecuteFunctions,
	method: IHttpRequestMethods,
	path: string,
	body?: IDataObject,
	qs?: IDataObject,
): Promise<IDataObject> {
	const credentials = await this.getCredentials('verdoApi');
	const baseUrl = String(credentials.baseUrl || 'https://verdo.ink/api').replace(/\/$/, '');
	const options: IHttpRequestOptions = {
		method,
		url: `${baseUrl}${path}`,
		json: true,
		headers: { 'User-Agent': 'n8n-nodes-verdo' },
	};
	if (body !== undefined) options.body = body;
	if (qs !== undefined && Object.keys(qs).length) options.qs = qs;
	try {
		return (await this.helpers.httpRequestWithAuthentication.call(this, 'verdoApi', options)) as IDataObject;
	} catch (error) {
		throw new NodeApiError(this.getNode(), error as JsonObject);
	}
}

export const seg = (value: string): string => encodeURIComponent(value.trim());

export const csv = (value: string): string[] =>
	value
		.split(',')
		.map((s) => s.trim())
		.filter(Boolean);

import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { csv, seg, verdoApiRequest } from './GenericFunctions';

const LIFECYCLE = ['draft', 'active', 'decided', 'implemented', 'stalled', 'superseded', 'reversed', 'cancelled', 'rejected'];
const show = (...operation: string[]) => ({ show: { operation } });

export class Verdo implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Verdo',
		name: 'verdo',
		icon: { light: 'file:verdo.svg', dark: 'file:verdo.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"]}}',
		description: 'Structured team decisions with deadlines, routing and webhooks. The workflow proposes; people decide.',
		defaults: { name: 'Verdo' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [{ name: 'verdoApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Decision', value: 'decision' },
					{ name: 'Past Decision', value: 'pastDecision' },
				],
				default: 'decision',
			},
			// Operation values are unique across resources, so execute() dispatches on operation alone.
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['decision'] } },
				options: [
					{ name: 'Cancel', value: 'cancel', action: 'Cancel a decision', description: 'Withdraw a draft or open decision this API key created' },
					{ name: 'Check', value: 'check', action: 'Check a decision', description: 'Status, chosen option, approval level, votes and owner' },
					{ name: 'Create', value: 'create', action: 'Create a decision', description: 'Propose a decision. It invites nobody; tags can route it to an approver.' },
					{ name: 'Edit', value: 'edit', action: 'Edit a decision', description: 'Revise a draft or open decision this API key created (voids votes cast so far)' },
					{ name: 'List', value: 'list', action: 'List decisions', description: 'Up to 25 decisions, filtered' },
				],
				default: 'create',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['pastDecision'] } },
				options: [
					{ name: 'Get Precedent', value: 'precedent', action: 'Get a past decision record', description: "One past decision's record, with related decisions" },
					{ name: 'Search', value: 'search', action: 'Search past decisions', description: 'Past decided decisions by title words, newest first' },
				],
				default: 'search',
			},

			// ---- create ----
			{
				displayName: 'Title',
				name: 'title',
				type: 'string',
				default: '',
				required: true,
				displayOptions: show('create'),
				description: 'The decision question (max 140 characters)',
			},
			{
				displayName: 'Options',
				name: 'choices',
				placeholder: 'Add Option',
				type: 'fixedCollection',
				typeOptions: { multipleValues: true },
				default: {},
				required: true,
				displayOptions: show('create'),
				description: '2-10 options to choose from',
				options: [{ name: 'choice', displayName: 'Option', values: [{ displayName: 'Text', name: 'text', type: 'string', default: '' }] }],
			},
			{
				displayName: 'Additional Fields',
				name: 'createFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: show('create'),
				options: [
					{ displayName: 'Anonymous', name: 'anonymous', type: 'boolean', default: false, description: 'Whether votes are anonymous' },
					{
						displayName: 'Authority Mode',
						name: 'authorityMode',
						type: 'options',
						options: [
							{ name: 'Majority', value: 'majority' },
							{ name: 'Consensus', value: 'consensus' },
						],
						default: 'majority',
					},
					{ displayName: 'Deadline (Hours)', name: 'deadlineHours', type: 'number', typeOptions: { minValue: 1, maxValue: 720 }, default: 48 },
					{ displayName: 'Idempotency Key', name: 'idempotencyKey', type: 'string', default: '', description: 'While the decision this key created is open, the same key returns it instead of creating another' },
					{
						displayName: 'Method',
						name: 'method',
						type: 'options',
						options: [
							{ name: 'Single Choice', value: 'single_choice' },
							{ name: 'Ranked Choice', value: 'ranked_choice' },
							{ name: 'Approval', value: 'approval' },
							{ name: 'Dot Voting', value: 'dot' },
						],
						default: 'single_choice',
					},
					{ displayName: 'Source Agent', name: 'sourceAgent', type: 'string', default: 'n8n', description: 'A name for what created this, recorded on the decision' },
					{ displayName: 'Tags', name: 'tags', type: 'string', default: '', description: 'Comma-separated. A workspace routing rule matching one assigns its approver.' },
				],
			},

			// ---- one decision ----
			{
				displayName: 'Decision ID',
				name: 'decisionId',
				type: 'string',
				default: '',
				required: true,
				displayOptions: show('check', 'cancel', 'edit', 'precedent'),
			},
			{
				displayName: 'Reason',
				name: 'reason',
				type: 'string',
				default: '',
				displayOptions: show('cancel'),
				description: 'Why it is being withdrawn (shown to the people it was sent to)',
			},
			{
				displayName: 'Changes',
				name: 'editFields',
				type: 'collection',
				placeholder: 'Add Change',
				default: {},
				displayOptions: show('edit'),
				options: [
					{ displayName: 'Description', name: 'description', type: 'string', default: '' },
					{ displayName: 'Options', name: 'options', type: 'string', default: '', description: 'The full new list of 2-10 options, comma-separated' },
					{ displayName: 'Title', name: 'title', type: 'string', default: '' },
				],
			},

			// ---- list ----
			{
				displayName: 'Filters',
				name: 'listFilters',
				type: 'collection',
				placeholder: 'Add Filter',
				default: {},
				displayOptions: show('list'),
				options: [
					{ displayName: 'Lifecycle Status', name: 'lifecycleStatus', type: 'multiOptions', options: LIFECYCLE.map((s) => ({ name: s, value: s })), default: [] },
					{
						displayName: 'Notification Status',
						name: 'notificationStatus',
						type: 'options',
						options: ['pending', 'delivered', 'partially_delivered', 'failed'].map((s) => ({ name: s, value: s })),
						default: 'delivered',
					},
					{ displayName: 'Query', name: 'query', type: 'string', default: '', description: 'Words to match in decision titles' },
					{ displayName: 'Source Agent', name: 'sourceAgent', type: 'string', default: '' },
					{ displayName: 'Tags', name: 'tags', type: 'string', default: '', description: 'Comma-separated; decisions with any of them' },
				],
			},

			// ---- search ----
			{
				displayName: 'Query',
				name: 'query',
				type: 'string',
				default: '',
				required: true,
				displayOptions: show('search'),
				description: 'Words to look for in past decision titles',
			},
			{
				displayName: 'Limit',
				name: 'limit',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 50 },
				default: 50,
				displayOptions: show('search'),
				description: 'Max number of results to return',
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const operation = this.getNodeParameter('operation', i) as string;
				let response: IDataObject;

				if (operation === 'create') {
					const title = (this.getNodeParameter('title', i) as string).trim();
					const choices = (this.getNodeParameter('choices.choice', i, []) as Array<{ text: string }>)
						.map((c) => (c.text ?? '').trim())
						.filter(Boolean);
					if (!title || title.length > 140) throw new NodeOperationError(this.getNode(), 'Title must be 1-140 characters.', { itemIndex: i });
					if (choices.length < 2 || choices.length > 10) throw new NodeOperationError(this.getNode(), 'Add 2-10 options.', { itemIndex: i });
					const f = this.getNodeParameter('createFields', i, {}) as IDataObject;
					// Never send participants: inviting people is a person's call, made in Verdo.
					const body: IDataObject = {
						title,
						options: choices,
						method: (f.method as string) || 'single_choice',
						deadline_hours: (f.deadlineHours as number) || 48,
						authority_mode: (f.authorityMode as string) || 'majority',
						anonymous: Boolean(f.anonymous),
						source_agent: (f.sourceAgent as string) || 'n8n',
					};
					const tags = csv((f.tags as string) || '');
					if (tags.length) body.tags = tags;
					if (f.idempotencyKey) body.idempotency_key = f.idempotencyKey;
					response = await verdoApiRequest.call(this, 'POST', '/zapier/decisions', body);
				} else if (operation === 'check') {
					const id = this.getNodeParameter('decisionId', i) as string;
					const data = await verdoApiRequest.call(this, 'GET', `/zapier/decisions/${seg(id)}`);
					response = (data.decision as IDataObject) ?? data;
				} else if (operation === 'list') {
					const f = this.getNodeParameter('listFilters', i, {}) as IDataObject;
					const qs: IDataObject = {};
					if (f.query) qs.query = f.query;
					if (Array.isArray(f.lifecycleStatus) && f.lifecycleStatus.length) qs.lifecycle_status = (f.lifecycleStatus as string[]).join(',');
					const tags = csv((f.tags as string) || '');
					if (tags.length) qs.tags = tags.join(',');
					if (f.sourceAgent) qs.source_agent = f.sourceAgent;
					if (f.notificationStatus) qs.notification_status = f.notificationStatus;
					const data = await verdoApiRequest.call(this, 'GET', '/zapier/decisions/search', undefined, qs);
					for (const d of (data.decisions as IDataObject[]) ?? []) returnData.push({ json: d, pairedItem: { item: i } });
					continue;
				} else if (operation === 'search') {
					const query = (this.getNodeParameter('query', i) as string).trim();
					if (!query) throw new NodeOperationError(this.getNode(), 'Query is required.', { itemIndex: i });
					const limit = this.getNodeParameter('limit', i, 50) as number;
					const data = await verdoApiRequest.call(this, 'GET', '/zapier/decisions/precedent', undefined, { query, limit });
					for (const d of (data.decisions as IDataObject[]) ?? []) returnData.push({ json: { ...d, execution_authorized: false }, pairedItem: { item: i } });
					continue;
				} else if (operation === 'precedent') {
					const id = this.getNodeParameter('decisionId', i) as string;
					const data = await verdoApiRequest.call(this, 'GET', `/zapier/decisions/${seg(id)}/precedent`);
					response = { ...((data.precedent as IDataObject) ?? {}), execution_authorized: false };
				} else if (operation === 'cancel') {
					const id = this.getNodeParameter('decisionId', i) as string;
					const reason = (this.getNodeParameter('reason', i, '') as string).trim();
					response = await verdoApiRequest.call(this, 'POST', `/v1/decisions/${seg(id)}/cancel`, reason ? { reason } : {});
				} else if (operation === 'edit') {
					const id = this.getNodeParameter('decisionId', i) as string;
					const f = this.getNodeParameter('editFields', i, {}) as IDataObject;
					const body: IDataObject = {};
					if (f.title) body.title = f.title;
					if (f.description) body.description = f.description;
					if (f.options) body.options = csv(f.options as string);
					if (!Object.keys(body).length) throw new NodeOperationError(this.getNode(), 'Nothing to edit: set a title, description or options.', { itemIndex: i });
					response = await verdoApiRequest.call(this, 'POST', `/v1/decisions/${seg(id)}/edit`, body);
				} else {
					throw new NodeOperationError(this.getNode(), `Unknown operation: ${operation}`, { itemIndex: i });
				}

				returnData.push({ json: response, pairedItem: { item: i } });
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				// Our own checks throw NodeOperationError; verdoApiRequest throws NodeApiError. Both
				// constructors return an error of their own class unchanged, so nothing is double-wrapped.
				if (error instanceof NodeOperationError) throw new NodeOperationError(this.getNode(), error, { itemIndex: i });
				throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex: i });
			}
		}

		return [returnData];
	}
}

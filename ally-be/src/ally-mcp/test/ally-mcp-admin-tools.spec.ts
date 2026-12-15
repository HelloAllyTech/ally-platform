import type { OpenAPIObject } from '@nestjs/swagger';
import { UserStatus } from 'src/user/constants/user-status.constants';
import {
  allyMcpAdminDenial,
  hideAllyMcpSecrets,
  hideAllyMcpSecretsInText,
} from '../constants/ally-mcp-admin.constants';
import {
  AllyMcpAdminCaller,
  AllyMcpAdminToolsService,
} from '../service/ally-mcp-admin-tools.service';
import { AllyMcpApiCatalogService } from '../service/ally-mcp-api-catalog.service';

const op = (summary: string, tag: string, extra: Record<string, any> = {}) => ({
  summary,
  tags: [tag],
  responses: {},
  ...extra,
});

/** A small API document shaped like the one `main.ts` builds. */
const DOCUMENT = {
  openapi: '3.0.0',
  info: { title: 'Ally API', version: '1.0' },
  paths: {
    '/api/v1/users/me': { get: op('The signed-in user', 'Users') },
    '/api/v1/users/{id}': {
      get: op('One user', 'Users', {
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'number' },
          },
        ],
      }),
      patch: op('Edit a user', 'Users', {
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/UpdateUserDto' },
            },
          },
        },
      }),
    },
    '/api/v1/users/{userId}/feature-toggles': {
      get: op("A user's toggles", 'Users'),
      patch: op("Change a user's toggles", 'Users'),
    },
    '/api/v1/chatbots': {
      get: op('List chatbots', 'Chatbots'),
      post: op('Create a chatbot', 'Chatbots'),
    },
    '/api/v1/chatbots/{id}': { delete: op('Delete a chatbot', 'Chatbots') },
    '/api/v1/chatbots/{id}/audio': { get: op('A recording', 'Chatbots') },
    '/api/v1/auth/impersonate': { post: op('Impersonate a user', 'Auth') },
    '/api/v1/ally-mcp/keys': { post: op('Create a key', 'Ally MCP') },
  },
  components: {
    schemas: {
      UpdateUserDto: {
        type: 'object',
        required: ['name'],
        properties: {
          name: { type: 'string', description: 'Full name' },
          status: { type: 'string', enum: ['ACTIVE', 'SUSPENDED'] },
          manager: { $ref: '#/components/schemas/UpdateUserDto' },
        },
      },
    },
  },
} as unknown as OpenAPIObject;

const catalog = () => {
  const c = new AllyMcpApiCatalogService();
  c.useDocument(DOCUMENT);
  return c;
};

const owner = {
  id: 3,
  username: 'priya',
  tenantId: 't1',
  status: UserStatus.ACTIVE,
};

function build(
  response: Partial<{
    status: number;
    contentType: string;
    body: string;
    cut: boolean;
  }> = {},
) {
  const client = {
    request: jest.fn(async () => ({
      status: response.status ?? 200,
      contentType: response.contentType ?? 'application/json',
      body: Buffer.from(response.body ?? '{"ok": true}'),
      bytes: (response.body ?? '{"ok": true}').length,
      cut: response.cut ?? false,
    })),
  };
  const auth = {
    signAllyMcpAccessToken: jest.fn(async () => 'short-lived-token'),
  };
  const revocation = { isRevoked: jest.fn(async () => false) };
  const users = { findOne: jest.fn(async () => owner as any) };
  const service = new AllyMcpAdminToolsService(
    catalog(),
    client as never,
    auth as never,
    revocation as never,
    users as never,
  );
  return { service, client, auth, revocation, users };
}

const caller = (adminWrite = false): AllyMcpAdminCaller => ({
  keyId: 'k1',
  ownerId: 3,
  adminWrite,
  keyCreatedAt: new Date('2026-12-01T00:00:00Z'),
});

const textOf = (result: { content: { text: string }[] }) =>
  result.content[0].text;

describe('ALLY_MCP_ADMIN_DENY_RULES', () => {
  it.each([
    ['POST', '/v1/auth/login'],
    ['POST', '/v1/auth/impersonate'],
    ['POST', '/v1/auth/refresh'],
    ['POST', '/v1/livekit/token'],
    ['PUT', '/v1/notifications/device-tokens'],
    ['POST', '/v1/lab/evaluators/{id}/regenerate-password'],
    ['GET', '/v1/ally-mcp/keys'],
    ['POST', '/v1/ally-mcp/mcp'],
    ['POST', '/v1/context-library/mcp'],
    ['POST', '/v1/context-library/reader-keys'],
    ['POST', '/v1/blog-authoring/keys'],
    ['POST', '/v1/product-manual/admin/agent-keys'],
    ['GET', '/v1/roleplay-lab/agent-keys'],
    ['POST', '/v1/skills-store/keys'],
    ['PUT', '/v1/admin/model-router/key'],
    ['POST', '/v1/whatsapp/numbers/{id}/gupshup-key'],
    ['GET', '/v1/admin/partner-sso/tenants/{tenantId}'],
    ['POST', '/v1/authorization/change-roles'],
    ['PATCH', '/v1/users/{userId}/feature-toggles'],
    ['POST', '/v1/users/assign-role'],
    ['DELETE', '/v1/users/role'],
    ['POST', '/v1/users/admin-tenants'],
    ['POST', '/v1/platform-admins'],
    ['DELETE', '/v1/super-duper-admins/{userId}'],
    ['GET', '/v1/custom-logins'],
    ['POST', '/v1/webhook/whatsapp'],
    ['POST', '/v1/webhook/livekit/call-events'],
    ['GET', '/v1/internal/model-router/key'],
    ['PATCH', '/v1/users/42/feature-toggles'],
    ['GET', '/v1/cache/keys'],
    ['DELETE', '/v1/cache/keys'],
    ['POST', '/v1/cloud-telephony-integration'],
    ['POST', '/v1/partner-sso/{issuer}/users/deactivate'],
  ])('keeps %s %s out of reach', (method, path) => {
    expect(allyMcpAdminDenial(method, path)).toEqual(expect.any(String));
  });

  it.each([
    ['GET', '/v1/users/me'],
    ['GET', '/v1/users/{userId}/feature-toggles'],
    ['GET', '/v1/platform-admins'],
    ['GET', '/v1/authorization/roles'],
    ['PATCH', '/v1/users/{id}'],
    ['GET', '/v1/chatbots'],
    ['POST', '/v1/chatbots'],
    ['DELETE', '/v1/chatbots/{id}'],
    ['GET', '/v1/helpline/admin/conversations'],
    ['PUT', '/v1/tenants/{id}/settings'],
    ['GET', '/v1/chatbots/{id}/lists/{key}'],
  ])('lets %s %s through to the owner’s own permissions', (method, path) => {
    expect(allyMcpAdminDenial(method, path)).toBeNull();
  });
});

describe('hiding secrets in answers', () => {
  it('replaces every secret-named field, however deep, and keeps look-alikes', () => {
    expect(
      hideAllyMcpSecrets({
        name: 'Intake',
        apiKey: 'sk-live',
        tokenCount: 12,
        keyPrefix: 'amk_ab',
        integrations: [
          { provider: 'gupshup', credentials: { api_key: 'x' } },
          { webhook_secret: 'w', clientSecret: 'c', password: null },
        ],
      }),
    ).toEqual({
      name: 'Intake',
      apiKey: '[hidden]',
      tokenCount: 12,
      keyPrefix: 'amk_ab',
      integrations: [
        { provider: 'gupshup', credentials: '[hidden]' },
        {
          webhook_secret: '[hidden]',
          clientSecret: '[hidden]',
          password: null,
        },
      ],
    });
  });

  it('does the same in text that could not be parsed', () => {
    expect(
      hideAllyMcpSecretsInText(
        '{"name":"A","accessToken": "eyJ\\"x","otp":123456,"tokens":5,"cut',
      ),
    ).toBe(
      '{"name":"A","accessToken": "[hidden]","otp":"[hidden]","tokens":5,"cut',
    );
  });
});

describe('AllyMcpApiCatalogService', () => {
  it('indexes every operation without the /api prefix, and marks the unreachable ones', () => {
    const actions = catalog().actions();
    expect(actions.map((a) => `${a.method} ${a.path}`)).toContain(
      'GET /v1/users/{id}',
    );
    const impersonate = actions.find((a) => a.path === '/v1/auth/impersonate');
    expect(impersonate?.denied).toEqual(expect.any(String));
  });

  it('finds reachable actions by words, and never a denied one', () => {
    const c = catalog();
    const found = c.search('chatbot', { limit: 10 });
    expect(found.map((a) => `${a.method} ${a.path}`)).toEqual(
      expect.arrayContaining(['GET /v1/chatbots', 'POST /v1/chatbots']),
    );
    expect(c.search('impersonate', { limit: 10 })).toEqual([]);
    expect(
      c
        .search('chatbots', { methods: ['GET'], limit: 10 })
        .every((a) => a.method === 'GET'),
    ).toBe(true);
  });

  it('lists areas with their reachable actions', () => {
    const areas = catalog().areas();
    expect(areas.find((a) => a.area === 'Chatbots')?.actions).toBe(4);
    expect(areas.find((a) => a.area === 'Auth')).toBeUndefined();
  });

  it('matches a concrete path to the most specific action', () => {
    const c = catalog();
    const me = c.match('GET', '/api/v1/users/me');
    expect(typeof me !== 'string' && me.action.path).toBe('/v1/users/me');
    const one = c.match('GET', 'v1/users/42/');
    expect(typeof one !== 'string' && one.action.path).toBe('/v1/users/{id}');
    expect(typeof one !== 'string' && one.path).toBe('/v1/users/42');
    expect(c.match('PUT', '/v1/users/42')).toContain('takes: GET, PATCH');
    expect(c.match('GET', '/v1/nothing')).toContain('find_admin_actions');
  });

  it.each([
    'https://example.com/v1/users/me',
    '/v1/users/me?x=1',
    '/v1/users/../auth/login',
    '/v1/users/%2e%2e',
    '/v1/users/a%2Fb',
    '/v1/users/two words',
    '/v1//users',
  ])('refuses a path the API should never be sent: %s', (path) => {
    expect(typeof AllyMcpApiCatalogService.cleanPath(path)).toBe('object');
  });
});

describe('AllyMcpAdminToolsService', () => {
  it('offers admin_change only to a key that can make changes, and marks which tools only read', () => {
    const { service } = build();
    expect(service.definitions(false).map((t) => t.name)).toEqual([
      'find_admin_actions',
      'describe_admin_action',
      'admin_read',
    ]);
    const all = service.definitions(true);
    expect(all.map((t) => t.name)).toContain('admin_change');
    expect(all.find((t) => t.name === 'admin_read')?.annotations).toMatchObject(
      {
        readOnlyHint: true,
      },
    );
    expect(
      all.find((t) => t.name === 'admin_change')?.annotations,
    ).toMatchObject({
      destructiveHint: true,
    });
  });

  it('reads as the key owner with a short-lived token, through the loopback', async () => {
    const { service, client, auth } = build({ body: '{"name": "Priya"}' });
    const result = await service.call(
      'admin_read',
      { path: '/v1/users/me', query: { include: ['roles', 'org'], page: 2 } },
      caller(),
    );
    expect(result.isError).toBeUndefined();
    expect(textOf(result)).toBe(
      'HTTP 200 · GET /v1/users/me\n{"name":"Priya"}',
    );
    expect(auth.signAllyMcpAccessToken).toHaveBeenCalledWith(owner, 'k1');
    expect(client.request).toHaveBeenCalledWith({
      method: 'GET',
      path: '/api/v1/users/me?include=roles&include=org&page=2',
      token: 'short-lived-token',
      body: undefined,
    });
  });

  it('changes only on a key that can, with the method and body asked for', async () => {
    const { service, client } = build({ status: 201, body: '{"id": 9}' });
    const refused = await service.call(
      'admin_change',
      { method: 'POST', path: '/v1/chatbots', body: { name: 'Intake' } },
      caller(false),
    );
    expect(refused.isError).toBe(true);
    expect(textOf(refused)).toContain('Can make changes');
    expect(client.request).not.toHaveBeenCalled();

    const made = await service.call(
      'admin_change',
      { method: 'post', path: '/v1/chatbots', body: { name: 'Intake' } },
      caller(true),
    );
    expect(textOf(made)).toContain('HTTP 201');
    expect(client.request).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'POST',
        path: '/api/v1/chatbots',
        body: { name: 'Intake' },
      }),
    );
    const wrongMethod = await service.call(
      'admin_change',
      { method: 'GET', path: '/v1/chatbots' },
      caller(true),
    );
    expect(textOf(wrongMethod)).toContain('admin_read');
  });

  it('never sends a denied action, an unfilled path or an unknown one', async () => {
    const { service, client } = build();
    for (const [name, args] of [
      ['admin_change', { method: 'POST', path: '/v1/auth/impersonate' }],
      ['admin_change', { method: 'POST', path: '/v1/ally-mcp/keys' }],
      [
        'admin_change',
        { method: 'PATCH', path: '/v1/users/7/feature-toggles' },
      ],
      ['admin_read', { path: '/v1/users/{id}' }],
      // Matches the allowed /v1/users/{id}, but its own text is out of reach.
      ['admin_read', { path: '/v1/users/impersonate' }],
      ['admin_read', { path: '/v1/nothing/here' }],
      ['admin_read', { path: '/v1/users/../auth/login' }],
    ] as const) {
      const result = await service.call(name, args, caller(true));
      expect(result.isError).toBe(true);
    }
    expect(client.request).not.toHaveBeenCalled();
  });

  it('stops acting for an owner who can no longer sign in, or whose sessions were ended', async () => {
    const suspended = build();
    suspended.users.findOne.mockResolvedValue({
      ...owner,
      status: UserStatus.SUSPENDED,
    });
    const r1 = await suspended.service.call(
      'admin_read',
      { path: '/v1/users/me' },
      caller(),
    );
    expect(textOf(r1)).toContain('can no longer sign in');

    const ended = build();
    ended.revocation.isRevoked.mockResolvedValue(true);
    const r2 = await ended.service.call(
      'admin_read',
      { path: '/v1/users/me' },
      caller(),
    );
    expect(textOf(r2)).toContain('sessions were ended');
    // Judged against when the key was made, in JWT seconds.
    expect(ended.revocation.isRevoked).toHaveBeenCalledWith(
      3,
      Date.parse('2026-12-01T00:00:00Z') / 1000,
    );
    expect(suspended.client.request).not.toHaveBeenCalled();
    expect(ended.client.request).not.toHaveBeenCalled();
  });

  it('reports a refusal as an error, and says what a 403 means', async () => {
    const { service } = build({
      status: 403,
      body: '{"message": "Forbidden resource"}',
    });
    const result = await service.call(
      'admin_read',
      { path: '/v1/users/me' },
      caller(),
    );
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain('cannot do this in Ally admin either');
  });

  it('never hands back a secret field, even when the owner could see it', async () => {
    const { service } = build({
      body: '{"id": 1, "settings": {"apiKey": "sk-live-123", "region": "x"}}',
    });
    const result = textOf(
      await service.call('admin_read', { path: '/v1/users/me' }, caller()),
    );
    expect(result).not.toContain('sk-live-123');
    expect(result).toContain('"apiKey":"[hidden]"');
    expect(result).toContain('"region":"x"');
  });

  it('cuts a long answer and does not show files', async () => {
    const long = build({
      contentType: 'text/plain',
      body: 'x'.repeat(5000),
    });
    const cut = await long.service.call(
      'admin_read',
      { path: '/v1/users/me', max_chars: 1000 },
      caller(),
    );
    expect(textOf(cut)).toContain('cut at 1000 characters of 5000');

    const file = build({ contentType: 'audio/mpeg', body: 'ID3...' });
    const audio = await file.service.call(
      'admin_read',
      { path: '/v1/chatbots/5/audio' },
      caller(),
    );
    expect(textOf(audio)).toContain("which the admin tools don't show");
    expect(textOf(audio)).not.toContain('ID3');
  });

  it('finds and describes actions, with the body’s fields resolved', async () => {
    const { service } = build();
    const areas = textOf(
      await service.call('find_admin_actions', {}, caller()),
    );
    expect(areas).toContain('Chatbots (4)');
    const found = textOf(
      await service.call('find_admin_actions', { query: 'chatbot' }, caller()),
    );
    expect(found).toContain('POST /v1/chatbots — Create a chatbot [Chatbots]');
    expect(found).toContain('(needs a key that can make changes)');

    const described = textOf(
      await service.call(
        'describe_admin_action',
        { method: 'PATCH', path: '/v1/users/{id}' },
        caller(true),
      ),
    );
    expect(described).toContain('Can this key call it: yes, with admin_change');
    expect(described).toContain('Full name');
    expect(described).toContain('ACTIVE');
    // A schema that refers to itself stops instead of looping.
    expect(described).toContain('object (UpdateUserDto)');

    const denied = textOf(
      await service.call(
        'describe_admin_action',
        { method: 'POST', path: '/v1/auth/impersonate' },
        caller(true),
      ),
    );
    expect(denied).toContain('Can this key call it: no.');
  });
});

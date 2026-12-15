import * as http from 'http';
import type { AddressInfo } from 'net';
import { AllyMcpLoopbackClient } from '../service/ally-mcp-loopback.client';

describe('AllyMcpLoopbackClient', () => {
  let server: http.Server;
  let seen: {
    method?: string;
    url?: string;
    headers: http.IncomingHttpHeaders;
    body: string;
  }[];
  let port: number;

  beforeAll(async () => {
    seen = [];
    server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        seen.push({
          method: req.method,
          url: req.url,
          headers: req.headers,
          body,
        });
        if (req.url?.startsWith('/api/v1/big')) {
          res.writeHead(200, { 'content-type': 'text/plain' });
          res.end('y'.repeat(50_000));
          return;
        }
        res.writeHead(req.method === 'POST' ? 201 : 200, {
          'content-type': 'application/json',
        });
        res.end(JSON.stringify({ echoed: body || null }));
      });
    });
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    port = (server.address() as AddressInfo).port;
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  const client = () => new AllyMcpLoopbackClient({ port } as never);

  it('calls this server as the key owner, with the token and the JSON body', async () => {
    const response = await client().request({
      method: 'POST',
      path: '/api/v1/chatbots?x=1',
      token: 'tok',
      body: { name: 'Intake' },
    });
    expect(response.status).toBe(201);
    expect(JSON.parse(response.body.toString())).toEqual({
      echoed: '{"name":"Intake"}',
    });
    const last = seen[seen.length - 1];
    expect(last).toMatchObject({ method: 'POST', url: '/api/v1/chatbots?x=1' });
    expect(last.headers.authorization).toBe('Bearer tok');
    expect(last.headers['content-type']).toBe('application/json');
    expect(last.headers['user-agent']).toBe('ally-mcp-admin');
  });

  it('sends no body on a read', async () => {
    await client().request({
      method: 'GET',
      path: '/api/v1/users/me',
      token: 't',
    });
    const last = seen[seen.length - 1];
    expect(last.body).toBe('');
    expect(last.headers['content-type']).toBeUndefined();
  });

  it('stops reading a huge answer and marks it cut', async () => {
    const small = client();
    small.maxResponseBytes = 1000;
    const response = await small.request({
      method: 'GET',
      path: '/api/v1/big',
      token: 't',
    });
    expect(response.cut).toBe(true);
    expect(response.body.length).toBe(1000);
  });
});

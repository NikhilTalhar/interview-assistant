const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { ToolRegistry } = require('../dist/core/ToolRegistry');
const { McpManager, buildMcpToolName, parseJsonRpcResponse } = require('../dist/mcp/McpManager');

function startMockMcpServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => { body += chunk; });
      req.on('end', () => {
        const rpc = JSON.parse(body);
        res.setHeader('Content-Type', 'application/json');

        if (rpc.method === 'initialize') {
          res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, result: { protocolVersion: '2024-11-05' } }));
          return;
        }
        if (rpc.method === 'tools/list') {
          res.end(JSON.stringify({
            jsonrpc: '2.0',
            id: rpc.id,
            result: {
              tools: [
                {
                  name: 'search_issues',
                  description: 'Search Jira issues',
                  inputSchema: {
                    type: 'object',
                    properties: { jql: { type: 'string', description: 'JQL query' } },
                    required: ['jql'],
                  },
                },
              ],
            },
          }));
          return;
        }
        if (rpc.method === 'tools/call') {
          const auth = req.headers['authorization'] || '';
          res.end(JSON.stringify({
            jsonrpc: '2.0',
            id: rpc.id,
            result: {
              content: [{ type: 'text', text: `Issues for ${rpc.params.arguments.jql} (auth:${auth})` }],
            },
          }));
          return;
        }
        res.statusCode = 404;
        res.end('{}');
      });
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}/mcp` });
    });
  });
}

describe('McpManager (Agnostic MCP Client)', () => {
  it('parses standard JSON and SSE data: responses', () => {
    assert.deepEqual(parseJsonRpcResponse('{"jsonrpc":"2.0","id":1,"result":{"ok":true}}').result, { ok: true });
    assert.deepEqual(
      parseJsonRpcResponse('event: message\ndata: {"jsonrpc":"2.0","id":2,"result":{"ok":"sse"}}\n').result,
      { ok: 'sse' }
    );
    assert.equal(buildMcpToolName('Jira Cloud', 'search.issues'), 'mcp_jira_cloud__search_issues');
  });

  it('connects to any HTTP MCP server, syncs tools into ToolRegistry, executes, and disconnects cleanly', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ia-mcp-test-'));
    const storePath = path.join(dir, 'mcp.json');
    const registry = new ToolRegistry();
    const manager = new McpManager(storePath, registry);

    const { server, url } = await startMockMcpServer();
    try {
      const connected = await manager.connectServer({
        name: 'Jira',
        url,
        authHeader: 'secret-token-123',
      });

      assert.equal(connected.name, 'Jira');
      assert.equal(connected.authHeader, '••••••••');
      assert.equal(connected.tools.length, 1);
      assert.equal(registry.has('mcp_jira__search_issues'), true);

      const output = await registry.execute('mcp_jira__search_issues', { jql: 'project=AI' });
      assert.ok(output.includes('Issues for project=AI'));
      assert.ok(output.includes('Bearer secret-token-123'));

      // Disconnect removes tools cleanly
      assert.equal(manager.disconnectServer(connected.id), true);
      assert.equal(registry.has('mcp_jira__search_issues'), false);

      // Delete removes server from disk
      assert.equal(manager.deleteServer(connected.id), true);
      assert.equal(manager.listServers().length, 0);
    } finally {
      server.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

import * as http from 'node:http';

const PORT = 4010;

function sendJson(res, payload) {
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify(payload));
}

function sse(res, chunks) {
  res.writeHead(200, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache',
    connection: 'keep-alive',
  });
  for (const chunk of chunks) res.write(`data: ${JSON.stringify(chunk)}\n\n`);
  res.write('data: [DONE]\n\n');
  res.end();
}

// Mock OpenAI upstream: logs every received body (so masking can be verified)
// and can answer as JSON, streamed content, or streamed tool calls.
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', () => {
    console.log(JSON.stringify({ path: req.url, body: body.slice(0, 4000) }));
    let parsed = {};
    try {
      parsed = JSON.parse(body || '{}');
    } catch {
      parsed = {};
    }
    const wantsTools = Array.isArray(parsed.tools) && parsed.tools.length > 0;
    const id = 'chatcmpl-mock';

    if (parsed.stream) {
      const base = { id, object: 'chat.completion.chunk', model: 'mock-gpt' };
      if (wantsTools) {
        sse(res, [
          {
            ...base,
            choices: [
              {
                index: 0,
                delta: {
                  role: 'assistant',
                  tool_calls: [
                    {
                      index: 0,
                      id: 'call_1',
                      type: 'function',
                      function: {
                        name: 'lookup_contact',
                        arguments: '{"email":"max@example.com",',
                      },
                    },
                  ],
                },
                finish_reason: null,
              },
            ],
          },
          {
            ...base,
            choices: [
              {
                index: 0,
                delta: { tool_calls: [{ index: 0, function: { arguments: '"name":"Anna Müller"}' } }] },
                finish_reason: 'tool_calls',
              },
            ],
          },
        ]);
      } else {
        sse(res, [
          {
            ...base,
            choices: [
              {
                index: 0,
                delta: { role: 'assistant', content: 'Kontakt: max@example.com, ' },
                finish_reason: null,
              },
            ],
          },
          {
            ...base,
            choices: [{ index: 0, delta: { content: 'Anna Müller.' }, finish_reason: 'stop' }],
          },
        ]);
      }
      return;
    }

    sendJson(res, {
      id,
      object: 'chat.completion',
      model: 'mock-gpt',
      choices: [
        {
          index: 0,
          message: { role: 'assistant', content: 'Echo: max@example.com / Anna Müller.' },
          finish_reason: 'stop',
        },
      ],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    });
  });
});

server.listen(PORT, '127.0.0.1', () => console.log(`mock upstream on ${PORT}`));

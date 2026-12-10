import { copilotHookConfig, hookCommand } from '../../vs-plugin/src/hook/config';

describe('Copilot hook configuration', () => {
  test('uses the preToolUse command schema and quotes both paths', () => {
    const config = copilotHookConfig('/usr/bin/node', '/opt/My Ext/hook/pg-hook.mjs');

    expect(config).toEqual({
      version: 1,
      hooks: {
        preToolUse: [
          {
            type: 'command',
            command: '"/usr/bin/node" "/opt/My Ext/hook/pg-hook.mjs"',
            timeoutSec: 10,
          },
        ],
      },
    });
    expect(hookCommand('node', 'hook.mjs')).toBe('"node" "hook.mjs"');
  });
});

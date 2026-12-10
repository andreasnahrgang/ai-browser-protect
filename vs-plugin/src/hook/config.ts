/**
 * Copilot hook configuration written by the consent installer.
 *
 * Pure: the installer only asks for confirmation and writes this object, so
 * the schema (version/hooks/preToolUse) is testable without an editor.
 */
export interface CopilotCommandHook {
  type: 'command';
  command: string;
  timeoutSec: number;
}

export interface CopilotHookConfig {
  version: 1;
  hooks: { preToolUse: CopilotCommandHook[] };
}

/** Quote both paths: the hook `command` is a shell string, paths may contain spaces. */
export function hookCommand(nodePath: string, hookPath: string): string {
  return [nodePath, hookPath].map((value) => `"${value}"`).join(' ');
}

/**
 * `timeoutSec` is the platform timeout, which fails open. It stays above the
 * wrapper's own budget so the wrapper's deny (fail closed) wins first.
 */
export function copilotHookConfig(
  nodePath: string,
  hookPath: string,
  timeoutSec = 10
): CopilotHookConfig {
  return {
    version: 1,
    hooks: {
      preToolUse: [{ type: 'command', command: hookCommand(nodePath, hookPath), timeoutSec }],
    },
  };
}

/**
 * The one settings save path the page models share.
 *
 * Both page models persist a patch, map the record the save read back into
 * their store, publish a failure to the page banner and run a surface-specific
 * post-step. Those four rules used to be copied per page and had already
 * drifted, so they live here once; a page supplies only where the record goes,
 * where the error is shown, and what to do after a successful write.
 */

import type { TaggedLogger } from '../logging';
import type { StatusRead } from '../protocol/status-read';
import { nerModelChoicePatch } from '../protocol/ner-catalog';
import type { Settings } from '../protocol/settings-types';
import { saveSettingsAndReload, type SettingsSaveResult } from './storage';

export interface PageSettingsWriterDeps {
  logger: TaggedLogger;
  /** Publish the record the save read back. */
  apply(settings: Settings): void;
  /** `null` clears the banner; an error publishes it. */
  setSaveError(error: string | null): void;
  /** Surface-specific work after a write landed (e.g. counter refresh). */
  afterSave?(): Promise<void>;
}

/**
 * Save a settings patch and publish its outcome.
 *
 * {@link save} leaves the failure to the caller, for mutations that return it
 * as a `StatusRead`; {@link commit} routes it to the page banner and runs the
 * post-save hook, for setters that report through the banner.
 */
export class PageSettingsWriter {
  constructor(private readonly deps: PageSettingsWriterDeps) {}

  async save(patch: Partial<Settings>): Promise<SettingsSaveResult> {
    const result = await saveSettingsAndReload(patch);
    if (!result.ok) {
      this.deps.logger.error('settings save failed:', result.error);
      return result;
    }
    this.deps.apply(result.value);
    return result;
  }

  async commit(patch: Partial<Settings>): Promise<StatusRead<void>> {
    const result = await this.save(patch);
    this.deps.setSaveError(result.ok ? null : result.error);
    if (!result.ok) return result;
    await this.deps.afterSave?.();
    return { ok: true, value: undefined };
  }

  /**
   * Save a model-picker value, then let the page reload the runtime model.
   * The parse → patch → save outline is the same on both pages; only the
   * reload differs, so a picker change cannot act on a failed save on one page
   * and not the other.
   */
  async commitNerModelChoice(
    value: string,
    reloadModel: () => Promise<void>,
  ): Promise<StatusRead<void>> {
    const result = await this.commit(nerModelChoicePatch(value));
    if (!result.ok) return result;
    await reloadModel();
    return result;
  }
}

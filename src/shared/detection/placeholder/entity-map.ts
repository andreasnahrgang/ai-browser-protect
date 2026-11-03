import type { PiiSpan } from '../../protocol/message-types';
import { isEntityType, type EntityType } from '../../protocol/entity-types';
import { PLACEHOLDER_PATTERN } from '../../protocol/constants';
import type { ReplacementPairs } from '../../persistence/conversation-records';
import { allocateReplacement, commitAllocation } from '../../persistence/identity-vault';

/**
 * Bidirectional mapping between original PII values and the replacement
 * emitted for them — a typed placeholder or a synthetic value. Manages
 * replacement numbering per entity type and serializes to the pairs shape
 * persisted in chrome.storage.
 */
export class EntityMap {
  /** emitted replacement → original value */
  private replacementToOriginal: Map<string, string> = new Map();
  /** original value → emitted replacement */
  private originalToReplacement: Map<string, string> = new Map();
  /** Last allocated index per entity type (absent/0 = none yet). Shared
   *  semantics with the identity vault so numbering stays consistent. */
  private counters: Partial<Record<EntityType, number>> = {};

  /** Create an EntityMap, optionally restoring from stored pairs. */
  constructor(stored?: ReplacementPairs) {
    // Non-global derivation of the canonical shape: `.exec` on a global
    // regex is stateful, and this runs once per restored key.
    const phParse = new RegExp(PLACEHOLDER_PATTERN);
    if (stored) {
      for (const [replacement, original] of Object.entries(stored)) {
        this.replacementToOriginal.set(replacement, original);
        this.originalToReplacement.set(original, replacement);
        // Reconstruct counters from existing placeholders
        const match = phParse.exec(replacement);
        if (match && isEntityType(match[1])) {
          const type = match[1];
          const idx = parseInt(match[2], 10);
          if (idx > (this.counters[type] ?? 0)) {
            this.counters[type] = idx;
          }
        }
      }
    }
  }

  /**
   * Add a PII span to the map. Returns the assigned placeholder.
   * If the same original text was already mapped, returns the existing placeholder.
   */
  add(span: PiiSpan): string {
    const existing = this.originalToReplacement.get(span.text);
    if (existing) {
      return existing;
    }

    const type = span.entity_type;
    const allocation = allocateReplacement(this.counters, type, 'placeholder');
    commitAllocation(this.counters, type, allocation);

    const ph = allocation.placeholder;
    this.replacementToOriginal.set(ph, span.text);
    this.originalToReplacement.set(span.text, ph);
    return ph;
  }

  /** Snapshot of per-type counters so a preview can mirror the numbering
   *  the next `add` calls will produce. */
  countersSnapshot(): Partial<Record<EntityType, number>> {
    return { ...this.counters };
  }

  /** Get the original value for an emitted replacement (placeholder or
   *  synthetic). */
  getOriginal(replacement: string): string | undefined {
    return this.replacementToOriginal.get(replacement);
  }

  /**
   * Add an externally-chosen replacement string for an original value
   * without consulting the per-type counter. This is the path used when
   * the vault has already decided the replacement (placeholder OR
   * synthetic), so the per-conversation EntityMap should mirror the vault
   * choice instead of generating its own placeholder.
   *
   * If `original` already has a mapping, it is replaced with the new one.
   * The previous reverse entry is removed to keep both directions
   * consistent.
   */
  addExternal(replacement: string, original: string): void {
    const previous = this.originalToReplacement.get(original);
    if (previous && previous !== replacement) {
      this.replacementToOriginal.delete(previous);
    }
    this.replacementToOriginal.set(replacement, original);
    this.originalToReplacement.set(original, replacement);
  }

  /** Get all emitted replacement → original mappings. */
  entries(): Array<[string, string]> {
    return Array.from(this.replacementToOriginal.entries());
  }

  /** Number of mapped entities. */
  get size(): number {
    return this.replacementToOriginal.size;
  }

  /** Serialize to the stored pairs shape. */
  toStored(): ReplacementPairs {
    const obj: ReplacementPairs = {};
    for (const [replacement, original] of this.replacementToOriginal) {
      obj[replacement] = original;
    }
    return obj;
  }
}

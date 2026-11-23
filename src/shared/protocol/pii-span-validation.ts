/**
 * Shape validation for `PiiSpan` values crossing a trust boundary.
 *
 * Runtime messages (`message-validation.ts`) and the offscreen WASM bridge
 * both validate spans. One predicate owns the field rules so a span the
 * producer accepted cannot be rejected by a consumer over the same fields;
 * each caller adds only what it alone knows, such as the input's byte length.
 */
import { isEntityType } from './entity-types';
import { isDetectionSource } from './message-types';
import { isNonNegativeInteger, isRecord } from './primitive-guards';

function isUnitScore(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
}

/** A 200-character rule template can grow through capture expansion; the
 * bridge still refuses anything a rule could not plausibly produce. */
const MAX_SPAN_REPLACEMENT_LENGTH = 1000;

function offsetsProblem(start: unknown, end: unknown): string | null {
  if (!isNonNegativeInteger(start)) {
    return `start is not a non-negative integer (${JSON.stringify(start)})`;
  }
  if (!isNonNegativeInteger(end)) {
    return `end is not a non-negative integer (${JSON.stringify(end)})`;
  }
  if (start >= end) return `offsets are not ordered (start ${start} >= end ${end})`;
  return null;
}

/**
 * Describe how a raw value fails the `PiiSpan` contract, or null when every
 * field rule holds.
 *
 * Offsets are UTF-8 byte offsets. Bounding `end` against the input is left to
 * the caller: only it holds the text the offsets refer to.
 */
export function describePiiSpanProblem(span: unknown): string | null {
  if (!isRecord(span)) return 'span is not an object';
  const { start, end, entity_type, score, text, source, inCodeBlock, nerRawLabel, replacement } =
    span;
  const { display_label, severity } = span;

  const offsets = offsetsProblem(start, end);
  if (offsets) return offsets;
  if (!isEntityType(entity_type)) {
    return `unknown entity_type (${JSON.stringify(entity_type)})`;
  }
  if (!isUnitScore(score)) {
    return `score is not a finite number in [0, 1] (${JSON.stringify(score)})`;
  }
  if (typeof text !== 'string') return 'text is not a string';
  if (!isDetectionSource(source)) {
    return `unknown source (${JSON.stringify(source)})`;
  }
  if (inCodeBlock !== undefined && typeof inCodeBlock !== 'boolean') {
    return 'inCodeBlock is present but not a boolean';
  }
  if (nerRawLabel !== undefined && typeof nerRawLabel !== 'string') {
    return 'nerRawLabel is present but not a string';
  }
  if (
    replacement !== undefined &&
    (typeof replacement !== 'string' || replacement.length > MAX_SPAN_REPLACEMENT_LENGTH)
  ) {
    return `replacement is present but not a string of at most ${MAX_SPAN_REPLACEMENT_LENGTH} characters`;
  }
  if (
    display_label !== undefined &&
    (typeof display_label !== 'string' || display_label.length > 80)
  ) {
    return 'display_label is present but not a string of at most 80 characters';
  }
  if (severity !== undefined && !['high', 'medium', 'low'].includes(severity as string)) {
    return 'severity is present but not high, medium, or low';
  }
  return null;
}

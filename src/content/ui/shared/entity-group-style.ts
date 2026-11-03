/**
 * Privacy Guardrail — Entity group styling
 *
 * Entity types are styled by the group they belong to, never by the type
 * itself. This module owns that translation for every surface: the highlight
 * and pill class names consumed by `palette.css`, and the inline reveal colours
 * used by the de-anonymization banner (whose spans live outside its shadow
 * root and therefore cannot read CSS variables).
 *
 * Adding an entity type to `entity-types.ts` and its group to `ENTITY_GROUP`
 * is enough for it to pick up styling everywhere.
 */
import { groupForEntity } from '../../../shared/detection/category-groups';
import {
  isEntityType,
  type EntityType,
  type GroupName,
} from '../../../shared/protocol/entity-types';

/** CSS suffix for a group; matches the `--color-group-<key>-*` token names. */
export type EntityGroupStyleKey =
  | 'identity'
  | 'contact'
  | 'financial'
  | 'network'
  | 'location'
  | 'password'
  | 'organization'
  | 'low-signal'
  | 'company-secrets';

const GROUP_STYLE_KEYS: Readonly<Record<GroupName, EntityGroupStyleKey>> = {
  Identity: 'identity',
  Contact: 'contact',
  Financial: 'financial',
  Network: 'network',
  Location: 'location',
  Password: 'password',
  Organization: 'organization',
  'Low-signal': 'low-signal',
  'Company Secrets': 'company-secrets',
};

/** Used only if the group taxonomy stops covering an entity type. */
const FALLBACK_STYLE_KEY: EntityGroupStyleKey = 'low-signal';

export function entityGroupStyleKey(entityType: EntityType): EntityGroupStyleKey {
  const group = groupForEntity(entityType);
  return group === null ? FALLBACK_STYLE_KEY : GROUP_STYLE_KEYS[group];
}

export function highlightClass(entityType: EntityType): string {
  return `pg-highlight-group-${entityGroupStyleKey(entityType)}`;
}

export function pillClass(entityType: EntityType): string {
  return `pg-pill-group-${entityGroupStyleKey(entityType)}`;
}

export interface RevealColors {
  background: string;
  color: string;
}

/**
 * Inline colours for a revealed span, keyed by the group it belongs to.
 * Closely related to the `--color-group-*` tokens, but saturated: reveal spans
 * render originals on top of page text, so they need more contrast than the
 * pastel highlight palette.
 */
export const REVEAL_COLORS_BY_GROUP: Readonly<Record<GroupName, RevealColors>> = {
  Identity: { background: 'rgba(153, 27, 27, 0.85)', color: '#fef2f2' },
  Contact: { background: 'rgba(30, 64, 175, 0.85)', color: '#eff6ff' },
  Financial: { background: 'rgba(107, 33, 168, 0.85)', color: '#f5f3ff' },
  Network: { background: 'rgba(17, 94, 89, 0.85)', color: '#f0fdfa' },
  Location: { background: 'rgba(22, 101, 52, 0.85)', color: '#f0fdf4' },
  Password: { background: 'rgba(159, 18, 57, 0.88)', color: '#fff1f2' },
  Organization: { background: 'rgba(154, 52, 18, 0.88)', color: '#fff7ed' },
  'Low-signal': { background: 'rgba(55, 48, 163, 0.85)', color: '#eef2ff' },
  'Company Secrets': { background: 'rgba(120, 53, 15, 0.9)', color: '#fffbeb' },
};

export const DEFAULT_REVEAL_COLORS: RevealColors = {
  background: 'rgba(71, 85, 105, 0.88)',
  color: '#f8fafc',
};

/**
 * Resolve reveal colours from a placeholder's lowercased entity type (the
 * `ResolverMatch.styleKey` value). Unknown types keep the neutral fallback.
 */
export function revealColorsForEntityType(entityTypeKey: string): RevealColors {
  const candidate = entityTypeKey.toUpperCase();
  if (!isEntityType(candidate)) return DEFAULT_REVEAL_COLORS;
  const group = groupForEntity(candidate);
  return group === null ? DEFAULT_REVEAL_COLORS : REVEAL_COLORS_BY_GROUP[group];
}

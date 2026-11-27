import type { DetectionOptions, NerModelKey, Settings } from '../../shared/message-types';
import { runtimeNerModelKey } from '../../shared/constants';

export function currentDetectionConfig(settings: Settings | null, nerModel: NerModelKey): DetectionOptions {
  const provider = settings?.nerProvider ?? 'transformers';
  return { ner_provider: provider, ner_model: runtimeNerModelKey(nerModel) };
}

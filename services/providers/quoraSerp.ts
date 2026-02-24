
import { Provider } from './interfaces';
import { Signal, ProviderType, HarvestOptions } from '../../types';
import { normalizeSignal } from '../../utils/signalNormalizer';
import { resolveCategoryContext, normalizeAnchorTerms } from '../categoryContext';
import { executeSerpHarvest } from '../queryPlanner';
import { computeStableSignalId } from '../../utils/signalId';

export class QuoraSerpProvider implements Provider {
  name = 'QUORA';

  async harvest(options: HarvestOptions): Promise<Signal[]> {
    const categoryId = options.category;
    const ctx = resolveCategoryContext(categoryId);
    const anchors = normalizeAnchorTerms(ctx.anchors);
    const keywordsUsed = [ctx.categoryLabel, ...anchors];

    return executeSerpHarvest(options, ProviderType.QUORA, (item, query) => {
      if (!item.url || !item.url.includes('quora.com')) return null;

      const id = computeStableSignalId('quora', item.url);

      return normalizeSignal({
        id,
        url: item.url,
        title: item.title || 'Quora Question',
        snippet: item.description || '',
        source: 'QUORA',
        platform: ProviderType.QUORA,
        queryUsed: query,
        keywordsUsed
      }, {
        categoryId,
        categoryName: ctx.categoryLabel,
        queryUsed: query,
        keywordsUsed,
        platform: ProviderType.QUORA
      });
    });
  }
}


import { Provider } from './interfaces';
import { Signal, ProviderType, HarvestOptions } from '../../types';
import { normalizeSignal } from '../../utils/signalNormalizer';
import { resolveCategoryContext, normalizeAnchorTerms } from '../categoryContext';
import { executeSerpHarvest } from '../queryPlanner';
import { computeStableSignalId } from '../../utils/signalId';

export class InstagramSerpProvider implements Provider {
  name = 'INSTAGRAM';

  async harvest(options: HarvestOptions): Promise<Signal[]> {
    const categoryId = options.category;
    const ctx = resolveCategoryContext(categoryId);
    const anchors = normalizeAnchorTerms(ctx.anchors);
    const keywordsUsed = [ctx.categoryLabel, ...anchors];

    return executeSerpHarvest(options, ProviderType.INSTAGRAM, (item, query) => {
      if (!item.url || !item.url.includes('instagram.com')) return null;

      const id = computeStableSignalId('ig', item.url);

      return normalizeSignal({
        id,
        url: item.url,
        title: item.title || 'Instagram Post',
        snippet: item.description || '',
        source: 'INSTAGRAM',
        platform: ProviderType.INSTAGRAM,
        queryUsed: query,
        keywordsUsed
      }, {
        categoryId,
        categoryName: ctx.categoryLabel,
        queryUsed: query,
        keywordsUsed,
        platform: ProviderType.INSTAGRAM
      });
    });
  }
}

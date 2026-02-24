
import { Provider } from './interfaces';
import { Signal, ProviderType, HarvestOptions } from '../../types';
import { normalizeSignal } from '../../utils/signalNormalizer';
import { resolveCategoryContext, normalizeAnchorTerms } from '../categoryContext';
import { executeSerpHarvest } from '../queryPlanner';
import { computeStableSignalId } from '../../utils/signalId';

export class RedditSerpProvider implements Provider {
  name = 'REDDIT';

  async harvest(options: HarvestOptions): Promise<Signal[]> {
    const categoryId = options.category;
    const ctx = resolveCategoryContext(categoryId);
    const anchors = normalizeAnchorTerms(ctx.anchors);
    const keywordsUsed = [ctx.categoryLabel, ...anchors];

    return executeSerpHarvest(options, ProviderType.REDDIT, (item, query) => {
      if (!item.url || !item.url.includes('reddit.com')) return null;

      const id = computeStableSignalId('reddit', item.url);

      return normalizeSignal({
        id,
        url: item.url,
        title: item.title || 'Reddit Discussion',
        snippet: item.description || '',
        source: 'REDDIT',
        platform: ProviderType.REDDIT,
        queryUsed: query,
        keywordsUsed
      }, {
        categoryId,
        categoryName: ctx.categoryLabel,
        queryUsed: query,
        keywordsUsed,
        platform: ProviderType.REDDIT
      });
    });
  }
}

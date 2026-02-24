
import { Provider } from './interfaces';
import { Signal, ProviderType, HarvestOptions } from '../../types';
import { normalizeSignal } from '../../utils/signalNormalizer';
import { resolveCategoryContext, normalizeAnchorTerms } from '../categoryContext';
import { executeSerpHarvest } from '../queryPlanner';
import { computeStableSignalId } from '../../utils/signalId';

export class GoogleSerpProvider implements Provider {
  name = 'GOOGLE_SERP';

  async harvest(options: HarvestOptions): Promise<Signal[]> {
    const categoryId = options.category;
    const ctx = resolveCategoryContext(categoryId);
    const anchors = normalizeAnchorTerms(ctx.anchors); 
    const keywordsUsed = [ctx.categoryLabel, ...anchors];

    return executeSerpHarvest(options, ProviderType.GOOGLE_SERP, (item, query) => {
      // Deterministic ID based on URL
      const id = item.url 
        ? computeStableSignalId('gserp', item.url)
        : `gserp_rnd_${Math.random()}`; // Fallback only if no URL

      return normalizeSignal({
        id,
        url: item.url,
        title: item.title || 'Untitled Result',
        snippet: item.description || '',
        source: 'GOOGLE_SERP',
        platform: ProviderType.GOOGLE_SERP,
        queryUsed: query,
        keywordsUsed
      }, {
        categoryId,
        categoryName: ctx.categoryLabel,
        queryUsed: query,
        keywordsUsed,
        platform: ProviderType.GOOGLE_SERP
      });
    });
  }
}

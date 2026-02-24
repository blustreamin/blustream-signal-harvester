
import { Provider } from './interfaces';
import { Signal, ProviderType, HarvestOptions } from '../../types';
import { normalizeSignal } from '../../utils/signalNormalizer';
import { resolveCategoryContext, normalizeAnchorTerms } from '../categoryContext';
import { executeSerpHarvest } from '../queryPlanner';

export class FlipkartSerpProvider implements Provider {
  name = 'FLIPKART';

  async harvest(options: HarvestOptions): Promise<Signal[]> {
    const categoryId = options.category;
    const ctx = resolveCategoryContext(categoryId);
    const anchors = normalizeAnchorTerms(ctx.anchors);
    const keywordsUsed = [ctx.categoryLabel, ...anchors];

    return executeSerpHarvest(options, ProviderType.FLIPKART, (item, query) => {
      if (!item.url || !item.url.includes('flipkart.com')) return null;

      const url = item.url || '';
      let itemId = 'unknown';
      
      const idMatch = url.match(/(itm[a-z0-9]+)/i);
      if (idMatch) {
        itemId = idMatch[1];
      }

      const id = itemId !== 'unknown' ? `fk_${itemId}` : `fk_${item.rank_absolute || Math.random()}`;

      return normalizeSignal({
        id,
        url: url,
        title: item.title || 'Flipkart Product',
        snippet: item.description || '',
        source: 'FLIPKART',
        platform: ProviderType.FLIPKART,
        queryUsed: query,
        keywordsUsed
      }, {
        categoryId,
        categoryName: ctx.categoryLabel,
        queryUsed: query,
        keywordsUsed,
        platform: ProviderType.FLIPKART
      });
    });
  }
}

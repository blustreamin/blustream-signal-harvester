
import { Provider } from './interfaces';
import { Signal, ProviderType, HarvestOptions } from '../../types';
import { normalizeSignal } from '../../utils/signalNormalizer';
import { resolveCategoryContext, normalizeAnchorTerms } from '../categoryContext';
import { executeSerpHarvest } from '../queryPlanner';

export class AmazonInSerpProvider implements Provider {
  name = 'AMAZON';

  async harvest(options: HarvestOptions): Promise<Signal[]> {
    const categoryId = options.category;
    const ctx = resolveCategoryContext(categoryId);
    const anchors = normalizeAnchorTerms(ctx.anchors);
    const keywordsUsed = [ctx.categoryLabel, ...anchors];

    return executeSerpHarvest(options, ProviderType.AMAZON, (item, query) => {
      if (!item.url || !item.url.includes('amazon.in')) return null;

      const url = item.url || '';
      let asin = 'unknown';
      const asinMatch = url.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/);
      if (asinMatch) {
        asin = asinMatch[1];
      }

      const id = asin !== 'unknown' ? `amz_${asin}` : `amz_${item.rank_absolute || Math.random()}`;

      return normalizeSignal({
        id,
        url: url,
        title: item.title || 'Amazon Product',
        snippet: item.description || '',
        source: 'AMAZON',
        platform: ProviderType.AMAZON,
        queryUsed: query,
        keywordsUsed
      }, {
        categoryId,
        categoryName: ctx.categoryLabel,
        queryUsed: query,
        keywordsUsed,
        platform: ProviderType.AMAZON
      });
    });
  }
}

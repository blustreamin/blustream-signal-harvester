
import { Provider } from './interfaces';
import { Signal, ProviderType, HarvestOptions } from '../../types';
import { normalizeSignal } from '../../utils/signalNormalizer';
import { resolveCategoryContext, normalizeAnchorTerms } from '../categoryContext';
import { executeSerpHarvest } from '../queryPlanner';

export class TwitterSerpProvider implements Provider {
  name = 'TWITTER';

  async harvest(options: HarvestOptions): Promise<Signal[]> {
    const categoryId = options.category;
    const ctx = resolveCategoryContext(categoryId);
    const anchors = normalizeAnchorTerms(ctx.anchors);
    const keywordsUsed = [ctx.categoryLabel, ...anchors];

    return executeSerpHarvest(options, ProviderType.TWITTER, (item, query) => {
      const url = item.url || '';
      const match = url.match(/https?:\/\/(?:www\.)?(?:twitter\.com|x\.com)\/([^\/]+)\/status\/(\d+)/);
      
      if (!match) return null;
      if (url.includes('/i/') || url.includes('/intent/') || url.includes('/hashtag/')) return null;

      const handle = match[1];
      const tweetId = match[2];
      const canonicalUrl = `https://x.com/${handle}/status/${tweetId}`;

      return normalizeSignal({
        id: `tw_${tweetId}`,
        url: canonicalUrl,
        title: item.title || `Tweet by @${handle}`,
        snippet: item.description || item.snippet || '',
        source: 'TWITTER',
        platform: ProviderType.TWITTER,
        queryUsed: query,
        keywordsUsed
      }, {
        categoryId,
        categoryName: ctx.categoryLabel,
        queryUsed: query,
        keywordsUsed,
        platform: ProviderType.TWITTER
      });
    });
  }
}

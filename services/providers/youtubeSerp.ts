
import { Provider } from './interfaces';
import { Signal, ProviderType, HarvestOptions } from '../../types';
import { normalizeSignal } from '../../utils/signalNormalizer';
import { resolveCategoryContext, normalizeAnchorTerms } from '../categoryContext';
import { executeSerpHarvest } from '../queryPlanner';

export class YoutubeSerpProvider implements Provider {
  name = 'YOUTUBE';

  async harvest(options: HarvestOptions): Promise<Signal[]> {
    const categoryId = options.category;
    const ctx = resolveCategoryContext(categoryId);
    const anchors = normalizeAnchorTerms(ctx.anchors);
    const keywordsUsed = [ctx.categoryLabel, ...anchors];

    return executeSerpHarvest(options, ProviderType.YOUTUBE, (item, query) => {
      const url = item.url || '';
      let videoId: string | null = null;

      try {
        const urlObj = new URL(url);
        if (urlObj.hostname.includes('youtube.com') && urlObj.pathname === '/watch') {
          videoId = urlObj.searchParams.get('v');
        } else if (urlObj.hostname === 'youtu.be') {
          videoId = urlObj.pathname.substring(1);
        }
      } catch (e) {
        return null;
      }

      if (!videoId) return null;
      if (url.includes('/channel/') || url.includes('/c/') || url.includes('/playlist') || url.includes('/shorts/')) {
        return null;
      }

      const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;

      return normalizeSignal({
        id: `yt_${videoId}`,
        url: canonicalUrl,
        title: item.title || `YouTube Video: ${videoId}`,
        snippet: item.description || item.snippet || '',
        source: 'YOUTUBE',
        platform: ProviderType.YOUTUBE,
        queryUsed: query,
        keywordsUsed
      }, {
        categoryId,
        categoryName: ctx.categoryLabel,
        queryUsed: query,
        keywordsUsed,
        platform: ProviderType.YOUTUBE
      });
    });
  }
}

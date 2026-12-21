import type { Core } from '@strapi/strapi';
import fetch from 'node-fetch';
import * as cheerio from 'cheerio';
import { isBlockedUrlError, safeFetch } from '../utils/safeFetch';

// JW Player media IDs are always exactly 8 case-sensitive alphanumeric characters,
// e.g. "GaM2a2OD" — a shape no real domain or URL can have, so it's an unambiguous
// signal that the input is a bare media ID rather than a URL.
const JW_PLAYER_MEDIA_ID_PATTERN = /^[A-Za-z0-9]{8}$/;

// Matches JW Player manifest URLs like https://cdn.jwplayer.com/manifests/GaM2a2OD.m3u8
const JW_PLAYER_MANIFEST_PATTERN = /cdn\.jwplayer\.com\/manifests\/([A-Za-z0-9]{8})\.m3u8/;

const buildJwPlayerManifestUrl = (mediaId: string) =>
  `https://cdn.jwplayer.com/manifests/${mediaId}.m3u8`;

const KQED_VIDEO_API = 'https://mobile.api.kqed.org/videos/vertical';

interface KqedVerticalVideoResponse {
  verticalVideo?: {
    mediaId?: string;
    showTitle?: string;
    episodeTitle?: string;
    episodeUrl?: string;
    episodeDescription?: string;
    thumbnails?: Array<{ url: string; status: string; type: 'video' | 'static' }>;
  };
}

// Matches KQED radio segment share URLs like
// https://www.kqed.org/radio/search/lWvcrv48CHjSuuCSMhWA_fresh-air_1777428000000_1777430820000
const KQED_SEGMENT_URL_PATTERN = /kqed\.org\/radio\/search\/([^/?#]+)/;

const KQED_SEGMENT_API = 'https://mobile.api.kqed.org/chat/segments';

interface KqedSegmentResponse {
  segment?: {
    showTitle?: string;
    showImageUrl?: string;
    shareUrl?: string;
    episodeTitle?: string;
    segmentScheduleStart?: number;
    summaryTitle?: string;
    summaryBullets?: string[];
  };
}

const service = ({ strapi }: { strapi: Core.Strapi }) => ({
  getWelcomeMessage() {
    return 'Welcome to Strapi 🚀';
  },
  async getKqedVideoMetadata(url: string, mediaId: string) {
    try {
      const response = await fetch(`${KQED_VIDEO_API}/${encodeURIComponent(mediaId)}`);
      if (!response.ok) {
        throw new Error(`Failed to fetch KQED video metadata: ${response.statusText}`);
      }
      const data = (await response.json()) as KqedVerticalVideoResponse;
      const video = data.verticalVideo;

      if (!video) {
        throw new Error('KQED video API returned no video data');
      }

      const image = video.thumbnails?.find((t) => t.type === 'static')?.url || '';

      return {
        title: video.episodeTitle || '',
        image,
        url,
        domain: 'kqed.org',
        description: video.episodeDescription || '',
      };
    } catch (err) {
      console.error('Error fetching KQED video metadata:', err);
      return {
        title: '',
        image: '',
        url,
        domain: '',
        error: (err as Error).message,
      };
    }
  },
  async getKqedSegmentMetadata(url: string, segmentId: string) {
    try {
      const response = await fetch(`${KQED_SEGMENT_API}/${encodeURIComponent(segmentId)}`);
      if (!response.ok) {
        throw new Error(`Failed to fetch KQED segment metadata: ${response.statusText}`);
      }
      const data = (await response.json()) as KqedSegmentResponse;
      const segment = data.segment;

      if (!segment) {
        throw new Error('KQED segment API returned no segment data');
      }

      return {
        title: segment.summaryTitle || segment.episodeTitle || '',
        bullets: segment.summaryBullets || [],
        image: segment.showImageUrl || '',
        url: segment.shareUrl || url,
        domain: 'kqed.org',
        showTitle: segment.showTitle || '',
        publishedAt: segment.segmentScheduleStart
          ? new Date(segment.segmentScheduleStart).toISOString()
          : undefined,
      };
    } catch (err) {
      console.error('Error fetching KQED segment metadata:', err);
      return {
        title: '',
        image: '',
        url,
        domain: '',
        error: (err as Error).message,
      };
    }
  },
  async getUrlMetadata(url: unknown) {
    if (typeof url !== 'string' || url.trim() === '') {
      return { title: '', image: '', url: '', domain: '', error: 'A URL is required' };
    }
    const trimmed = url.trim();

    const segmentMatch = trimmed.match(KQED_SEGMENT_URL_PATTERN);
    if (segmentMatch) {
      return this.getKqedSegmentMetadata(trimmed, segmentMatch[1]);
    }

    const mediaId =
      trimmed.match(JW_PLAYER_MANIFEST_PATTERN)?.[1] ||
      (JW_PLAYER_MEDIA_ID_PATTERN.test(trimmed) ? trimmed : undefined);

    if (mediaId) {
      return this.getKqedVideoMetadata(buildJwPlayerManifestUrl(mediaId), mediaId);
    }

    try {
      const response = await safeFetch(trimmed);
      if (!response.ok) {
        throw new Error(`Failed to fetch URL: ${response.status}`);
      }
      const html = await response.text();
      const $ = cheerio.load(html);

      // Try Open Graph first
      const title = $('meta[property="og:title"]').attr('content') || $('title').text() || '';
      const image =
        $('meta[property="og:image"]').attr('content') ||
        $('meta[name="twitter:image"]').attr('content') ||
        '';
      const domain = (() => {
        try {
          return new URL(url).hostname.replace(/^www\./, '');
        } catch {
          return '';
        }
      })();

      console.log(
        `Found Data: ${JSON.stringify({
          title,
          image,
          url,
          domain,
        })}`
      );

      return {
        title,
        image,
        url,
        domain,
      };
    } catch (err) {
      if (isBlockedUrlError(err)) {
        return { title: '', image: '', url, domain: '', error: 'URL is not allowed' };
      }
      console.error('Error fetching URL metadata:', err);
      return {
        title: '',
        image: '',
        url,
        domain: '',
        error: 'Could not fetch URL',
      };
    }
  },
});

export default service;

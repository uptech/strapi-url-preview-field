import * as React from 'react';
import { useState, useEffect } from 'react';

import {
  Box,
  Field,
  Flex,
  Typography,
  Loader,
} from '@strapi/design-system';
import { ExternalLink, Globe } from '@strapi/icons';
import { type InputProps, useField } from '@strapi/strapi/admin';
import { useIntl } from 'react-intl';
import { styled } from 'styled-components';

type UrlFieldInputProps = InputProps & {
  labelAction?: React.ReactNode;
  attribute?: {
    options?: {
      url?: string;
    };
  };
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  error?: string;
};

// JW Player media IDs are always exactly 8 case-sensitive alphanumeric characters,
// e.g. "GaM2a2OD" — a shape no real domain or URL can have, so it's an unambiguous
// signal that the input is a bare media ID rather than a URL.
const JW_PLAYER_MEDIA_ID_PATTERN = /^[A-Za-z0-9]{8}$/;

const buildJwPlayerManifestUrl = (mediaId: string) =>
  `https://cdn.jwplayer.com/manifests/${mediaId}.m3u8`;

type UrlMetadata = {
  title?: string;
  image?: string;
  url?: string;
  domain?: string;
  description?: string;
  bullets?: string[];
  showTitle?: string;
  publishedAt?: string;
};

const formatSegmentDate = (iso: string) => {
  const date = new Date(iso);
  const datePart = new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'America/Los_Angeles',
  }).format(date);
  const timePart = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'America/Los_Angeles',
  }).format(date);
  return `${datePart} — ${timePart}`;
};

const PreviewCard = styled(Box)`
  border: 1px solid #e4e7eb;
  border-radius: 4px;
  max-width: 400px;
  margin-top: 8px;
  padding: 16px;
  background: white;
`;

const UrlPreview = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  color: #666;
  font-size: 12px;
  margin-bottom: 8px;
`;

const PreviewImage = styled.img`
  width: 100%;
  height: 200px;
  object-fit: cover;
  border-radius: 4px;
  margin-bottom: 12px;
`;

const PreviewTitle = styled(Typography)`
  font-size: 1.25rem;
  font-weight: bold;
  color: #222;
  margin-bottom: 8px;
`;

const PreviewLink = styled.a`
  color: #0099e5;
  text-decoration: underline;
  font-weight: 500;
  font-size: 1rem;
  margin-top: 8px;
  display: inline-block;
`;

const SegmentHeader = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
`;

const SegmentIcon = styled.img`
  width: 40px;
  height: 40px;
  object-fit: cover;
  border-radius: 4px;
  flex-shrink: 0;
`;

const SegmentTitle = styled(Typography)`
  font-size: 1.25rem;
  font-weight: bold;
  color: #222;
`;

const SegmentBulletList = styled.ul`
  margin: 0 0 12px 0;
  padding-left: 20px;
  color: #333;

  li {
    margin-bottom: 6px;
    font-size: 0.9rem;
    line-height: 1.4;
  }
`;

const SegmentReadMoreLink = styled.a`
  color: #b8272c;
  text-decoration: underline;
  font-weight: 600;
  font-size: 0.95rem;
  display: inline-block;
`;

const SegmentFooter = styled.div`
  margin-top: 12px;
  color: #666;
  font-size: 0.8rem;
`;

const UrlFieldInput = React.forwardRef<HTMLButtonElement, UrlFieldInputProps>(
  ({ hint, disabled, labelAction, label, name, required, attribute, onChange, error, ...props }, forwardedRef) => {
    const { value } = useField(name);
    const [inputValue, setInputValue] = useState(value || '');
    const [metadata, setMetadata] = useState<UrlMetadata | null>(null);
    const [loading, setLoading] = useState(false);
    const [fetchError, setFetchError] = useState<string | null>(null);

    // Function to fetch URL metadata using the server API
    const fetchUrlMetadata = async (url: string) => {
      if (!url || url.trim() === '') {
        setMetadata(null);
        setFetchError(null);
        return;
      }

      setLoading(true);
      setFetchError(null);

      try {
        const response = await fetch('/url-preview-field/url-metadata', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ url }),
        });

        if (!response.ok) {
          throw new Error(`Metadata fetch failed: ${response.status} ${response.statusText}`);
        }

        const data = await response.json();
        console.log('Metadata received:', JSON.stringify(data));
        setMetadata(data);
      } catch (err) {
        console.error('Error fetching URL metadata:', err);
        const errorMessage = err instanceof Error ? err.message : 'Unknown error occurred';
        setFetchError(`Failed to fetch URL metadata: ${errorMessage}`);
        setMetadata(null);
      } finally {
        setLoading(false);
      }
    };

    // Debounced URL fetching
    useEffect(() => {
      const timeoutId = setTimeout(() => {
        const trimmedValue = inputValue.trim();

        if (!trimmedValue) {
          setMetadata(null);
          setFetchError(null);
          return;
        }

        // A bare JW Player media ID gets normalized to its canonical manifest URL
        // so the value actually persisted for this field is always a real URL.
        if (JW_PLAYER_MEDIA_ID_PATTERN.test(trimmedValue)) {
          const canonicalUrl = buildJwPlayerManifestUrl(trimmedValue);
          setInputValue(canonicalUrl);
          onChange?.({ target: { name, value: canonicalUrl } } as React.ChangeEvent<HTMLInputElement>);
          fetchUrlMetadata(canonicalUrl);
          return;
        }

        fetchUrlMetadata(trimmedValue);
      }, 1000); // Wait 1 second after user stops typing

      return () => clearTimeout(timeoutId);
    }, [inputValue]);

    // Keep inputValue in sync with form value
    useEffect(() => {
      setInputValue(value || '');
    }, [value]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const newValue = e.target.value;
      setInputValue(newValue);
      
      // Also update the field value for Strapi
      if (onChange) {
        onChange(e);
      }
    };

    return (
      <Field.Root name={name} id={name} error={error} hint={hint} required={required}>
        <Flex direction="column" alignItems="stretch" gap={2}>
          <Field.Label action={labelAction}>{label}</Field.Label>
          
          <Field.Input 
            type="url" 
            placeholder="https://example.com"
            value={inputValue}
            onChange={handleChange}
            disabled={disabled}
          />

          {/* Loading state */}
          {loading && (
            <Flex alignItems="center" gap={2}>
              <Loader small />
              <Typography variant="pi">Fetching preview...</Typography>
            </Flex>
          )}

          {/* Error state */}
          {fetchError && (
            <Typography variant="pi" textColor="danger600">
              {fetchError}
            </Typography>
          )}

          {/* Segment Clip Preview */}
          {metadata && !loading && !fetchError && metadata.bullets && metadata.bullets.length > 0 && (
            <PreviewCard>
              <SegmentHeader>
                {metadata.image && (
                  <SegmentIcon
                    src={metadata.image}
                    alt={metadata.showTitle}
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                )}
                {metadata.title && <SegmentTitle as="div">{metadata.title}</SegmentTitle>}
              </SegmentHeader>

              <SegmentBulletList>
                {metadata.bullets.map((bullet, index) => (
                  <li key={index}>{bullet}</li>
                ))}
              </SegmentBulletList>

              {metadata.url && (
                <SegmentReadMoreLink href={metadata.url} target="_blank" rel="noopener noreferrer">
                  Read more
                </SegmentReadMoreLink>
              )}

              {metadata.publishedAt && (
                <SegmentFooter>{formatSegmentDate(metadata.publishedAt)}</SegmentFooter>
              )}
            </PreviewCard>
          )}

          {/* Social Share Card Preview */}
          {metadata && !loading && !fetchError && !(metadata.bullets && metadata.bullets.length > 0) && (
            <PreviewCard>
              <Flex direction="column" gap={3} alignItems="flex-start">
                {/* URL and domain */}
                <UrlPreview>
                  <Globe width="12" height="12" />
                  <Typography variant="pi">{metadata.domain}</Typography>
                </UrlPreview>

                {/* Image */}
                {metadata.image && (
                  <PreviewImage
                    src={metadata.image}
                    alt={metadata.title}
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                )}

                {/* Title */}
                {metadata.title && (
                  <PreviewTitle as="div">{metadata.title}</PreviewTitle>
                )}

                {/* Link */}
                {metadata.url && (
                  <PreviewLink
                    href={metadata.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    View on {metadata.domain} &gt;
                  </PreviewLink>
                )}
              </Flex>
            </PreviewCard>
          )}
        </Flex>
      </Field.Root>
    );
  }
);

export { UrlFieldInput };
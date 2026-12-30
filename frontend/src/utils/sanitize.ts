import DOMPurify from 'dompurify';

export const sanitizeHTML = (html: string): string =>
  DOMPurify.sanitize(html || '', {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['style'],
    FORBID_ATTR: ['style'],
    ADD_ATTR: ['target'],
  });

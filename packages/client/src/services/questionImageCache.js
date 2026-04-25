import {
  clearOldCachedImages,
  getCachedImage,
  saveCachedImage,
} from '../db/index.js';

const objectUrlByUrl = new Map();
const preloadPromises = new Map();

export function resolveQuestionImageUrl(question) {
  const rawImageUrl = question?.image_url || question?.imageUrl || '';
  const rawImagePath = question?.image_path || question?.imagePath || '';
  const candidate = (rawImageUrl || rawImagePath || '').trim();

  if (!candidate) {
    return null;
  }

  if (
    /^(https?:)?\/\//i.test(candidate) ||
    candidate.startsWith('blob:') ||
    candidate.startsWith('data:')
  ) {
    return candidate;
  }

  if (candidate.startsWith('/')) {
    return candidate;
  }

  return `/media/questions/${candidate}`;
}

export function getAbsoluteImageUrl(src) {
  if (!src || src.startsWith('blob:') || src.startsWith('data:')) {
    return src || null;
  }

  if (typeof window === 'undefined') {
    return src;
  }

  try {
    return new URL(src, window.location.origin).toString();
  } catch {
    return src;
  }
}

function canCacheImageUrl(url) {
  return Boolean(url && !url.startsWith('blob:') && !url.startsWith('data:'));
}

function getObjectUrl(url, blob) {
  const existing = objectUrlByUrl.get(url);
  if (existing) {
    return existing;
  }

  const objectUrl = URL.createObjectURL(blob);
  objectUrlByUrl.set(url, objectUrl);
  return objectUrl;
}

export async function getCachedQuestionImageObjectUrl(src) {
  const absoluteUrl = getAbsoluteImageUrl(src);
  if (!canCacheImageUrl(absoluteUrl)) {
    return null;
  }

  const existing = objectUrlByUrl.get(absoluteUrl);
  if (existing) {
    return existing;
  }

  const cached = await getCachedImage(absoluteUrl);
  if (!cached?.blob) {
    return null;
  }

  return getObjectUrl(absoluteUrl, cached.blob);
}

async function fetchAndCacheQuestionImage(question, sessionId = null) {
  const src = resolveQuestionImageUrl(question);
  const absoluteUrl = getAbsoluteImageUrl(src);

  if (!canCacheImageUrl(absoluteUrl)) {
    return { url: absoluteUrl, status: 'skipped' };
  }

  if (preloadPromises.has(absoluteUrl)) {
    return preloadPromises.get(absoluteUrl);
  }

  const preloadPromise = (async () => {
    const cachedObjectUrl = await getCachedQuestionImageObjectUrl(absoluteUrl);
    if (cachedObjectUrl) {
      return { url: absoluteUrl, status: 'cached' };
    }

    const response = await fetch(absoluteUrl, {
      cache: 'force-cache',
      credentials: 'same-origin',
    });

    if (!response.ok) {
      throw new Error(`Image preload failed (${response.status})`);
    }

    const blob = await response.blob();
    getObjectUrl(absoluteUrl, blob);
    try {
      await saveCachedImage(absoluteUrl, blob, {
        sessionId,
        questionId: question?.id || null,
        contentType: response.headers.get('content-type') || blob.type || null,
        size: blob.size,
      });
    } catch (error) {
      console.warn('Could not persist question image cache:', error);
    }

    return { url: absoluteUrl, status: 'loaded' };
  })();

  preloadPromises.set(absoluteUrl, preloadPromise);

  try {
    return await preloadPromise;
  } finally {
    preloadPromises.delete(absoluteUrl);
  }
}

export async function preloadQuestionImages(questions = [], sessionId = null) {
  const imageQuestions = Array.isArray(questions)
    ? questions.filter((question) => resolveQuestionImageUrl(question))
    : [];

  if (imageQuestions.length === 0) {
    return { total: 0, loaded: 0, cached: 0, failed: 0 };
  }

  await clearOldCachedImages();

  const results = await Promise.allSettled(
    imageQuestions.map((question) => fetchAndCacheQuestionImage(question, sessionId))
  );

  const summary = results.reduce((acc, result) => {
    if (result.status === 'fulfilled') {
      const status = result.value?.status;
      if (status === 'loaded') acc.loaded += 1;
      if (status === 'cached') acc.cached += 1;
      return acc;
    }

    acc.failed += 1;
    return acc;
  }, {
    total: imageQuestions.length,
    loaded: 0,
    cached: 0,
    failed: 0,
  });

  if (summary.failed > 0) {
    console.warn(`Question image preload: ${summary.failed}/${summary.total} failed`);
  } else {
    console.log(`Question images ready: ${summary.loaded + summary.cached}/${summary.total}`);
  }

  return summary;
}

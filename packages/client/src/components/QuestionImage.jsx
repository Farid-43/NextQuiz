import { useEffect, useMemo, useState } from 'react';

function resolveQuestionImageUrl(question) {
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

function getImageAltText(question) {
  const altText = question?.image_alt || question?.imageAlt;
  if (typeof altText === 'string' && altText.trim()) {
    return altText.trim();
  }

  const text = question?.question_text || question?.text || '';
  if (typeof text === 'string' && text.trim()) {
    return `Question image: ${text.trim().slice(0, 80)}`;
  }

  return 'Question image';
}

function toDimensionValue(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function QuestionImage({ question }) {
  const imageSrc = useMemo(() => resolveQuestionImageUrl(question), [question]);
  const [isLoading, setIsLoading] = useState(Boolean(imageSrc));
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setIsLoading(Boolean(imageSrc));
    setHasError(false);
  }, [imageSrc]);

  if (!imageSrc) {
    return null;
  }

  return (
    <div className="question-image-wrapper">
      {isLoading && !hasError && (
        <div className="question-image-status loading" role="status" aria-live="polite">
          Loading question image...
        </div>
      )}

      {hasError ? (
        <div className="question-image-status error" role="alert">
          Image unavailable. You can still answer this question.
        </div>
      ) : (
        <img
          src={imageSrc}
          alt={getImageAltText(question)}
          className={`question-image ${isLoading ? 'is-loading' : 'is-ready'}`}
          loading="lazy"
          decoding="async"
          width={toDimensionValue(question?.image_width)}
          height={toDimensionValue(question?.image_height)}
          onLoad={() => setIsLoading(false)}
          onError={() => {
            setIsLoading(false);
            setHasError(true);
          }}
        />
      )}
    </div>
  );
}

export default QuestionImage;
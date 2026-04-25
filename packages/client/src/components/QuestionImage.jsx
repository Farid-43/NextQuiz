import { useEffect, useMemo, useState } from 'react';
import {
  getCachedQuestionImageObjectUrl,
  resolveQuestionImageUrl,
} from '../services/questionImageCache';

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
  const [displaySrc, setDisplaySrc] = useState(imageSrc);
  const [isLoading, setIsLoading] = useState(Boolean(imageSrc));
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    let isMounted = true;

    setDisplaySrc(imageSrc);
    setIsLoading(Boolean(imageSrc));
    setHasError(false);

    if (imageSrc) {
      getCachedQuestionImageObjectUrl(imageSrc).then((cachedSrc) => {
        if (isMounted && cachedSrc) {
          setDisplaySrc(cachedSrc);
          setIsLoading(true);
        }
      });
    }

    return () => {
      isMounted = false;
    };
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
          src={displaySrc || imageSrc}
          alt={getImageAltText(question)}
          className={`question-image ${isLoading ? 'is-loading' : 'is-ready'}`}
          loading="eager"
          decoding="async"
          width={toDimensionValue(question?.image_width)}
          height={toDimensionValue(question?.image_height)}
          onLoad={() => setIsLoading(false)}
          onError={() => {
            if (displaySrc && displaySrc !== imageSrc) {
              setIsLoading(false);
              setHasError(true);
              return;
            }

            getCachedQuestionImageObjectUrl(imageSrc).then((cachedSrc) => {
              if (cachedSrc) {
                setDisplaySrc(cachedSrc);
                setIsLoading(true);
                setHasError(false);
                return;
              }

              setIsLoading(false);
              setHasError(true);
            });
          }}
        />
      )}
    </div>
  );
}

export default QuestionImage;

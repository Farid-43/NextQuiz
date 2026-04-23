import { jsPDF } from 'jspdf';

const SERVER_BASE_URL = 'http://localhost:3000';

const imageCache = new Map();

export function sanitizeFilePart(value, fallback = 'paper') {
  const cleaned = String(value ?? '')
    .trim()
    .replace(/[^a-z0-9]+/gi, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

function normalizeOptionText(option) {
  if (option == null) return '';
  if (typeof option === 'string') return option;
  if (typeof option === 'object') {
    return String(option.text ?? option.label ?? '').trim();
  }
  return String(option);
}

function toAbsoluteImageUrl(pathOrUrl) {
  if (!pathOrUrl) return null;
  const value = String(pathOrUrl);
  if (value.startsWith('http://') || value.startsWith('https://')) {
    return value;
  }
  if (value.startsWith('/')) {
    return `${SERVER_BASE_URL}${value}`;
  }
  return `${SERVER_BASE_URL}/media/questions/${value}`;
}

function getQuestionImageUrl(question) {
  return toAbsoluteImageUrl(
    question?.image_url
      || question?.imageUrl
      || question?.image_path
      || question?.imagePath
  );
}

async function loadPdfImage(url) {
  if (!url) return null;
  if (imageCache.has(url)) {
    return imageCache.get(url);
  }

  const imagePromise = (async () => {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Image request failed with HTTP ${response.status}`);
    }

    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);

    try {
      const image = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Could not load question image'));
        img.src = objectUrl;
      });

      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth || image.width;
      canvas.height = image.naturalHeight || image.height;

      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0);

      return {
        dataUrl: canvas.toDataURL('image/jpeg', 0.9),
        width: canvas.width,
        height: canvas.height,
      };
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  })();

  imageCache.set(url, imagePromise);
  return imagePromise;
}

function pointsLabel(points) {
  const value = Number(points || 1);
  return `${value} mark${value === 1 ? '' : 's'}`;
}

function totalMarksLabel(questions = []) {
  const total = questions.reduce((sum, question) => {
    const points = Number(question?.points || 1);
    return sum + (Number.isFinite(points) ? points : 1);
  }, 0);

  return `${total} mark${total === 1 ? '' : 's'}`;
}

function formatTimeLimit(secondsValue) {
  const totalSeconds = Number(secondsValue || 0);
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return 'No time limit';
  }

  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);
  const parts = [];

  if (hours > 0) {
    parts.push(`${hours} hour${hours === 1 ? '' : 's'}`);
  }

  if (minutes > 0) {
    parts.push(`${minutes} minute${minutes === 1 ? '' : 's'}`);
  }

  if (parts.length === 0 || seconds > 0) {
    parts.push(`${seconds} second${seconds === 1 ? '' : 's'}`);
  }

  return parts.join(' ');
}

function optionLinesForQuestion(question) {
  const type = question.type || 'multiple_choice';
  if (type === 'true_false') {
    return ['True', 'False'];
  }

  return (Array.isArray(question.options) ? question.options : [])
    .map(normalizeOptionText)
    .filter(Boolean);
}

export async function buildQuestionPaperPdf({
  variant,
  quizTitle,
  sessionCode,
  quizSettings = {},
}) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - (margin * 2);
  const bottomMargin = 14;
  const title = quizTitle || 'Quiz';
  let y = 14;

  const ensureSpace = (requiredHeight = 14) => {
    if (y + requiredHeight <= pageHeight - bottomMargin) {
      return;
    }
    doc.addPage();
    y = 14;
  };

  const drawWrappedText = (text, x, maxWidth, options = {}) => {
    const {
      fontSize = 11,
      lineHeight = 6,
      style = 'normal',
      color = [31, 41, 55],
    } = options;

    doc.setFont('helvetica', style);
    doc.setFontSize(fontSize);
    doc.setTextColor(...color);

    const lines = doc.splitTextToSize(String(text ?? ''), maxWidth);
    doc.text(lines, x, y);
    y += lines.length * lineHeight;
    return lines;
  };

  const drawAnswerLine = (label, x, lineY, lineEndX) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(20, 20, 20);
    doc.text(label, x, lineY);

    const labelWidth = doc.getTextWidth(label);
    doc.setDrawColor(45, 55, 72);
    doc.setLineWidth(0.35);
    doc.line(x + labelWidth + 3, lineY + 1.2, lineEndX, lineY + 1.2);
  };

  const drawPaperHeader = () => {
    const centerX = pageWidth / 2;
    const headerTop = y;
    const headingText = `Exam: ${title}`;
    const headingLines = doc.splitTextToSize(headingText, contentWidth - 12);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.setTextColor(20, 20, 20);
    doc.text(headingLines, centerX, y, { align: 'center' });
    y += headingLines.length * 6.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(54, 54, 54);
    doc.text('Question Paper', centerX, y, { align: 'center' });
    y += 5.5;

    const metaParts = [
      `Full Marks: ${totalMarksLabel(variant.questions)}`,
      `Time: ${formatTimeLimit(quizSettings?.timeLimit ?? quizSettings?.time_limit)}`,
      `Set: ${String(variant.index).padStart(2, '0')}`,
    ];

    if (sessionCode) {
      metaParts.push(`Session: ${sessionCode}`);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(30, 30, 30);
    doc.text(metaParts.join('  |  '), centerX, y, { align: 'center' });
    y += 10;

    const leftX = margin + 2;
    const rightX = centerX + 8;
    const leftEndX = centerX - 10;
    const rightEndX = pageWidth - margin - 2;

    drawAnswerLine('Name:', leftX, y, leftEndX);
    drawAnswerLine('Roll:', rightX, y, rightEndX);
    y += 11;
    drawAnswerLine('Class/Section:', leftX, y, leftEndX);
    drawAnswerLine('Date:', rightX, y, rightEndX);
    y += 8;

    doc.setDrawColor(188, 188, 188);
    doc.setLineWidth(0.3);
    doc.line(margin, y, pageWidth - margin, y);
    y += 10;

    const minimumHeaderHeight = 48;
    if (y - headerTop < minimumHeaderHeight) {
      y = headerTop + minimumHeaderHeight;
    }
  };

  const drawOptionBox = (x, boxY, width, height, label, text) => {
    doc.setDrawColor(216, 216, 216);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(x, boxY, width, height, 1.8, 1.8, 'FD');

    doc.setDrawColor(126, 126, 126);
    doc.circle(x + 5.5, boxY + 6, 1.9);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(32, 32, 32);
    const lines = doc.splitTextToSize(`${label}) ${text}`, width - 17);
    doc.text(lines, x + 11, boxY + 7.4);
  };

  const drawQuestionImage = async (question) => {
    const imageUrl = getQuestionImageUrl(question);
    if (!imageUrl) return;

    try {
      const image = await loadPdfImage(imageUrl);
      if (!image?.dataUrl || !image.width || !image.height) return;

      const maxWidth = Math.min(contentWidth, 132);
      const maxHeight = 68;
      const scale = Math.min(maxWidth / image.width, maxHeight / image.height, 1);
      const imageWidth = image.width * scale;
      const imageHeight = image.height * scale;

      ensureSpace(imageHeight + 8);
      doc.setDrawColor(224, 224, 224);
      doc.setFillColor(250, 250, 250);
      doc.roundedRect(margin, y, imageWidth + 6, imageHeight + 6, 2, 2, 'FD');
      doc.addImage(image.dataUrl, 'JPEG', margin + 3, y + 3, imageWidth, imageHeight);
      y += imageHeight + 12;
    } catch (error) {
      ensureSpace(10);
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(9);
      doc.setTextColor(120, 120, 120);
      doc.text('Question image could not be loaded.', margin, y);
      y += 8;
    }
  };

  drawPaperHeader();

  for (const [qIndex, question] of variant.questions.entries()) {
    if (qIndex > 0) {
      ensureSpace(18);
      y += 4;
      doc.setDrawColor(218, 218, 218);
      doc.line(margin, y, pageWidth - margin, y);
      y += 10;
    }

    ensureSpace(32);

    const qType = String(question.type || 'multiple_choice');
    const marksText = `(${pointsLabel(question.points)})`;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(78, 84, 184);
    const marksWidth = doc.getTextWidth(marksText) + 4;
    doc.text(marksText, pageWidth - margin, y, { align: 'right' });

    drawWrappedText(
      `Question ${qIndex + 1}: ${question.question_text || '(No question text)'}`,
      margin,
      contentWidth - marksWidth,
      {
        fontSize: 12,
        lineHeight: 7,
        style: 'bold',
        color: [30, 30, 30],
      }
    );

    y += 2;
    await drawQuestionImage(question);

    if (qType === 'short_answer') {
      ensureSpace(38);
      doc.setDrawColor(216, 216, 216);
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(margin, y, contentWidth, 34, 1.8, 1.8, 'FD');
      y += 40;
      continue;
    }

    const options = optionLinesForQuestion(question);
    const columnGap = qType === 'true_false' ? 4 : 2;
    const columns = qType === 'true_false' ? 2 : 2;
    const optionWidth = qType === 'true_false'
      ? 28
      : (contentWidth - columnGap) / columns;
    const rowGap = 3;

    for (let i = 0; i < options.length; i += columns) {
      const rowOptions = options.slice(i, i + columns);
      const heights = rowOptions.map((text, rowIndex) => {
        const labelText = `${String.fromCharCode(65 + i + rowIndex)}) ${text}`;
        const lines = doc.splitTextToSize(labelText, optionWidth - 17);
        return Math.max(10, (lines.length * 5.2) + 5);
      });
      const rowHeight = Math.max(...heights, 10);

      ensureSpace(rowHeight + rowGap);
      rowOptions.forEach((text, rowIndex) => {
        const labelChar = String.fromCharCode(65 + i + rowIndex);
        const x = margin + (rowIndex * (optionWidth + columnGap));
        drawOptionBox(x, y, optionWidth, rowHeight, labelChar, text);
      });
      y += rowHeight + rowGap;
    }
  }

  const pageCount = doc.internal.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(130, 130, 130);
    doc.text(
      `${title}${sessionCode ? ` | Session ${sessionCode}` : ''}`,
      margin,
      pageHeight - 7
    );
    doc.text(`Page ${page} of ${pageCount}`, pageWidth - margin, pageHeight - 7, {
      align: 'right',
    });
  }

  const safeQuizName = sanitizeFilePart(title, 'quiz');
  const setPart = `set-${String(variant.index).padStart(2, '0')}`;
  const fileName = sessionCode
    ? `${safeQuizName}-${sanitizeFilePart(sessionCode, 'session')}-${setPart}.pdf`
    : `${safeQuizName}-${setPart}.pdf`;

  return {
    blob: doc.output('blob'),
    fileName,
  };
}

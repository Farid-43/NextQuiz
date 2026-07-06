import { useCallback, useEffect, useRef, useState } from 'react';

const CANVAS_WIDTH = 720;
const CANVAS_HEIGHT = 360;

function DrawingCanvas({ value = '', onChange, locked = false }) {
  const canvasRef = useRef(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef(null);
  const [tool, setTool] = useState('pen');

  const getContext = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const ctx = canvas.getContext('2d');
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    return ctx;
  }, []);

  const fillWhiteBackground = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = getContext();
    if (!canvas || !ctx) return;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }, [getContext]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = getContext();
    if (!canvas || !ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (!value) return;

    const image = new Image();
    image.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    };
    image.src = value;
  }, [getContext, value]);

  const emitChange = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof onChange !== 'function') return;
    fillWhiteBackground();
    onChange(canvas.toDataURL('image/png'));
  }, [fillWhiteBackground, onChange]);

  const getPoint = useCallback((event) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  }, []);

  const startDrawing = useCallback((event) => {
    if (locked) return;
    const point = getPoint(event);
    if (!point) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    isDrawingRef.current = true;
    lastPointRef.current = point;
  }, [getPoint, locked]);

  const draw = useCallback((event) => {
    if (locked || !isDrawingRef.current) return;
    const point = getPoint(event);
    const lastPoint = lastPointRef.current;
    const ctx = getContext();
    if (!point || !lastPoint || !ctx) return;

    event.preventDefault();
    ctx.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = tool === 'eraser' ? 22 : 4;
    ctx.beginPath();
    ctx.moveTo(lastPoint.x, lastPoint.y);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
    lastPointRef.current = point;
  }, [getContext, getPoint, locked, tool]);

  const stopDrawing = useCallback((event) => {
    if (!isDrawingRef.current) return;
    event.preventDefault();
    isDrawingRef.current = false;
    lastPointRef.current = null;
    emitChange();
  }, [emitChange]);

  const clearCanvas = useCallback(() => {
    if (locked) return;
    const canvas = canvasRef.current;
    const ctx = getContext();
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (typeof onChange === 'function') {
      onChange('');
    }
  }, [getContext, locked, onChange]);

  return (
    <div className="drawing-answer">
      <div className="drawing-toolbar" aria-label="Drawing tools">
        <button
          type="button"
          className={tool === 'pen' ? 'active' : ''}
          onClick={() => setTool('pen')}
          disabled={locked}
        >
          Pen
        </button>
        <button
          type="button"
          className={tool === 'eraser' ? 'active' : ''}
          onClick={() => setTool('eraser')}
          disabled={locked}
        >
          Eraser
        </button>
        <button type="button" onClick={clearCanvas} disabled={locked}>
          Clear
        </button>
      </div>
      <div className="drawing-canvas-wrap">
        <canvas
          ref={canvasRef}
          width={CANVAS_WIDTH}
          height={CANVAS_HEIGHT}
          className={locked ? 'locked' : ''}
          aria-label="Drawing answer canvas"
          onPointerDown={startDrawing}
          onPointerMove={draw}
          onPointerUp={stopDrawing}
          onPointerCancel={stopDrawing}
          onPointerLeave={stopDrawing}
        />
      </div>
    </div>
  );
}

export default DrawingCanvas;

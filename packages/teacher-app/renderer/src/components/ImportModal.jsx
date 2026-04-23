import { useRef, useState } from 'react';
import api from '../services/api';

export default function ImportModal({ quizId, onImport, onClose }) {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const fileInputRef = useRef(null);
  const [dragActive, setDragActive] = useState(false);

  function handleDrag(e) {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  }

  function handleDrop(e) {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile) {
      validateAndSetFile(droppedFile);
    }
  }

  function handleFileSelect(e) {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      validateAndSetFile(selectedFile);
    }
  }

  function validateAndSetFile(f) {
    const validExtensions = ['.csv', '.xlsx', '.xls'];
    const ext = f.name.substring(f.name.lastIndexOf('.')).toLowerCase();

    if (!validExtensions.includes(ext)) {
      setError('Please upload a .csv, .xlsx, or .xls file');
      return;
    }

    if (f.size > 10 * 1024 * 1024) {
      setError('File size must be less than 10MB');
      return;
    }

    setFile(f);
    setError(null);
    setPreview(null);
    setResult(null);
    previewFile(f);
  }

  async function previewFile(f) {
    setLoading(true);
    setError(null);

    try {
      const data = await api.upload(`/api/quiz/${quizId}/questions/import/preview`, f);
      setPreview(data);
    } catch (err) {
      setError(err.message || 'Failed to preview file');
    } finally {
      setLoading(false);
    }
  }

  async function handleImport() {
    if (!file) return;

    setImporting(true);
    setError(null);

    try {
      const data = await api.upload(`/api/quiz/${quizId}/questions/import`, file);
      setResult(data);

      // Notify parent after brief delay so user can see result
      setTimeout(() => {
        onImport(data);
      }, 1500);
    } catch (err) {
      setError(err.message || 'Import failed');
    } finally {
      setImporting(false);
    }
  }

  async function downloadTemplate() {
    try {
      const response = await fetch('http://localhost:3000/api/quiz/import/template');
      if (!response.ok) {
        throw new Error('Failed to download template');
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = 'nextquiz_template.csv';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (err) {
      setError(err.message || 'Failed to download template');
    }
  }

  function resetFile() {
    setFile(null);
    setPreview(null);
    setError(null);
    setResult(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content modal-lg" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2>📥 Import Questions</h2>
          <button className="modal-close" onClick={onClose}>&times;</button>
        </div>

        <div className="modal-body">
          {error && <div className="alert alert-danger">{error}</div>}
          {result && (
            <div className="alert alert-success">
              ✅ Successfully imported {result.imported} question(s)
              {result.skipped > 0 && ` (${result.skipped} skipped)`}
            </div>
          )}

          {/* Template Download */}
          <div className="import-template-info">
            <div>
              <strong>File Format</strong>
              <p className="text-muted" style={{ fontSize: '0.85em', marginTop: '4px' }}>
                Columns (in order): type (1=mcq,2=true/false,3=short_question), question,
                option_a, option_b, option_c, option_d, correct_answer (required for mcq/true-false,
                optional for short_question), point (optional, default=1), time_limit (optional)
              </p>
            </div>
            <button className="btn btn-ghost btn-sm" onClick={downloadTemplate}>
              📄 Download Template
            </button>
          </div>

          {/* Drop Zone */}
          {!file && (
            <div
              className={`drop-zone ${dragActive ? 'active' : ''}`}
              onDragEnter={handleDrag}
              onDragOver={handleDrag}
              onDragLeave={handleDrag}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
            >
              <div className="drop-zone-icon">📁</div>
              <p><strong>Drop file here</strong> or click to browse</p>
              <p className="text-muted" style={{ fontSize: '0.85em' }}>
                Supports .csv, .xlsx, .xls (max 10MB)
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.xlsx,.xls"
                onChange={handleFileSelect}
                style={{ display: 'none' }}
              />
            </div>
          )}

          {/* File Selected */}
          {file && !result && (
            <div className="import-file-info">
              <div className="file-badge">
                <span className="file-icon">📄</span>
                <div>
                  <strong>{file.name}</strong>
                  <span className="text-muted" style={{ marginLeft: '8px', fontSize: '0.85em' }}>
                    ({(file.size / 1024).toFixed(1)} KB)
                  </span>
                </div>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={resetFile}>
                ✕ Remove
              </button>
            </div>
          )}

          {/* Loading */}
          {loading && (
            <div className="text-center" style={{ padding: '20px' }}>
              <div className="spinner" style={{ margin: '0 auto 12px' }}></div>
              <p className="text-muted">Analyzing file...</p>
            </div>
          )}

          {/* Preview */}
          {preview && !result && (
            <div className="import-preview">
              <h3 style={{ marginBottom: '12px' }}>Preview</h3>

              <div className="import-stats">
                <div className="import-stat">
                  <span className="import-stat-value">{preview.total}</span>
                  <span className="import-stat-label">Total Found</span>
                </div>
                <div className="import-stat success">
                  <span className="import-stat-value">{preview.valid}</span>
                  <span className="import-stat-label">Valid</span>
                </div>
                {preview.invalid > 0 && (
                  <div className="import-stat danger">
                    <span className="import-stat-value">{preview.invalid}</span>
                    <span className="import-stat-label">Invalid</span>
                  </div>
                )}
              </div>

              {/* Valid Questions Preview */}
              {preview.preview?.valid?.length > 0 && (
                <div className="preview-table">
                  <table>
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Question</th>
                        <th>Type</th>
                        <th>Answer</th>
                        <th>Points</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.preview.valid.map((q, i) => (
                        <tr key={i}>
                          <td>{i + 1}</td>
                          <td>{q.question}</td>
                          <td>
                            <span className="type-badge">
                              {q.type === 'multiple_choice' ? '🔤 MC' :
                               q.type === 'true_false' ? '✅ T/F' : '✏️ SA'}
                            </span>
                          </td>
                          <td>{q.correct_answer}</td>
                          <td>{q.points}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {preview.valid > 10 && (
                    <p className="text-muted text-center" style={{ padding: '8px' }}>
                      ...and {preview.valid - 10} more valid questions
                    </p>
                  )}
                </div>
              )}

              {/* Invalid Questions */}
              {preview.preview?.invalid?.length > 0 && (
                <div style={{ marginTop: '12px' }}>
                  <h4 className="text-danger" style={{ marginBottom: '8px' }}>
                    ⚠️ Invalid Questions ({preview.invalid})
                  </h4>
                  {preview.preview.invalid.map((inv, i) => (
                    <div key={i} className="invalid-item">
                      <span>Row {inv.rowNumber || inv.row || i + 1}:</span>
                      <span className="text-danger">
                        {
                          Array.isArray(inv.errorDetails) && inv.errorDetails.length > 0
                            ? inv.errorDetails
                                .map(detail => `(${detail.column || 'unknown'}) ${detail.message}`)
                                .join(' | ')
                            : Array.isArray(inv.errors) && inv.errors.length > 0
                              ? inv.errors.join(' | ')
                              : (inv.error || inv.reason || 'Invalid row data')
                        }
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {result ? 'Close' : 'Cancel'}
          </button>
          {preview && !result && preview.valid > 0 && (
            <button
              className="btn btn-primary"
              onClick={handleImport}
              disabled={importing}
            >
              {importing ? 'Importing...' : `Import ${preview.valid} Question${preview.valid !== 1 ? 's' : ''}`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

import { Link } from 'react-router-dom';

export default function Results() {
  return (
    <div>
      <h1 className="page-title">Results & Analytics</h1>
      
      <div className="card">
        <div className="empty-state">
          <div className="icon">📊</div>
          <p>Results and analytics will be available in Step 22.</p>
          <p className="text-muted" style={{ fontSize: '0.85em', marginTop: '8px' }}>
            This will include score distribution charts, question analysis, and CSV/Excel export.
          </p>
          <Link to="/" className="btn btn-primary mt-4">
            Go to Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}

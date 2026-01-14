import { BrowserRouter, Route, Routes } from 'react-router-dom';

// Placeholder components - will be implemented in Phase 4
function Home() {
  return (
    <div className="container">
      <h1>🎯 NextQuiz</h1>
      <p>Welcome to NextQuiz - The offline quiz system!</p>
      <p>Server is running. Client UI coming in Phase 4.</p>
      <div className="status">
        <p>✅ Step 1: Monorepo structure - Complete</p>
        <p>✅ Step 2: Database with WAL mode - Complete</p>
        <p>⏳ Steps 3-11: Server routes and sockets - Coming next</p>
        <p>⏳ Steps 12-16: Client UI - Coming in Phase 4</p>
      </div>
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        {/* More routes will be added in Phase 4 */}
      </Routes>
    </BrowserRouter>
  );
}

export default App;

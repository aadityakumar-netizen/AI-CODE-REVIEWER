import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';

import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';

import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import ReviewPage from './pages/ReviewPage';
import HistoryPage from './pages/HistoryPage';
import DashboardPage from './pages/DashboardPage';
import GitHubPage from './pages/GitHubPage';
import VSCodePage from './pages/VSCodePage';
import LandingPage from './pages/LandingPage';
import ReviewComparisonPage from './pages/ReviewComparisonPage';
import LoadingState from './components/LoadingState';
import { useAuth } from './context/AuthContext';

function EntryPage() {
  const { user, authLoading } = useAuth();
  const location = useLocation();
  if (authLoading) return <LoadingState label="Checking your session…" />;
  // Existing imported drafts and authenticated bookmarks retain their editor workflow.
  if (user || location.state?.sourceCode !== undefined) return <Navigate to="/review" state={location.state} replace />;
  return <LandingPage />;
}

function App() {
  return (
    <BrowserRouter>
      <Layout>
        <Routes>
          {/* Public routes */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />

          <Route path="/" element={<EntryPage />} />
          <Route path="/home" element={<LandingPage />} />
          <Route path="/review" element={<ReviewPage />} />
          <Route path="/vscode" element={<VSCodePage />} />
          <Route path="/github" element={<GitHubPage />} />

          {/* Protected routes */}
          <Route element={<ProtectedRoute />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/history/compare" element={<ReviewComparisonPage />} />
          </Route>
        </Routes>
      </Layout>
    </BrowserRouter>
  );
}

export default App;
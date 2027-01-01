import { lazy, Suspense } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';

import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';
import LoadingState from './components/LoadingState';
import { useAuth } from './context/AuthContext';

const LoginPage = lazy(() => import('./pages/LoginPage'));
const RegisterPage = lazy(() => import('./pages/RegisterPage'));
const ReviewPage = lazy(() => import('./pages/ReviewPage'));
const HistoryPage = lazy(() => import('./pages/HistoryPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const GitHubPage = lazy(() => import('./pages/GitHubPage'));
const VSCodePage = lazy(() => import('./pages/VSCodePage'));
const LandingPage = lazy(() => import('./pages/LandingPage'));
const ReviewComparisonPage = lazy(() => import('./pages/ReviewComparisonPage'));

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
        <Suspense fallback={<LoadingState label="Loading page…" />}>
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
          <Route path="*" element={<section style={{maxWidth:600, margin:'3rem auto'}}><h1>Page not found</h1><p>This page may have moved or the address may be incorrect.</p><Link to="/home">Return to the home page</Link> · <Link to="/review">Open code editor</Link></section>} />
        </Routes>
        </Suspense>
      </Layout>
    </BrowserRouter>
  );
}

export default App;
import { useEffect } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { Navbar } from './components/Navbar';
import { AuthProvider } from './hooks/useAuth';
import { AssistantPage } from './pages/AssistantPage';
import { AuthPage } from './pages/AuthPage';
import { ComingSoonPage } from './pages/ComingSoonPage';
import { HomePage } from './pages/HomePage';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function AppShell() {
  const location = useLocation();
  const isAssistantRoute = location.pathname === '/assistant';

  return (
    <div className="min-h-screen flex flex-col bg-surface-canvas text-slate-900">
      <ScrollToTop />
      <Navbar />
      <main id="main-content" className="flex-1">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/assistant" element={<AssistantPage />} />
          <Route
            path="/about"
            element={
              <ComingSoonPage
                title="About ApnaChit"
                description="Details on our mission, methodology, and how ApnaChit supports transparent rotating savings records will be published here soon."
              />
            }
          />
          <Route
            path="/contact"
            element={
              <ComingSoonPage
                title="Contact Us"
                description="Support channels and inquiry forms for group organizers and members are currently in progress."
              />
            }
          />
          <Route path="/signin" element={<AuthPage mode="signin" />} />
          <Route path="/signup" element={<AuthPage mode="signup" />} />
          <Route
            path="*"
            element={
              <ComingSoonPage
                title="Page not found"
                description="The page you requested does not exist. Return to the homepage or open the Chit Fund Assistant."
              />
            }
          />
        </Routes>
      </main>
      {!isAssistantRoute && <Footer />}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <AppShell />
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}

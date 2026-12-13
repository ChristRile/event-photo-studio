import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { ThemeProvider } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import theme from './theme';
import SiteLayout from './components/templates/SiteLayout';
import LandingPage from './pages/LandingPage';
import InquiryPage from './pages/InquiryPage';
import DashboardPage from './pages/DashboardPage';
import EventDetailsPage from './pages/EventDetailsPage';
import GuestEventPage from './pages/GuestEventPage';
import NotFoundPage from './pages/NotFoundPage';
import { featuredEvent } from './mocks/events';

import Account from './components/organisms/Account';
import Management from './components/organisms/Management';
import Host from './components/organisms/Host';
import Guest from './components/organisms/Guest';

function GuestRoute() {
  const { eventId } = useParams();
  return <Guest key={eventId} id={eventId} />;
}

function App() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route path="/" element={<Account />} />
          <Route path="/login" element={<Account mode="login" />} />
          <Route path="/forgot" element={<Account mode="forgot" />} />
          <Route path="/reset/:uid/:token" element={<Account mode="reset" />} />
          <Route path="/management" element={<Management />} />
          <Route path="/dashboard" element={<Host />} />
          <Route path="/new" element={<Host view="new" />} />
          <Route path="/host/:id/:step?" element={<Host />} />
          <Route path="/e/:eventId" element={<GuestRoute />} />
          <Route element={<SiteLayout />}>
            <Route path="/sample" element={<LandingPage />} />
            <Route path="/inquire" element={<InquiryPage />} />
            <Route path="/sample/dashboard" element={<DashboardPage />} />
            <Route path="/events" element={<Navigate to={`/events/${featuredEvent.id}`} replace />} />
            <Route path="/events/:eventId" element={<EventDetailsPage />} />
            <Route path="/e" element={<Navigate to={`/sample/e/${featuredEvent.id}`} replace />} />
            <Route path="/sample/e/:eventId" element={<GuestEventPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </ThemeProvider>
  );
}

export default App;

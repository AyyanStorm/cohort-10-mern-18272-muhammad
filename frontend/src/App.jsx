import { Toaster } from 'react-hot-toast';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { NotificationProvider } from './context/NotificationContext.jsx';
import { SocketProvider } from './context/SocketContext.jsx';
import { WorkspaceProvider } from './context/WorkspaceContext.jsx';
import AuthCallback from './pages/AuthCallback.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Forbidden from './pages/Forbidden.jsx';
import AdminLayout, { RequirePermission } from './pages/admin/AdminLayout.jsx';
import AdminOverview from './pages/admin/AdminOverview.jsx';
import AdminUsers from './pages/admin/AdminUsers.jsx';
import AdminUserDetail from './pages/admin/AdminUserDetail.jsx';
import AdminReports from './pages/admin/AdminReports.jsx';
import AdminShares from './pages/admin/AdminShares.jsx';
import AdminAudit from './pages/admin/AdminAudit.jsx';
import AdminAnnouncements from './pages/admin/AdminAnnouncements.jsx';
import AdminSettings from './pages/admin/AdminSettings.jsx';
import AdminSupport from './pages/admin/AdminSupport.jsx';
import Calendar from './pages/Calendar.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import Inbox from './pages/Inbox.jsx';
import Login from './pages/Login.jsx';
import NoteEditor from './pages/NoteEditor.jsx';
import Notifications from './pages/Notifications.jsx';
import Profile from './pages/Profile.jsx';
import Projects from './pages/Projects.jsx';
import PublicShare from './pages/PublicShare.jsx';
import TeamWorkspace from './pages/TeamWorkspace.jsx';
import Developer from './pages/Developer.jsx';
import Automations from './pages/Automations.jsx';
import Integrations from './pages/Integrations.jsx';
import Knowledge from './pages/Knowledge.jsx';
import Productivity from './pages/Productivity.jsx';
import Documents from './pages/Documents.jsx';
import Clips from './pages/Clips.jsx';
import DataTransfer from './pages/DataTransfer.jsx';
import DatabaseViews from './pages/DatabaseViews.jsx';
import Databases from './pages/Databases.jsx';
import KnowledgeGraph from './pages/KnowledgeGraph.jsx';
import Canvas from './pages/Canvas.jsx';
import ResetPassword from './pages/ResetPassword.jsx';
import Signup from './pages/Signup.jsx';
import Tasks from './pages/Tasks.jsx';
import AiStudio from './pages/AiStudio.jsx';
import VerifyEmail from './pages/VerifyEmail.jsx';
import InviteAccept from './pages/InviteAccept.jsx';

function Protected({ children }) {
  return <ProtectedRoute>{children}</ProtectedRoute>;
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <WorkspaceProvider>
            <SocketProvider>
              <NotificationProvider>
              <Routes>
              <Route path="/s/:token" element={<PublicShare />} />
              <Route path="/forbidden" element={<Protected><Forbidden /></Protected>} />
              <Route path="/admin" element={<Protected><AdminLayout /></Protected>}>
                <Route index element={<span />} />
                <Route path="overview" element={<RequirePermission permission="stats:read"><AdminOverview /></RequirePermission>} />
                <Route path="users" element={<RequirePermission permission="users:read_basic"><AdminUsers /></RequirePermission>} />
                <Route path="users/:id" element={<RequirePermission permission="users:read_basic"><AdminUserDetail /></RequirePermission>} />
                <Route path="reports" element={<RequirePermission permission="reports:read"><AdminReports /></RequirePermission>} />
                <Route path="shares" element={<RequirePermission permission="shares:revoke_any"><AdminShares /></RequirePermission>} />
                <Route path="audit" element={<RequirePermission permission="auditlog:read_own"><AdminAudit /></RequirePermission>} />
                <Route path="announcements" element={<RequirePermission permission="announcements:manage"><AdminAnnouncements /></RequirePermission>} />
                <Route path="settings" element={<RequirePermission permission="settings:manage"><AdminSettings /></RequirePermission>} />
                <Route path="support" element={<RequirePermission permission="support_access:request"><AdminSupport /></RequirePermission>} />
                <Route path="*" element={<Forbidden />} />
              </Route>
              <Route path="/login" element={<Login />} />
              <Route path="/signup" element={<Signup />} />
              <Route path="/forgot" element={<ForgotPassword />} />
              <Route path="/reset" element={<ResetPassword />} />
              <Route path="/verify-email" element={<VerifyEmail />} />
              <Route path="/auth/callback" element={<AuthCallback />} />
              <Route path="/invite/:token" element={<Protected><InviteAccept /></Protected>} />
              <Route
                path="/"
                element={
                  <Protected>
                    <Dashboard />
                  </Protected>
                }
              />
              <Route
                path="/notes/new"
                element={
                  <Protected>
                    <NoteEditor />
                  </Protected>
                }
              />
              <Route
                path="/notes/:id"
                element={
                  <Protected>
                    <NoteEditor />
                  </Protected>
                }
              />
              <Route
                path="/integrations"
                element={
                  <Protected>
                    <Integrations />
                  </Protected>
                }
              />
              <Route
                path="/automations"
                element={
                  <Protected>
                    <Automations />
                  </Protected>
                }
              />
              <Route
                path="/developer"
                element={
                  <Protected>
                    <Developer />
                  </Protected>
                }
              />
              <Route
                path="/team"
                element={
                  <Protected>
                    <TeamWorkspace />
                  </Protected>
                }
              />
              <Route
                path="/tasks"
                element={
                  <Protected>
                    <Tasks />
                  </Protected>
                }
              />
              <Route
                path="/knowledge/graph"
                element={
                  <Protected>
                    <KnowledgeGraph />
                  </Protected>
                }
              />
              <Route
                path="/knowledge/canvas"
                element={
                  <Protected>
                    <Canvas />
                  </Protected>
                }
              />
              <Route
                path="/data"
                element={
                  <Protected>
                    <DataTransfer />
                  </Protected>
                }
              />
              <Route
                path="/clips"
                element={
                  <Protected>
                    <Clips />
                  </Protected>
                }
              />
              <Route
                path="/files"
                element={
                  <Protected>
                    <Documents />
                  </Protected>
                }
              />
              <Route
                path="/views"
                element={
                  <Protected>
                    <DatabaseViews />
                  </Protected>
                }
              />
              <Route
                path="/databases"
                element={
                  <Protected>
                    <Databases />
                  </Protected>
                }
              />
              <Route
                path="/productivity"
                element={
                  <Protected>
                    <Productivity />
                  </Protected>
                }
              />
              <Route
                path="/knowledge"
                element={
                  <Protected>
                    <Knowledge />
                  </Protected>
                }
              />
              <Route
                path="/projects"
                element={
                  <Protected>
                    <Projects />
                  </Protected>
                }
              />
              <Route
                path="/calendar"
                element={
                  <Protected>
                    <Calendar />
                  </Protected>
                }
              />
              <Route
                path="/ai"
                element={
                  <Protected>
                    <AiStudio />
                  </Protected>
                }
              />
              <Route
                path="/profile"
                element={
                  <Protected>
                    <Profile />
                  </Protected>
                }
              />
              <Route
                path="/inbox"
                element={
                  <Protected>
                    <Inbox />
                  </Protected>
                }
              />
              <Route
                path="/notifications"
                element={
                  <Protected>
                    <Notifications />
                  </Protected>
                }
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            </NotificationProvider>
            <Toaster
              position="top-right"
              toastOptions={{
                duration: 4000,
                // Theme-aware toast surface so it doesn't stay white in dark mode.
                style: {
                  background: 'var(--surface)',
                  color: 'var(--fg)',
                  border: '1px solid var(--border)',
                },
              }}
            />
            </SocketProvider>
          </WorkspaceProvider>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}

import { Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";
import { AuthProvider } from "@/context/AuthContext";
import ProtectedRoute from "@/components/ProtectedRoute";
import Layout from "@/components/Layout";
import OverviewPage from "@/pages/OverviewPage";
import CalendarPage from "@/pages/CalendarPage";
import SettingsPage from "@/pages/SettingsPage";
import StatementPage from "@/pages/StatementPage";
import LabelsPage from "@/pages/LabelsPage";
import NextDuePage from "@/pages/NextDuePage";
import ProjectsPage from "@/pages/ProjectsPage";
import TasksPage from "@/pages/TasksPage";
import AdsbPage from "@/pages/AdsbPage";
import AdsbItemPage from "@/pages/AdsbItemPage";
import LoginPage from "@/pages/LoginPage";
import ProfilePage from "@/pages/ProfilePage";
import PresenterPage from "@/pages/PresenterPage";

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        {/* Production-meeting presenter — its own full-screen window, outside
            the normal page chrome. Read-only, so viewers may open it too. */}
        <Route
          path="/present"
          element={
            <ProtectedRoute>
              <PresenterPage />
            </ProtectedRoute>
          }
        />
        <Route
          element={
            <ProtectedRoute>
              <Layout />
            </ProtectedRoute>
          }
        >
          <Route path="/" element={<OverviewPage />} />
          <Route path="/calendar" element={<CalendarPage />} />
          <Route
            path="/settings"
            element={
              <ProtectedRoute membersOnly>
                <SettingsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/statement"
            element={
              <ProtectedRoute membersOnly>
                <StatementPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/labels"
            element={
              <ProtectedRoute membersOnly>
                <LabelsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/next-due"
            element={
              <ProtectedRoute membersOnly>
                <NextDuePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/projects"
            element={
              <ProtectedRoute membersOnly>
                <ProjectsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/tasks"
            element={
              <ProtectedRoute membersOnly>
                <TasksPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/compliance"
            element={
              <ProtectedRoute membersOnly>
                <AdsbPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/compliance/item/:id"
            element={
              <ProtectedRoute membersOnly>
                <AdsbItemPage />
              </ProtectedRoute>
            }
          />
          {/* The module was the AD/SB Manager at /adsb until 2026-12-17 —
              old links and bookmarks still land. */}
          <Route path="/adsb" element={<AdsbRedirect />} />
          <Route path="/adsb/item/:id" element={<AdsbRedirect />} />
          {/* Old /aircraft URL — redirect to settings for any bookmarked links. */}
          <Route
            path="/aircraft"
            element={<Navigate to="/settings" replace />}
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute membersOnly>
                <ProfilePage />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </AuthProvider>
  );
}

// /adsb?… → /compliance?…, /adsb/item/:id → /compliance/item/:id.
function AdsbRedirect() {
  const { id } = useParams();
  const { search } = useLocation();
  return <Navigate to={`/compliance${id ? `/item/${id}` : ""}${search}`} replace />;
}

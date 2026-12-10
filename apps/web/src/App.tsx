import { useEffect } from "react";
import { Navigate, Route, Routes } from "react-router-dom";

import ProtectedRoute from "./components/ProtectedRoute";
import AdminHomePage from "./pages/admin/AdminHomePage";
import AuthorHomePage from "./pages/author/AuthorHomePage";
import LoginPage from "./pages/LoginPage";
import InboxPage from "./pages/play/InboxPage";
import PlayHomePage from "./pages/play/PlayHomePage";
import PlayLayout from "./pages/play/PlayLayout";
import ReportPage from "./pages/play/ReportPage";
import RunInboxPage from "./pages/play/RunInboxPage";
import RunPage from "./pages/play/RunPage";
import StartPage from "./pages/play/StartPage";
import RegisterPage from "./pages/RegisterPage";
import { useAuthStore } from "./store/auth";

export default function App() {
  const bootstrap = useAuthStore((state) => state.bootstrap);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      <Route element={<ProtectedRoute />}>
        {/* 学生端 */}
        <Route path="/play" element={<PlayLayout />}>
          <Route index element={<PlayHomePage />} />
          <Route path="inbox" element={<InboxPage />} />
          <Route path="start" element={<StartPage />} />
          <Route path="runs/:runId" element={<RunPage />} />
          <Route path="runs/:runId/inbox" element={<RunInboxPage />} />
          <Route path="runs/:runId/report" element={<ReportPage />} />
        </Route>

        {/* 教师端 / 管理端：路由先按约定固定，功能在后续里程碑接入 */}
        <Route path="/author" element={<AuthorHomePage />} />
        <Route path="/admin" element={<AdminHomePage />} />
      </Route>

      <Route path="*" element={<Navigate to="/play" replace />} />
    </Routes>
  );
}
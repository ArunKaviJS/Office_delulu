import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { SnowBackdrop } from "./components/SnowBackdrop";
import { AdminPage } from "./pages/AdminPage";
import { FinalPage } from "./pages/FinalPage";
import { HomePage } from "./pages/HomePage";
import { ParticipantPage } from "./pages/ParticipantPage";

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <div className="mystery-shell">
        <SnowBackdrop />
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/p/:token" element={<ParticipantPage />} />
          <Route path="/final/:token" element={<FinalPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
};

export default App;

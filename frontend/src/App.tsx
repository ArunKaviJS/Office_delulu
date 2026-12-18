import React, { useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { SnowBackdrop } from "./components/SnowBackdrop";
import { AdminPage } from "./pages/AdminPage";
import { FinalPage } from "./pages/FinalPage";
import { HomePage } from "./pages/HomePage";
import { ParticipantPage } from "./pages/ParticipantPage";
import { UnlockPage } from "./pages/UnlockPage";
import { listenForKonami, restoreRetro, RETRO_EVENT, toggleRetro } from "./utils/retroMode";
import { playChip } from "./utils/sound";
import { haptic, HAPTIC } from "./utils/haptics";

const RetroToast: React.FC = () => {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    restoreRetro();
    const stopKonami = listenForKonami(() => {
      playChip(true, "powerup");
      toggleRetro();
    });
    let t = 0;
    const onChange = (e: Event) => {
      const on = (e as CustomEvent<boolean>).detail;
      haptic(HAPTIC.success);
      setMsg(on ? "★ 8-BIT MODE UNLOCKED ★" : "BACK TO 2026");
      window.clearTimeout(t);
      t = window.setTimeout(() => setMsg(null), 2600);
    };
    window.addEventListener(RETRO_EVENT, onChange);
    return () => {
      stopKonami();
      window.removeEventListener(RETRO_EVENT, onChange);
      window.clearTimeout(t);
    };
  }, []);
  return msg ? (
    <div className="retro-toast" role="status">
      {msg}
    </div>
  ) : null;
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <div className="mystery-shell">
        <SnowBackdrop />
        <RetroToast />
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/p/:token" element={<ParticipantPage />} />
          <Route path="/unlock/:token" element={<UnlockPage />} />
          <Route path="/final/:token" element={<FinalPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
};

export default App;

import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles/theme.css";

// A little something for the colleagues who open DevTools.
if (typeof console !== "undefined") {
  console.log(
    "%c\n   *\n  ***\n *****    NORTH POLE SYSTEMS\n*******   Debug console v1.225\n  |||\n",
    "color:#6dff9e;font-family:monospace;font-size:12px;text-shadow:0 0 6px #6dff9e"
  );
  console.log(
    "%cCurious one, aren't you? Old arcade machines hid secrets behind a famous 10-key cheat code. Try it on this page. 🎮",
    "color:#f5df96;font-size:12px"
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

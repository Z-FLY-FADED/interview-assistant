import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./appearance.css";
import "./style.css";
import "./overlay.css";
import "./connection.css";
import "./profile.css";
import "./speech.css";
import "./capture-attachment.css";
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

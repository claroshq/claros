/**
 * Claros dashboard SPA entry point.
 */
import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router-dom";
import App from "./App.js";
import { queryClient } from "./query-client.js";
import { installDoubleClickGuard } from "./lib/double-click-guard.js";
import { installTruncationTitles } from "./lib/truncation-titles.js";
import "@fontsource-variable/instrument-sans";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/quicksand";
import "./index.css";

const root = document.getElementById("root");
if (!root) throw new Error("No #root element found");

installDoubleClickGuard();
installTruncationTitles();

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);

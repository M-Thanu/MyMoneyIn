import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { MotionConfig } from "motion/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@fontsource-variable/inter";
import "@fontsource-variable/playfair-display";
import "@fontsource-variable/playfair-display/wght-italic.css";
import "./styles/main.css";
import App from "./App";
import { retryDelay, retryPolicy } from "./services/api";

// A scale-from-zero backend can take tens of seconds; back off on gateway errors only.
const client = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      retry: retryPolicy(1),
      retryDelay,
      refetchOnWindowFocus: false,
    },
    mutations: { retry: retryPolicy(), retryDelay },
  },
});
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={client}>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </QueryClientProvider>
    </MotionConfig>
  </StrictMode>,
);

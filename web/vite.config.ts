import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const localServer = {
  host: "127.0.0.1",
  strictPort: true,
  proxy: {
    "/catalog": "http://127.0.0.1:8000",
    "/identify": "http://127.0.0.1:8000",
    "/places": "http://127.0.0.1:8000",
    "/forecast": "http://127.0.0.1:8000",
    "/community": "http://127.0.0.1:8000",
    "/health": "http://127.0.0.1:8000",
    "/guide": "http://127.0.0.1:8000",
    "/example": "http://127.0.0.1:8000",
    "/classes": "http://127.0.0.1:8000",
    "/predict": "http://127.0.0.1:8000",
    "/sample": "http://127.0.0.1:8000",
    "/feedback": "http://127.0.0.1:8000",
  },
};

export default defineConfig({
  plugins: [react()],
  server: localServer,
  preview: localServer,
});

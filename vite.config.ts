import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  vite: {
    server: {
      proxy: {
        "/~oauth": {
          target: "https://id-preview--5d93e98b-a005-4e62-bc75-2fa3424d4623.lovable.app",
          changeOrigin: true,
        },
      },
    },
  },
});

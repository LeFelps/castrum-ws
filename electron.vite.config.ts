import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, externalizeDepsPlugin } from "electron-vite";

export default defineConfig({
  main: {
    define: {
      "process.env.CASTRUM_BUILD_CLIENT": JSON.stringify(
        process.env.CASTRUM_GITHUB_CLIENT_ID?.trim() || "Ov23lix73qG4Eq3KNViB"
      ),
    },
    plugins: [externalizeDepsPlugin({ exclude: ["isomorphic-git"] })],
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, "electron/main.ts"),
        },
      },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, "electron/preload.ts"),
        },
      },
    },
  },
  renderer: {
    root: ".",
    resolve: {
      alias: {
        "@": resolve(__dirname, "src"),
      },
    },
    plugins: [react(), tailwindcss()],
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, "index.html"),
          audioHost: resolve(__dirname, "audio-host.html"),
        },
      },
    },
  },
});

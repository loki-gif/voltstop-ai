import { defineConfig } from "vite";
const proxy = {
  "/api": { target: "http://127.0.0.1:8000", ws: true, changeOrigin: true },
};
export default defineConfig({
  resolve: {
    extensions: [
      ".web.tsx",
      ".web.ts",
      ".web.js",
      ".mjs",
      ".js",
      ".ts",
      ".tsx",
      ".jsx",
      ".json",
    ],
    alias: [
      { find: /^react-native$/, replacement: "react-native-web" },
      {
        find: "@react-native/assets-registry/registry",
        replacement: "react-native-web/dist/modules/AssetRegistry",
      },
    ],
    dedupe: ["react", "react-dom"],
  },
  optimizeDeps: {
    exclude: ["react-native-svg"],
    esbuildOptions: {
      resolveExtensions: [
        ".web.js",
        ".js",
        ".mjs",
        ".ts",
        ".tsx",
        ".jsx",
        ".json",
      ],
    },
  },
  ssr: { noExternal: ["lucide-react-native", "react-native-svg"] },
  build: {
    rollupOptions: {
      onwarn(warn, log) {
        if (warn.code !== "MODULE_LEVEL_DIRECTIVE") log(warn);
      },
    },
  },
  define: { __DEV__: false },
  server: { host: "127.0.0.1", proxy },
  preview: { host: "127.0.0.1", proxy },
});

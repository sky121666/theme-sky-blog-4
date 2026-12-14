import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
import { haloThemePlugin } from "@halo-dev/vite-plugin-halo-theme";

export default defineConfig({
  plugins: [tailwindcss(), haloThemePlugin()],
});

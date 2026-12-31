import {defineConfig} from "vite";
import {fileURLToPath} from "node:url";
export default defineConfig({
 define:{"process.env.NODE_ENV":JSON.stringify("production")},
 build:{target:"es2020",outDir:"../ui/motion",emptyOutDir:false,
 lib:{entry:fileURLToPath(new URL("./src/asistente.tsx",import.meta.url)),name:"AuxAyudaVista",formats:["iife"],fileName:()=>"asistente-v1.js"}}
});

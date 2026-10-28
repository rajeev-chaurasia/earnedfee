import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

// The public site has no server: the same rules code runs in the visitor's browser.
rmSync("dist", { recursive: true, force: true });
for (const dir of ["dist/app", "dist/src"]) mkdirSync(dir, { recursive: true });
for (const file of ["index.html", "style.css", "app.js", "icons.js"]) cpSync(`app/${file}`, `dist/${file}`);
for (const file of ["sample.json", "recorded.json"]) cpSync(`app/${file}`, `dist/app/${file}`);
for (const file of ["app/demo", "app/product", "src/engine", "src/checks", "src/checker", "src/rules"]) {
  writeFileSync(`dist/${file}.js`, stripTypeScriptTypes(readFileSync(`${file}.ts`, "utf8")).replace(/(from "\.[^"]+)\.ts"/g, '$1.js"'));
}
writeFileSync("dist/ask.js", 'export { ask } from "./app/demo.js";\n');

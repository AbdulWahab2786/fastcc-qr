import { spawnSync } from "node:child_process";
import path from "node:path";

const loaderSource = `
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const rootDir = ${JSON.stringify(process.cwd())};

export async function resolve(specifier, context, nextResolve) {
  let target = specifier;
  if (specifier.startsWith("@/")) {
    target = path.join(rootDir, "src", specifier.slice(2));
  } else if (
    (specifier.startsWith("./") || specifier.startsWith("../")) &&
    context.parentURL &&
    context.parentURL.startsWith("file://")
  ) {
    const parentDir = path.dirname(fileURLToPath(context.parentURL));
    target = path.resolve(parentDir, specifier);
  } else if (specifier === "next/server") {
    return nextResolve("next/server.js", context);
  } else if (specifier === "next/headers") {
    return nextResolve("next/headers.js", context);
  } else {
    return nextResolve(specifier, context);
  }

  const candidates = [
    target,
    target + ".ts",
    target + ".tsx",
    path.join(target, "index.ts"),
    path.join(target, "index.tsx"),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return nextResolve(pathToFileURL(candidate).href, context);
    }
  }

  return nextResolve(specifier, context);
}
`;

const loaderUrl = `data:text/javascript;base64,${Buffer.from(loaderSource, "utf8").toString("base64")}`;
const registerScript = `import { register } from "node:module"; register(${JSON.stringify(loaderUrl)});`;
const registerUrl = `data:text/javascript;base64,${Buffer.from(registerScript, "utf8").toString("base64")}`;

const res = spawnSync(
  process.execPath,
  ["--import", registerUrl, "--test", path.join(process.cwd(), "scripts", "eval-ipqc-switch-and-agent.ts")],
  { stdio: "inherit" },
);

process.exit(res.status ?? 1);

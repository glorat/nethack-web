// Adds the app's own notices to its build's third-party-licenses.txt: what the app adds, then each Rust crate's
// licence from cargo-about, which stops here if a crate's licence isn't accepted in src-tauri/about.toml.
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";

const crates = execFileSync("cargo", ["about", "generate", "--fail", "--manifest-path", "src-tauri/Cargo.toml", "-c", "src-tauri/about.toml", "src-tauri/about.hbs"], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
appendFileSync("dist-app/third-party-licenses.txt", `\n${readFileSync("licenses/app.txt", "utf8")}${crates}`);

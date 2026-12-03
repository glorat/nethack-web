// Adds the app's own notices to its build's third-party-licenses.txt: what the app adds, each Rust crate's licence from
// cargo-about (which stops here if a crate's licence isn't accepted in src-tauri/about.toml), then, when building the
// AppImage, the licences of the libraries it carries (scripts/build-app.sh).
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";

const crates = execFileSync("cargo", ["about", "generate", "--fail", "--manifest-path", "src-tauri/Cargo.toml", "-c", "src-tauri/about.toml", "src-tauri/about.hbs"], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
const libraries = process.env.NETHACK_BUNDLED_LIBRARIES;
appendFileSync("dist-app/third-party-licenses.txt", `\n${readFileSync("licenses/app.txt", "utf8")}${crates}${libraries ? `\n${readFileSync(libraries, "utf8")}` : ""}`);

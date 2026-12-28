#!/usr/bin/env node

// Packages a clean .vsix with --no-dependencies and publishes it to the VS Code
// Marketplace (and optionally OpenVSX if OVSX_PAT is configured) with network
// hardening (scripts/vsce-network-fix.cjs) and exponential-backoff retries on
// transient socket errors such as read ECONNRESET.
//
// Usage:
//   node scripts/publish-marketplace.mjs                  # release channel
//   node scripts/publish-marketplace.mjs --pre-release    # pre-release channel
//   node scripts/publish-marketplace.mjs --package-only   # build .vsix without uploading
//   node scripts/publish-marketplace.mjs --skip-package   # publish existing .vsix without rebuilding

import { spawnSync } from "node:child_process"
import { copyFileSync, existsSync, readFileSync, rmSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const repoRoot = path.resolve(__dirname, "..")
const networkFixPath = path.join(__dirname, "vsce-network-fix.cjs")

const isPrerelease = process.argv.includes("--pre-release")
const isPackageOnly = process.argv.includes("--package-only")
const skipPackage = process.argv.includes("--skip-package")
const skipOvsx = process.argv.includes("--skip-ovsx") || !process.env.OVSX_PAT

function getCliArgValue(flag) {
	const idx = process.argv.indexOf(flag)
	if (idx !== -1 && idx + 1 < process.argv.length) {
		return process.argv[idx + 1]
	}
	const prefix = `${flag}=`
	const entry = process.argv.find((arg) => arg.startsWith(prefix))
	return entry ? entry.slice(prefix.length) : undefined
}

const cliPat = getCliArgValue("--pat")

const readmePath = path.join(repoRoot, "README.md")
const marketplaceReadmePath = path.join(repoRoot, "README.marketplace.md")
const backupReadmePath = path.join(repoRoot, ".README.publish-backup.md")

function swapInMarketplaceReadme() {
	if (!existsSync(marketplaceReadmePath) || !existsSync(readmePath)) {
		return { swapped: false }
	}
	copyFileSync(readmePath, backupReadmePath)
	copyFileSync(marketplaceReadmePath, readmePath)
	return { swapped: true }
}

function restoreReadme(state) {
	if (!state?.swapped) {
		return
	}
	try {
		if (existsSync(backupReadmePath)) {
			copyFileSync(backupReadmePath, readmePath)
			rmSync(backupReadmePath, { force: true })
		}
	} catch (err) {
		console.error(`[publish-marketplace] Failed to restore README.md: ${err.message}`)
	}
}

function sleepSync(ms) {
	Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

function resolveLocalBin(pkgName, binName) {
	try {
		const pkgJsonPath = path.join(repoRoot, "node_modules", ...pkgName.split("/"), "package.json")
		if (!existsSync(pkgJsonPath)) {
			return null
		}
		const pkgJson = JSON.parse(readFileSync(pkgJsonPath, "utf8"))
		const binEntry = typeof pkgJson.bin === "string" ? pkgJson.bin : pkgJson.bin?.[binName]
		if (!binEntry) {
			return null
		}
		const resolved = path.resolve(path.dirname(pkgJsonPath), binEntry)
		return existsSync(resolved) ? resolved : null
	} catch {
		return null
	}
}

function buildVsceInvocation(vsceArgs) {
	const localVsceBin = resolveLocalBin("@vscode/vsce", "vsce")
	if (localVsceBin && existsSync(networkFixPath)) {
		return {
			cmd: process.execPath,
			args: ["--require", networkFixPath, localVsceBin, ...vsceArgs],
			useShell: false,
		}
	}
	return {
		cmd: "npx",
		args: ["vsce", ...vsceArgs],
		useShell: process.platform === "win32",
	}
}

function runWithRetry(label, invocation, options = {}) {
	const { maxAttempts = 4, tlsFallbackOnRetry = false, baseDelayMs = 3000 } = options
	for (let attempt = 1; attempt <= maxAttempts; attempt++) {
		const useTls12Fallback = tlsFallbackOnRetry && attempt >= 2 && !process.env.VSCE_TLS_MAX_VERSION
		console.log(
			`[publish-marketplace] ${label} (attempt ${attempt}/${maxAttempts}${useTls12Fallback ? ", TLS 1.2 fallback" : ""})...`,
		)

		const env = {
			...process.env,
			NODE_OPTIONS: [process.env.NODE_OPTIONS, "--dns-result-order=ipv4first"].filter(Boolean).join(" "),
			...(useTls12Fallback ? { VSCE_TLS_MAX_VERSION: "TLSv1.2" } : {}),
		}

		const res = spawnSync(invocation.cmd, invocation.args, {
			cwd: repoRoot,
			stdio: "inherit",
			shell: invocation.useShell,
			env,
		})

		if (res.status === 0) {
			return
		}
		if (attempt < maxAttempts) {
			const delayMs = baseDelayMs * 2 ** (attempt - 1)
			console.warn(
				`[publish-marketplace] ${label} failed (exit ${res.status ?? "unknown"}). Retrying in ${delayMs / 1000}s...`,
			)
			sleepSync(delayMs)
		} else {
			throw new Error(`${label} failed after ${maxAttempts} attempts (exit ${res.status ?? "unknown"})`)
		}
	}
}

const pkg = JSON.parse(readFileSync(path.join(repoRoot, "package.json"), "utf8"))
const vsixFilename = `${pkg.name}-${pkg.version}.vsix`
const vsixPath = path.join(repoRoot, vsixFilename)

const swapState = skipPackage ? { swapped: false } : swapInMarketplaceReadme()

const cleanupOnSignal = (exitCode) => () => {
	restoreReadme(swapState)
	process.exit(exitCode)
}
process.on("SIGINT", cleanupOnSignal(130))
process.on("SIGTERM", cleanupOnSignal(143))

try {
	if (!skipPackage) {
		const packageArgs = [
			"package",
			"--no-dependencies",
			"--allow-package-secrets",
			"sendgrid",
			"--out",
			vsixPath,
		]
		if (isPrerelease) {
			packageArgs.push("--pre-release")
		}

		runWithRetry("Packaging VSIX", buildVsceInvocation(packageArgs), { maxAttempts: 2 })
	} else if (!existsSync(vsixPath)) {
		throw new Error(`--skip-package was specified, but ${vsixPath} does not exist.`)
	}

	if (!isPackageOnly) {
		const publishArgs = [
			"publish",
			"--packagePath",
			vsixPath,
			"--no-dependencies",
			"--allow-package-secrets",
			"sendgrid",
		]
		if (isPrerelease) {
			publishArgs.push("--pre-release")
		}
		if (cliPat) {
			publishArgs.push("--pat", cliPat)
		}

		runWithRetry("Publishing VSIX to VS Code Marketplace", buildVsceInvocation(publishArgs), {
			maxAttempts: 5,
			tlsFallbackOnRetry: true,
		})

		if (!skipOvsx) {
			const ovsxArgs = ["ovsx", "publish", vsixPath]
			if (isPrerelease) {
				ovsxArgs.push("--pre-release")
			}
			runWithRetry(
				"Publishing VSIX to OpenVSX",
				{ cmd: "npx", args: ovsxArgs, useShell: process.platform === "win32" },
				{ maxAttempts: 3 },
			)
		}
	}
} finally {
	restoreReadme(swapState)
}
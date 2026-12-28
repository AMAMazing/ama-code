"use strict"

// Preloaded into vsce via `node --require scripts/vsce-network-fix.cjs` to prevent
// transient `read ECONNRESET` errors when uploading VSIX packages to the VS Code
// Marketplace on Node 20+/26+ (especially on Windows):
//   1. Forces IPv4 DNS resolution and disables Happy Eyeballs (autoSelectFamily).
//   2. Disables HTTP keep-alive socket pooling on global agents so updateExtension()
//      never reuses a stale TLS socket from getExtension().
//   3. Enables TCP-level keep-alive probes (15s) so NAT/firewalls/load balancers do
//      not reset the connection while Marketplace scans the uploaded VSIX.
//   4. Sets an explicit Content-Length header on fs.ReadStream uploads in
//      typed-rest-client instead of streaming Transfer-Encoding: chunked.
//   5. Supports optional TLS 1.2 cap via VSCE_TLS_MAX_VERSION on retry attempts.

const dns = require("node:dns")
const fs = require("node:fs")
const http = require("node:http")
const https = require("node:https")
const Module = require("node:module")
const net = require("node:net")

if (typeof dns.setDefaultResultOrder === "function") {
	dns.setDefaultResultOrder("ipv4first")
}
if (typeof net.setDefaultAutoSelectFamily === "function") {
	net.setDefaultAutoSelectFamily(false)
}

if (http.globalAgent) {
	http.globalAgent.keepAlive = false
}
if (https.globalAgent) {
	https.globalAgent.keepAlive = false
}

const tlsMaxVersion = process.env.VSCE_TLS_MAX_VERSION || undefined
const noKeepAliveHttpAgent = new http.Agent({ keepAlive: false })
const noKeepAliveHttpsAgent = new https.Agent({
	keepAlive: false,
	...(tlsMaxVersion ? { maxVersion: tlsMaxVersion } : {}),
})

function hasHeader(headers, targetLower) {
	return Object.keys(headers).some((key) => key.toLowerCase() === targetLower)
}

function enhanceRequestOptions(opts, isHttps) {
	if (!opts || typeof opts !== "object") {
		return opts
	}

	const next = { ...opts }
	const headers = { ...(next.headers || {}) }

	if (!hasHeader(headers, "connection")) {
		headers.Connection = "close"
	}
	next.headers = headers

	if (next.family == null) {
		next.family = 4
	}

	const defaultAgent = isHttps ? https.globalAgent : http.globalAgent
	if (!next.agent || next.agent === defaultAgent) {
		next.agent = isHttps ? noKeepAliveHttpsAgent : noKeepAliveHttpAgent
	} else if (isHttps && tlsMaxVersion && !next.maxVersion) {
		next.maxVersion = tlsMaxVersion
	}

	return next
}

function wrapRequest(origFn, isHttps) {
	return function patchedRequest(first, second, third) {
		let req
		if (typeof first === "string" || first instanceof URL) {
			if (typeof second === "function" || second === undefined) {
				req = origFn(first, enhanceRequestOptions({}, isHttps), second)
			} else {
				req = origFn(first, enhanceRequestOptions(second, isHttps), third)
			}
		} else {
			req = origFn(enhanceRequestOptions(first, isHttps), second)
		}

		req.on("socket", (sock) => {
			if (typeof sock.setKeepAlive === "function") {
				sock.setKeepAlive(true, 15_000)
			}
			if (typeof sock.setNoDelay === "function") {
				sock.setNoDelay(true)
			}
		})

		return req
	}
}

const origHttpsRequest = https.request.bind(https)
const origHttpRequest = http.request.bind(http)
https.request = wrapRequest(origHttpsRequest, true)
http.request = wrapRequest(origHttpRequest, false)

const PATCHED_HTTP_CLIENT = Symbol.for("ama-code.vsce-network-fix.http-client")
const MIN_UPLOAD_TIMEOUT_MS = 10 * 60_000

function patchTypedRestHttpClient(exportsObj) {
	const HttpClient = exportsObj && exportsObj.HttpClient
	if (!HttpClient || !HttpClient.prototype || HttpClient.prototype[PATCHED_HTTP_CLIENT]) {
		return
	}

	const origRequestRawWithCallback = HttpClient.prototype.requestRawWithCallback
	if (typeof origRequestRawWithCallback !== "function") {
		return
	}

	HttpClient.prototype[PATCHED_HTTP_CLIENT] = true
	HttpClient.prototype.requestRawWithCallback = function patchedRequestRawWithCallback(info, data, onResult) {
		if (!this._socketTimeout || this._socketTimeout < MIN_UPLOAD_TIMEOUT_MS) {
			this._socketTimeout = MIN_UPLOAD_TIMEOUT_MS
		}
		if (!this._allowRetries) {
			this._allowRetries = true
			this._maxRetries = Math.max(this._maxRetries || 0, 3)
		}

		if (
			data &&
			typeof data !== "string" &&
			typeof data.pipe === "function" &&
			typeof data.path === "string" &&
			info &&
			info.options &&
			info.options.headers &&
			!hasHeader(info.options.headers, "content-length")
		) {
			try {
				const stat = fs.statSync(data.path)
				if (stat.isFile() && Number.isFinite(stat.size)) {
					info.options.headers["content-length"] = stat.size
				}
			} catch {
				// Fall back to chunked transfer if the file path cannot be stat'd.
			}
		}

		return origRequestRawWithCallback.call(this, info, data, onResult)
	}
}

const origLoad = Module._load
Module._load = function patchedModuleLoad(request, parent, isMain) {
	const loaded = origLoad.apply(this, arguments)
	if (
		typeof request === "string" &&
		(request.includes("typed-rest-client") || request.endsWith("HttpClient") || request.endsWith("HttpClient.js"))
	) {
		patchTypedRestHttpClient(loaded)
	}
	return loaded
}
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import * as zlib from "node:zlib"
import {
	getFallbackTalkToLlmCatalog,
	parseTalkToLlmSource,
	type TalkToLlmCatalog,
	type TalkToLlmModelsState,
} from "@shared/talktollmModels"
import axios from "axios"
import { HostProvider } from "@/hosts/host-provider"
import { getAxiosSettings } from "@/shared/net"
import { Logger } from "@/shared/services/Logger"

const PYPI_JSON_URL = "https://pypi.org/pypi/talktollm/json"
const CACHE_FILE_NAME = "talktollm-models-cache.json"

interface PypiFileEntry {
	packagetype?: string
	url?: string
	yanked?: boolean
}

interface PypiPackageJson {
	info?: { version?: string }
	urls?: PypiFileEntry[]
}

let inMemoryCatalog: TalkToLlmCatalog | null = null
let inFlightSync: Promise<TalkToLlmCatalog> | null = null

function getCacheFilePath(): string {
	try {
		if (HostProvider.isInitialized()) {
			return path.join(HostProvider.get().globalStorageFsPath, CACHE_FILE_NAME)
		}
	} catch {
		// Fall back to temp dir
	}
	return path.join(os.tmpdir(), `ama-code-${CACHE_FILE_NAME}`)
}

export function loadCachedTalkToLlmCatalog(): TalkToLlmCatalog | null {
	if (inMemoryCatalog) {
		return inMemoryCatalog
	}
	try {
		const cachePath = getCacheFilePath()
		if (!fs.existsSync(cachePath)) {
			return null
		}
		const raw = fs.readFileSync(cachePath, "utf8")
		const parsed = JSON.parse(raw) as Partial<TalkToLlmCatalog>
		if (
			!parsed ||
			typeof parsed.version !== "string" ||
			!Array.isArray(parsed.topModels) ||
			!Array.isArray(parsed.aiStudioModels)
		) {
			return null
		}
		const catalog: TalkToLlmCatalog = {
			version: parsed.version,
			fetchedAt: typeof parsed.fetchedAt === "number" ? parsed.fetchedAt : 0,
			source: "cache",
			topModels: parsed.topModels,
			aiStudioModels: parsed.aiStudioModels,
			legacyMapping: parsed.legacyMapping && typeof parsed.legacyMapping === "object" ? parsed.legacyMapping : {},
		}
		inMemoryCatalog = catalog
		return catalog
	} catch {
		return null
	}
}

function saveCachedTalkToLlmCatalog(catalog: TalkToLlmCatalog): void {
	inMemoryCatalog = catalog
	try {
		const cachePath = getCacheFilePath()
		fs.mkdirSync(path.dirname(cachePath), { recursive: true })
		fs.writeFileSync(cachePath, JSON.stringify(catalog, null, 2), "utf8")
	} catch (error) {
		Logger.warn("[talktollmCatalog] Failed to persist cache:", error)
	}
}

function extractPythonFilesFromWheel(wheelBytes: Buffer): string[] {
	const eocdSig = Buffer.from([0x50, 0x4b, 0x05, 0x06])
	const minOffset = Math.max(0, wheelBytes.length - 65557)
	const eocdOffset = wheelBytes.lastIndexOf(eocdSig)
	if (eocdOffset === -1 || eocdOffset < minOffset) {
		throw new Error("Invalid wheel archive (EOCD not found)")
	}

	const cdCount = wheelBytes.readUInt16LE(eocdOffset + 10)
	let offset = wheelBytes.readUInt32LE(eocdOffset + 16)
	const pySources: string[] = []

	for (let entry = 0; entry < cdCount && offset + 46 <= wheelBytes.length; entry++) {
		if (
			wheelBytes[offset] !== 0x50 ||
			wheelBytes[offset + 1] !== 0x4b ||
			wheelBytes[offset + 2] !== 0x01 ||
			wheelBytes[offset + 3] !== 0x02
		) {
			break
		}
		const compressionMethod = wheelBytes.readUInt16LE(offset + 10)
		const compressedSize = wheelBytes.readUInt32LE(offset + 20)
		const nameLen = wheelBytes.readUInt16LE(offset + 28)
		const extraLen = wheelBytes.readUInt16LE(offset + 30)
		const commentLen = wheelBytes.readUInt16LE(offset + 32)
		const localHeaderOffset = wheelBytes.readUInt32LE(offset + 42)
		const fileName = wheelBytes.subarray(offset + 46, offset + 46 + nameLen).toString("utf8")
		offset += 46 + nameLen + extraLen + commentLen

		if (!fileName.endsWith(".py") || fileName.includes(".dist-info/")) {
			continue
		}
		if (localHeaderOffset + 30 > wheelBytes.length) {
			continue
		}
		const localNameLen = wheelBytes.readUInt16LE(localHeaderOffset + 26)
		const localExtraLen = wheelBytes.readUInt16LE(localHeaderOffset + 28)
		const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen
		const dataEnd = dataStart + compressedSize
		if (dataEnd > wheelBytes.length) {
			continue
		}

		const compressedSlice = wheelBytes.subarray(dataStart, dataEnd)
		let rawBytes: Buffer
		if (compressionMethod === 0) {
			rawBytes = compressedSlice
		} else if (compressionMethod === 8) {
			rawBytes = zlib.inflateRawSync(compressedSlice)
		} else {
			continue
		}
		const text = rawBytes.toString("utf8")
		if (fileName.endsWith("__init__.py")) {
			pySources.unshift(text)
		} else {
			pySources.push(text)
		}
	}

	return pySources
}

function extractPythonFilesFromTarGz(targzBytes: Buffer): string[] {
	const tarBytes = zlib.gunzipSync(targzBytes)
	const pySources: string[] = []
	let offset = 0

	while (offset + 512 <= tarBytes.length) {
		const header = tarBytes.subarray(offset, offset + 512)
		if (header.every((b) => b === 0)) {
			break
		}
		const nameRaw = header.subarray(0, 100).toString("utf8").replace(/\0.*$/, "")
		const sizeRaw = header.subarray(124, 136).toString("utf8").replace(/\0.*$/, "").trim()
		const typeFlag = header[156]
		const size = sizeRaw ? Number.parseInt(sizeRaw, 8) : 0
		offset += 512

		if (Number.isFinite(size) && size > 0 && offset + size <= tarBytes.length) {
			const isRegularFile = typeFlag === 0 || typeFlag === 48
			if (isRegularFile && nameRaw.endsWith(".py") && !nameRaw.endsWith("setup.py")) {
				const text = tarBytes.subarray(offset, offset + size).toString("utf8")
				if (nameRaw.endsWith("__init__.py")) {
					pySources.unshift(text)
				} else {
					pySources.push(text)
				}
			}
		}

		const paddedSize = Math.ceil((Number.isFinite(size) ? size : 0) / 512) * 512
		offset += paddedSize
	}

	return pySources
}

async function fetchLatestFromPypi(forceRefresh: boolean): Promise<TalkToLlmCatalog> {
	const cached = loadCachedTalkToLlmCatalog()
	const axiosSettings = getAxiosSettings()

	const metaResp = await axios.get<PypiPackageJson>(PYPI_JSON_URL, {
		...axiosSettings,
		timeout: 15000,
		headers: { Accept: "application/json" },
	})
	const latestVersion = metaResp.data?.info?.version?.trim()
	if (!latestVersion) {
		throw new Error("PyPI metadata missing talktollm version")
	}

	if (!forceRefresh && cached && cached.version === latestVersion && cached.aiStudioModels.length > 0) {
		const refreshed: TalkToLlmCatalog = {
			...cached,
			fetchedAt: Date.now(),
			source: "pypi",
		}
		saveCachedTalkToLlmCatalog(refreshed)
		return refreshed
	}

	const files = (metaResp.data?.urls || []).filter((f) => !f.yanked && typeof f.url === "string")
	const wheelEntry = files.find((f) => f.packagetype === "bdist_wheel")
	const sdistEntry = files.find((f) => f.packagetype === "sdist")
	const targetEntry = wheelEntry || sdistEntry
	if (!targetEntry?.url) {
		throw new Error(`No downloadable archive found for talktollm ${latestVersion}`)
	}

	const archiveResp = await axios.get<ArrayBuffer>(targetEntry.url, {
		...axiosSettings,
		timeout: 20000,
		responseType: "arraybuffer",
	})
	const bytes = Buffer.from(archiveResp.data)
	const pySources =
		targetEntry.packagetype === "bdist_wheel"
			? extractPythonFilesFromWheel(bytes)
			: extractPythonFilesFromTarGz(bytes)

	for (const src of pySources) {
		const parsed = parseTalkToLlmSource(src, latestVersion)
		if (parsed) {
			saveCachedTalkToLlmCatalog(parsed)
			return parsed
		}
	}

	if (pySources.length > 1) {
		const merged = parseTalkToLlmSource(pySources.join("\n"), latestVersion)
		if (merged) {
			saveCachedTalkToLlmCatalog(merged)
			return merged
		}
	}

	throw new Error(`Could not locate model definitions inside talktollm ${latestVersion}`)
}

export async function getLatestTalkToLlmModelsState(forceRefresh = false): Promise<TalkToLlmModelsState> {
	try {
		if (!inFlightSync || forceRefresh) {
			inFlightSync = fetchLatestFromPypi(forceRefresh).finally(() => {
				inFlightSync = null
			})
		}
		const catalog = await inFlightSync
		return {
			catalog,
			syncing: false,
		}
	} catch (error) {
		const msg = error instanceof Error ? error.message : String(error)
		Logger.warn("[talktollmCatalog] Failed to sync talktollm models from PyPI:", msg)
		return {
			catalog: loadCachedTalkToLlmCatalog() || getFallbackTalkToLlmCatalog(),
			syncing: false,
			error: msg,
		}
	}
}
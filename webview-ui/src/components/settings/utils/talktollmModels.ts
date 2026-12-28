import type { TalkToLlmCatalog } from "@shared/talktollmModels"

export {
	buildCatalogFromMaps,
	getFallbackTalkToLlmCatalog,
	parseTalkToLlmSource,
	type TalkToLlmCatalog,
	type TalkToLlmModelsState,
	type TalkToLlmSubModel,
	type TalkToLlmTopModel,
} from "@shared/talktollmModels"

const CACHE_STORAGE_KEY = "amaCode.talktollm.catalog.v1"

export function getCachedTalkToLlmCatalog(): TalkToLlmCatalog | null {
	try {
		const raw = localStorage.getItem(CACHE_STORAGE_KEY)
		if (!raw) {
			return null
		}
		const parsed = JSON.parse(raw) as Partial<TalkToLlmCatalog>
		if (
			!parsed ||
			typeof parsed.version !== "string" ||
			!Array.isArray(parsed.topModels) ||
			!Array.isArray(parsed.aiStudioModels)
		) {
			return null
		}
		return {
			version: parsed.version,
			fetchedAt: typeof parsed.fetchedAt === "number" ? parsed.fetchedAt : 0,
			source: "cache",
			topModels: parsed.topModels,
			aiStudioModels: parsed.aiStudioModels,
			legacyMapping: parsed.legacyMapping && typeof parsed.legacyMapping === "object" ? parsed.legacyMapping : {},
		}
	} catch {
		return null
	}
}

export function saveCachedTalkToLlmCatalog(catalog: TalkToLlmCatalog): void {
	try {
		localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(catalog))
	} catch {
		// Ignore localStorage quota/availability errors
	}
}
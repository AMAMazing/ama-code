export interface TalkToLlmSubModel {
	value: string
	label: string
	aliases: string[]
	url?: string
	cascadeIndex?: number
}

export interface TalkToLlmTopModel {
	id: string
	label: string
	aliases: string[]
	url?: string
}

export interface TalkToLlmCatalog {
	version: string
	fetchedAt: number
	source: "pypi" | "cache" | "fallback"
	topModels: TalkToLlmTopModel[]
	aiStudioModels: TalkToLlmSubModel[]
	legacyMapping: Record<string, string>
}

export interface TalkToLlmModelsState {
	catalog: TalkToLlmCatalog
	syncing: boolean
	error?: string
}

const FALLBACK_URLS: Record<string, string> = {
	deepseek: "https://chat.deepseek.com/",
	gemini: "https://gemini.google.com/app",
	"aistudio-helium": "https://aistudio.google.com/prompts/new_chat?model=gemini-helium",
	"aistudio-neon": "https://aistudio.google.com/prompts/new_chat?model=gemini-4-neon",
	"aistudio-hydrogen": "https://aistudio.google.com/prompts/new_chat?model=gemini-4-hydrogen",
	"aistudio-pro": "https://aistudio.google.com/prompts/new_chat?model=gemini-pro-latest",
	"aistudio-flash": "https://aistudio.google.com/prompts/new_chat?model=gemini-flash-latest",
	"aistudio-flash-lite": "https://aistudio.google.com/prompts/new_chat?model=gemini-flash-lite-latest",
	nanobanana: "https://aistudio.google.com/prompts/new_chat?model=gemini-2.5-flash-image-preview",
}

const FALLBACK_CASCADE_CHAIN = [
	"aistudio-neon",
	"aistudio-helium",
	"aistudio-hydrogen",
	"aistudio-pro",
	"aistudio-flash",
	"aistudio-flash-lite",
]

const FALLBACK_LEGACY_MAPPING: Record<string, string> = {
	aistudio: "aistudio-pro",
	aistudio_flash: "aistudio-flash",
	"gemini-3.1-flash-lite-preview": "aistudio-flash-lite",
	"gemini-helium": "aistudio-helium",
	"gemini-4-neon": "aistudio-neon",
	"gemini-4-hydrogen": "aistudio-hydrogen",
}

const TOP_MODEL_LABELS: Record<string, string> = {
	gemini: "🧠 Gemini",
	deepseek: "🔍 DeepSeek",
	nanobanana: "🍌 Nano Banana",
	claude: "🤖 Claude",
	chatgpt: "💬 ChatGPT",
	openai: "💬 OpenAI",
	grok: "⚡ Grok",
	perplexity: "🔎 Perplexity",
}

function titleCaseToken(token: string): string {
	if (!token) {
		return ""
	}
	if (/^\d+(\.\d+)?$/.test(token)) {
		return token
	}
	return token.charAt(0).toUpperCase() + token.slice(1)
}

function formatTopModelLabel(id: string): string {
	const known = TOP_MODEL_LABELS[id.toLowerCase()]
	if (known) {
		return known
	}
	const pretty = id.split(/[-_]+/).filter(Boolean).map(titleCaseToken).join(" ")
	return `✨ ${pretty || id}`
}

function formatAiStudioLabel(id: string, url?: string): string {
	let modelParam = ""
	if (url) {
		try {
			const parsed = new URL(url)
			modelParam = parsed.searchParams.get("model") || ""
		} catch {
			const match = url.match(/[?&]model=([^&#]+)/i)
			modelParam = match ? decodeURIComponent(match[1]) : ""
		}
	}

	const raw = (modelParam || id.replace(/^aistudio-/, "gemini-")).replace(/-(latest|preview)$/i, "").trim()

	const parts = raw.split(/[-_]+/).filter(Boolean)
	if (parts.length > 0) {
		return parts.map(titleCaseToken).join(" ")
	}
	return id
}

function findMatchingDelimiter(source: string, openIndex: number, openChar: string, closeChar: string): number {
	let depth = 0
	let quote: string | null = null
	let escaped = false
	let inComment = false

	for (let i = openIndex; i < source.length; i++) {
		const ch = source[i]
		if (inComment) {
			if (ch === "\n") {
				inComment = false
			}
			continue
		}
		if (quote) {
			if (escaped) {
				escaped = false
				continue
			}
			if (ch === "\\") {
				escaped = true
				continue
			}
			if (ch === quote) {
				quote = null
			}
			continue
		}
		if (ch === "#") {
			inComment = true
			continue
		}
		if (ch === "'" || ch === '"') {
			quote = ch
			continue
		}
		if (ch === openChar) {
			depth++
		} else if (ch === closeChar) {
			depth--
			if (depth === 0) {
				return i
			}
		}
	}
	return -1
}

function extractAssignedBlock(source: string, varName: string, openChar: "{" | "[", closeChar: "}" | "]"): string | null {
	const rx = new RegExp(`^\\s*${varName}(?:\\s*:[^=\\n]+)?\\s*=\\s*\\${openChar}`, "gm")
	let match: RegExpExecArray | null
	while ((match = rx.exec(source)) !== null) {
		const openIndex = source.indexOf(openChar, match.index)
		if (openIndex === -1) {
			continue
		}
		const closeIndex = findMatchingDelimiter(source, openIndex, openChar, closeChar)
		if (closeIndex !== -1) {
			return source.slice(openIndex + 1, closeIndex)
		}
	}
	return null
}

function stripPythonComments(block: string): string {
	let out = ""
	let quote: string | null = null
	let escaped = false
	let inComment = false

	for (let i = 0; i < block.length; i++) {
		const ch = block[i]
		if (inComment) {
			if (ch === "\n") {
				inComment = false
				out += ch
			}
			continue
		}
		if (quote) {
			out += ch
			if (escaped) {
				escaped = false
				continue
			}
			if (ch === "\\") {
				escaped = true
				continue
			}
			if (ch === quote) {
				quote = null
			}
			continue
		}
		if (ch === "#") {
			inComment = true
			continue
		}
		if (ch === "'" || ch === '"') {
			quote = ch
		}
		out += ch
	}
	return out
}

function parseStringDict(block: string): Record<string, string> {
	const cleaned = stripPythonComments(block)
	const result: Record<string, string> = {}
	const pairRx = /(['"])((?:\\.|(?!\1).)*)\1\s*:\s*(['"])((?:\\.|(?!\3).)*)\3/g
	let match: RegExpExecArray | null
	while ((match = pairRx.exec(cleaned)) !== null) {
		const key = match[2].trim()
		const val = match[4].trim()
		if (key) {
			result[key] = val
		}
	}
	return result
}

function parseStringList(block: string): string[] {
	const cleaned = stripPythonComments(block)
	const result: string[] = []
	const itemRx = /(['"])((?:\\.|(?!\1).)*)\1/g
	let match: RegExpExecArray | null
	while ((match = itemRx.exec(cleaned)) !== null) {
		const item = match[2].trim()
		if (item && !result.includes(item)) {
			result.push(item)
		}
	}
	return result
}

export function buildCatalogFromMaps(
	urls: Record<string, string>,
	cascadeChain: string[],
	legacyMapping: Record<string, string>,
	version: string,
	source: TalkToLlmCatalog["source"],
	fetchedAt = Date.now(),
): TalkToLlmCatalog {
	const normalizedUrls: Record<string, string> = {}
	for (const [k, v] of Object.entries(urls)) {
		normalizedUrls[k.toLowerCase()] = v
	}

	const normalizedCascade = cascadeChain.map((m) => m.toLowerCase()).filter((m) => Boolean(normalizedUrls[m]))
	const normalizedLegacy: Record<string, string> = {}
	for (const [alias, target] of Object.entries(legacyMapping)) {
		normalizedLegacy[alias.toLowerCase()] = target.toLowerCase()
	}

	const aliasesByCanonical = new Map<string, Set<string>>()
	const ensureAliasSet = (canonical: string) => {
		let set = aliasesByCanonical.get(canonical)
		if (!set) {
			set = new Set([canonical])
			aliasesByCanonical.set(canonical, set)
		}
		return set
	}

	for (const id of Object.keys(normalizedUrls)) {
		ensureAliasSet(id)
	}
	for (const [alias, target] of Object.entries(normalizedLegacy)) {
		if (normalizedUrls[target]) {
			ensureAliasSet(target).add(alias)
		}
	}

	const aiStudioIdsOrdered: string[] = []
	for (const id of normalizedCascade) {
		if (id.startsWith("aistudio") && !aiStudioIdsOrdered.includes(id)) {
			aiStudioIdsOrdered.push(id)
		}
	}
	for (const id of Object.keys(normalizedUrls)) {
		if (id.startsWith("aistudio") && !aiStudioIdsOrdered.includes(id)) {
			aiStudioIdsOrdered.push(id)
		}
	}

	const aiStudioModels: TalkToLlmSubModel[] = aiStudioIdsOrdered.map((id) => {
		const cascadeIdx = normalizedCascade.indexOf(id)
		return {
			value: id,
			label: formatAiStudioLabel(id, normalizedUrls[id]),
			aliases: Array.from(ensureAliasSet(id)),
			url: normalizedUrls[id],
			...(cascadeIdx !== -1 ? { cascadeIndex: cascadeIdx } : {}),
		}
	})

	const topModels: TalkToLlmTopModel[] = []
	for (const [id, url] of Object.entries(normalizedUrls)) {
		if (id.startsWith("aistudio")) {
			continue
		}
		topModels.push({
			id,
			label: formatTopModelLabel(id),
			aliases: Array.from(ensureAliasSet(id)),
			url,
		})
	}

	return {
		version,
		fetchedAt,
		source,
		topModels,
		aiStudioModels,
		legacyMapping: normalizedLegacy,
	}
}

export function parseTalkToLlmSource(pythonSource: string, version: string): TalkToLlmCatalog | null {
	const urlsBlock = extractAssignedBlock(pythonSource, "urls", "{", "}")
	if (!urlsBlock) {
		return null
	}
	const urls = parseStringDict(urlsBlock)
	if (Object.keys(urls).length === 0) {
		return null
	}

	const cascadeBlock = extractAssignedBlock(pythonSource, "CASCADE_CHAIN", "[", "]")
	const cascadeChain = cascadeBlock ? parseStringList(cascadeBlock) : []

	const legacyBlock = extractAssignedBlock(pythonSource, "legacy_mapping", "{", "}")
	const legacyMapping = legacyBlock ? parseStringDict(legacyBlock) : {}

	return buildCatalogFromMaps(urls, cascadeChain, legacyMapping, version, "pypi")
}

export function getFallbackTalkToLlmCatalog(): TalkToLlmCatalog {
	return buildCatalogFromMaps(FALLBACK_URLS, FALLBACK_CASCADE_CHAIN, FALLBACK_LEGACY_MAPPING, "bundled", "fallback", 0)
}
import { Mode } from "@shared/storage/types"
import { useCallback, useEffect, useMemo, useState } from "react"
import styled from "styled-components"
import { normalizeApiConfiguration } from "@/components/settings/utils/providerUtils"
import {
	getCachedTalkToLlmCatalog,
	getFallbackTalkToLlmCatalog,
	saveCachedTalkToLlmCatalog,
	type TalkToLlmCatalog,
	type TalkToLlmModelsState,
} from "@/components/settings/utils/talktollmModels"
import { PLATFORM_CONFIG } from "@/config/platform.config"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { OPENROUTER_MODEL_PICKER_Z_INDEX } from "./OpenRouterModelPicker"
import { OpenAICompatibleProvider } from "./providers/OpenAICompatible"
import { useApiConfigurationHandlers } from "./utils/useApiConfigurationHandlers"

export const TALKTOLM_BASE_URL_MARKER = "talktollm://local"
export const MANUAL_MODE_BASE_URL_MARKER = "manual://local"

type ProviderMode = "openai" | "talktollm" | "manual"

interface ApiOptionsProps {
	showModelOptions: boolean
	apiErrorMessage?: string
	modelIdErrorMessage?: string
	isPopup?: boolean
	currentMode: Mode
	initialModelTab?: "recommended" | "free"
}

export const DROPDOWN_Z_INDEX = OPENROUTER_MODEL_PICKER_Z_INDEX + 2

export const DropdownContainer = styled.div<{ zIndex?: number }>`
	position: relative;
	z-index: ${(props) => props.zIndex || DROPDOWN_Z_INDEX};

	& vscode-dropdown::part(listbox) {
		position: absolute !important;
		top: 100% !important;
		bottom: auto !important;
	}
`

const FieldLabel = styled.label`
	display: block;
	margin-bottom: 6px;
	font-size: 12px;
	font-weight: 500;
`

const ModelHeaderRow = styled.div`
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	margin-bottom: 6px;
`

const RefreshButton = styled.button`
	display: inline-flex;
	align-items: center;
	gap: 4px;
	padding: 2px 6px;
	font-size: 10.5px;
	border-radius: 4px;
	cursor: pointer;
	border: 1px solid var(--vscode-dropdown-border);
	background: var(--vscode-input-background);
	color: var(--vscode-descriptionForeground);

	&:hover:not(:disabled) {
		border-color: var(--vscode-focusBorder);
		color: var(--vscode-foreground);
	}
	&:disabled {
		opacity: 0.6;
		cursor: default;
	}
`

const OptionList = styled.div`
	display: flex;
	flex-direction: column;
	gap: 4px;
`

/** Full-width, wrapping radio-style row. Works at any sidebar width. */
const OptionRow = styled.button<{ $active: boolean }>`
	display: flex;
	align-items: flex-start;
	gap: 8px;
	width: 100%;
	padding: 7px 9px;
	text-align: left;
	cursor: pointer;
	border-radius: 4px;
	border: 1px solid ${(p) => (p.$active ? "var(--vscode-focusBorder)" : "var(--vscode-dropdown-border)")};
	background: ${(p) =>
		p.$active ? "color-mix(in srgb, var(--vscode-focusBorder) 14%, var(--vscode-input-background))" : "var(--vscode-input-background)"};
	color: var(--vscode-foreground);
	transition: border-color 0.12s ease, background-color 0.12s ease;

	&:hover {
		border-color: var(--vscode-focusBorder);
	}
	&:focus-visible {
		outline: 1px solid var(--vscode-focusBorder);
		outline-offset: 1px;
	}
`

const RadioDot = styled.span<{ $active: boolean }>`
	flex-shrink: 0;
	width: 12px;
	height: 12px;
	margin-top: 2px;
	border-radius: 50%;
	box-sizing: border-box;
	border: 1px solid ${(p) => (p.$active ? "var(--vscode-focusBorder)" : "var(--vscode-descriptionForeground)")};
	background: ${(p) => (p.$active ? "var(--vscode-focusBorder)" : "transparent")};
	box-shadow: ${(p) => (p.$active ? "inset 0 0 0 2px var(--vscode-input-background)" : "none")};
`

const OptionText = styled.span`
	display: flex;
	flex-direction: column;
	min-width: 0;
	gap: 1px;
`

const OptionTitle = styled.span`
	font-size: 12px;
	font-weight: 500;
	line-height: 1.3;
`

const OptionHint = styled.span`
	font-size: 10.5px;
	line-height: 1.3;
	color: var(--vscode-descriptionForeground);
`

/** Auto-wrapping chip grid: 3 across when wide, 2 or 1 when the sidebar is narrow. */
const ChipGrid = styled.div`
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
	gap: 4px;
`

const Chip = styled.button<{ $active: boolean }>`
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 5px;
	padding: 6px 8px;
	font-size: 12px;
	font-weight: 500;
	line-height: 1.2;
	cursor: pointer;
	border-radius: 4px;
	border: 1px solid ${(p) => (p.$active ? "var(--vscode-button-background)" : "var(--vscode-dropdown-border)")};
	background: ${(p) => (p.$active ? "var(--vscode-button-background)" : "var(--vscode-input-background)")};
	color: ${(p) => (p.$active ? "var(--vscode-button-foreground)" : "var(--vscode-foreground)")};
	transition: background-color 0.12s ease, border-color 0.12s ease;

	&:hover:not([aria-checked="true"]) {
		border-color: var(--vscode-focusBorder);
	}
	&:focus-visible {
		outline: 1px solid var(--vscode-focusBorder);
		outline-offset: 1px;
	}
`

const StyledSelect = styled.select`
	width: 100%;
	box-sizing: border-box;
	padding: 6px 8px;
	border-radius: 4px;
	font-size: 12px;
	cursor: pointer;
	background-color: var(--vscode-dropdown-background);
	color: var(--vscode-dropdown-foreground);
	border: 1px solid var(--vscode-dropdown-border);

	&:focus-visible {
		outline: 1px solid var(--vscode-focusBorder);
		outline-offset: -1px;
	}
`

declare module "vscode" {
	interface LanguageModelChatSelector {
		vendor?: string
		family?: string
		version?: string
		id?: string
	}
}

const ApiOptions = ({
	showModelOptions,
	apiErrorMessage,
	modelIdErrorMessage,
	isPopup,
	currentMode,
}: ApiOptionsProps) => {
	const { apiConfiguration } = useExtensionState()
	const { selectedProvider } = normalizeApiConfiguration(apiConfiguration, currentMode)
	const { handleFieldsChange, handleModeFieldChange } = useApiConfigurationHandlers()

	const [catalog, setCatalog] = useState<TalkToLlmCatalog>(
		() => getCachedTalkToLlmCatalog() || getFallbackTalkToLlmCatalog(),
	)
	const [isSyncingCatalog, setIsSyncingCatalog] = useState(false)
	const [catalogSyncError, setCatalogSyncError] = useState<string | null>(null)

	const requestCatalogSync = useCallback((forceRefresh = false) => {
		setIsSyncingCatalog(true)
		setCatalogSyncError(null)
		PLATFORM_CONFIG.postMessage({
			type: "talktollm_get_models",
			forceRefresh,
		})
	}, [])

	const isTalkToLlm = apiConfiguration?.openAiBaseUrl === TALKTOLM_BASE_URL_MARKER
	const isManualMode = apiConfiguration?.openAiBaseUrl === MANUAL_MODE_BASE_URL_MARKER
	const activeProviderMode: ProviderMode = isTalkToLlm ? "talktollm" : isManualMode ? "manual" : "openai"

	useEffect(() => {
		if (!isTalkToLlm) {
			return
		}

		const handleMessage = (event: MessageEvent) => {
			const msg = event.data
			if (msg?.type !== "talktollm_models" || !msg.talktollmModels) {
				return
			}
			const state = msg.talktollmModels as TalkToLlmModelsState
			if (state.catalog) {
				setCatalog(state.catalog)
				if (state.catalog.source === "pypi") {
					saveCachedTalkToLlmCatalog(state.catalog)
				}
			}
			setIsSyncingCatalog(Boolean(state.syncing))
			setCatalogSyncError(state.error || null)
		}

		window.addEventListener("message", handleMessage)
		requestCatalogSync(false)

		return () => {
			window.removeEventListener("message", handleMessage)
		}
	}, [isTalkToLlm, requestCatalogSync])

	const aiStudioAllIds = useMemo(() => {
		const ids = new Set<string>()
		for (const sub of catalog.aiStudioModels) {
			ids.add(sub.value)
			for (const alias of sub.aliases) {
				ids.add(alias)
			}
		}
		return ids
	}, [catalog.aiStudioModels])

	const allTalkToLlmIds = useMemo(() => {
		const ids = new Set<string>(aiStudioAllIds)
		for (const top of catalog.topModels) {
			ids.add(top.id)
			for (const alias of top.aliases) {
				ids.add(alias)
			}
		}
		return ids
	}, [aiStudioAllIds, catalog.topModels])

	const rawCurrentModel =
		(currentMode === "plan" ? apiConfiguration?.planModeOpenAiModelId : apiConfiguration?.actModeOpenAiModelId) || "gemini"
	const currentModel = rawCurrentModel.toLowerCase()
	const isAiStudioModel = aiStudioAllIds.has(currentModel) || currentModel.startsWith("aistudio")

	useEffect(() => {
		if (selectedProvider !== "openai") {
			handleModeFieldChange({ plan: "planModeApiProvider", act: "actModeApiProvider" }, "openai", currentMode)
		}
	}, [selectedProvider, currentMode, handleModeFieldChange])

	const selectProviderMode = async (target: ProviderMode) => {
		if (target === "talktollm") {
			const defaultTalkModel =
				currentModel && allTalkToLlmIds.has(currentModel)
					? currentModel
					: catalog.topModels[0]?.id || "gemini"
			await handleFieldsChange({
				planModeApiProvider: "openai",
				actModeApiProvider: "openai",
				openAiBaseUrl: TALKTOLM_BASE_URL_MARKER,
				openAiApiKey: "talktollm-local",
				planModeOpenAiModelId: defaultTalkModel,
				actModeOpenAiModelId: defaultTalkModel,
			})
		} else if (target === "manual") {
			await handleFieldsChange({
				planModeApiProvider: "openai",
				actModeApiProvider: "openai",
				openAiBaseUrl: MANUAL_MODE_BASE_URL_MARKER,
				openAiApiKey: "manual-local",
				planModeOpenAiModelId: "manual-mode",
				actModeOpenAiModelId: "manual-mode",
			})
		} else {
			const isSpecialMarker =
				apiConfiguration?.openAiBaseUrl === TALKTOLM_BASE_URL_MARKER ||
				apiConfiguration?.openAiBaseUrl === MANUAL_MODE_BASE_URL_MARKER
			const isPlaceholderKey =
				apiConfiguration?.openAiApiKey === "talktollm-local" || apiConfiguration?.openAiApiKey === "manual-local"
			await handleFieldsChange({
				planModeApiProvider: "openai",
				actModeApiProvider: "openai",
				openAiBaseUrl: isSpecialMarker ? "" : apiConfiguration?.openAiBaseUrl,
				openAiApiKey: isPlaceholderKey ? "" : apiConfiguration?.openAiApiKey,
				...(apiConfiguration?.planModeOpenAiModelId === "manual-mode" ? { planModeOpenAiModelId: "" } : {}),
				...(apiConfiguration?.actModeOpenAiModelId === "manual-mode" ? { actModeOpenAiModelId: "" } : {}),
			})
		}
	}

	const selectTalkToLlmModel = async (model: string) => {
		let targetModel = model
		if (model === "aistudio") {
			const matchingSub = catalog.aiStudioModels.find(
				(m) => m.value === currentModel || m.aliases.includes(currentModel),
			)
			targetModel = matchingSub ? matchingSub.value : catalog.aiStudioModels[0]?.value || "aistudio-pro"
		}
		await handleFieldsChange({
			openAiBaseUrl: TALKTOLM_BASE_URL_MARKER,
			openAiApiKey: "talktollm-local",
			planModeOpenAiModelId: targetModel,
			actModeOpenAiModelId: targetModel,
		})
	}

	const activeAiStudioValue =
		catalog.aiStudioModels.find((m) => m.value === currentModel || m.aliases.includes(currentModel))?.value ||
		(isAiStudioModel ? currentModel : catalog.aiStudioModels[0]?.value || "aistudio-pro")

	const modelChoices = useMemo(() => {
		const choices = catalog.topModels.map((m) => ({
			id: m.id,
			label: m.label,
			active: currentModel === m.id || m.aliases.includes(currentModel),
		}))
		if (catalog.aiStudioModels.length > 0) {
			choices.push({
				id: "aistudio",
				label: "🎨 AIStudio",
				active: isAiStudioModel,
			})
		}
		return choices
	}, [catalog.topModels, catalog.aiStudioModels.length, currentModel, isAiStudioModel])

	const aiStudioOptions = useMemo(() => {
		if (!isAiStudioModel || catalog.aiStudioModels.some((m) => m.value === activeAiStudioValue)) {
			return catalog.aiStudioModels
		}
		return [
			...catalog.aiStudioModels,
			{ value: currentModel, label: currentModel, aliases: [currentModel] },
		]
	}, [catalog.aiStudioModels, isAiStudioModel, activeAiStudioValue, currentModel])

	const catalogBadge =
		catalog.version && catalog.version !== "bundled" ? `talktollm v${catalog.version}` : "bundled fallback"

	return (
		<div style={{ display: "flex", flexDirection: "column", gap: 14, marginBottom: isPopup ? -10 : 0 }}>
			<div>
				<FieldLabel id="api-provider-label">API Provider</FieldLabel>
				<OptionList aria-labelledby="api-provider-label" data-testid="provider-selector-input" id="api-provider" role="radiogroup">
					<OptionRow
						$active={activeProviderMode === "openai"}
						aria-checked={activeProviderMode === "openai"}
						onClick={() => selectProviderMode("openai")}
						role="radio"
						type="button">
						<RadioDot $active={activeProviderMode === "openai"} />
						<OptionText>
							<OptionTitle>OpenAI Compatible</OptionTitle>
							<OptionHint>Use your own endpoint and API key</OptionHint>
						</OptionText>
					</OptionRow>
					<OptionRow
						$active={activeProviderMode === "talktollm"}
						aria-checked={activeProviderMode === "talktollm"}
						onClick={() => selectProviderMode("talktollm")}
						role="radio"
						type="button">
						<RadioDot $active={activeProviderMode === "talktollm"} />
						<OptionText>
							<OptionTitle>talktollm</OptionTitle>
							<OptionHint>Use at your own risk</OptionHint>
						</OptionText>
					</OptionRow>
					<OptionRow
						$active={activeProviderMode === "manual"}
						aria-checked={activeProviderMode === "manual"}
						onClick={() => selectProviderMode("manual")}
						role="radio"
						type="button">
						<RadioDot $active={activeProviderMode === "manual"} />
						<OptionText>
							<OptionTitle>Manual Mode</OptionTitle>
							<OptionHint>Copy prompts and paste clipboard responses directly in chat</OptionHint>
						</OptionText>
					</OptionRow>
				</OptionList>
			</div>

			{isTalkToLlm ? (
				<div>
					<ModelHeaderRow>
						<FieldLabel id="talktollm-model-label" style={{ marginBottom: 0 }}>
							AI Model
						</FieldLabel>
						<RefreshButton
							disabled={isSyncingCatalog}
							onClick={() => requestCatalogSync(true)}
							title={catalogSyncError ? `Sync warning: ${catalogSyncError}` : `Synced from PyPI (${catalogBadge})`}
							type="button">
							<span>{isSyncingCatalog ? "Syncing..." : `↻ ${catalogBadge}`}</span>
						</RefreshButton>
					</ModelHeaderRow>
					<ChipGrid aria-labelledby="talktollm-model-label" role="radiogroup">
						{modelChoices.map((m) => (
							<Chip
								$active={m.active}
								aria-checked={m.active}
								key={m.id}
								onClick={() => selectTalkToLlmModel(m.id)}
								role="radio"
								type="button">
								{m.label}
							</Chip>
						))}
					</ChipGrid>

					{isAiStudioModel && (
						<div style={{ marginTop: 10 }}>
							<label
								htmlFor="aistudio-submodel-select"
								style={{
									display: "block",
									fontSize: 11,
									color: "var(--vscode-descriptionForeground)",
									marginBottom: 4,
								}}>
								AI Studio model
							</label>
							<StyledSelect
								id="aistudio-submodel-select"
								onChange={(e) => selectTalkToLlmModel(e.target.value)}
								value={activeAiStudioValue}>
								{aiStudioOptions.map((sub) => (
									<option key={sub.value} value={sub.value}>
										{sub.label}
									</option>
								))}
							</StyledSelect>
						</div>
					)}
				</div>
			) : isManualMode ? null : (
				<>
					{apiConfiguration && (
						<OpenAICompatibleProvider
							currentMode={currentMode}
							isPopup={isPopup}
							showModelOptions={showModelOptions}
						/>
					)}

					{apiErrorMessage && (
						<p
							style={{
								margin: "-10px 0 4px 0",
								fontSize: 12,
								color: "var(--vscode-errorForeground)",
							}}>
							{apiErrorMessage}
						</p>
					)}
					{modelIdErrorMessage && (
						<p
							style={{
								margin: "-10px 0 4px 0",
								fontSize: 12,
								color: "var(--vscode-errorForeground)",
							}}>
							{modelIdErrorMessage}
						</p>
					)}
				</>
			)}
		</div>
	)
}

export default ApiOptions
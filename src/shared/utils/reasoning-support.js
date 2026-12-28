import { normalizeOpenaiReasoningEffort } from "../storage/types";
export function isClaudeOpusAdaptiveThinkingModel(modelId) {
    if (!modelId) {
        return false;
    }
    const id = modelId.toLowerCase();
    const adaptiveVersions = ["4-6", "4.6", "4-7", "4.7", "4-8", "4.8"];
    return (id.includes("claude-fable-5") ||
        adaptiveVersions.some((version) => id.includes(`claude-opus-${version}`) || id.includes(`claude-${version}-opus`)));
}
export function resolveClaudeOpusAdaptiveThinking(reasoningEffort, legacyThinkingBudgetTokens) {
    if (reasoningEffort) {
        const effort = normalizeOpenaiReasoningEffort(reasoningEffort);
        return effort === "none" ? { enabled: false } : { enabled: true, effort };
    }
    return legacyThinkingBudgetTokens && legacyThinkingBudgetTokens > 0 ? { enabled: true, effort: "high" } : { enabled: false };
}
export function supportsReasoningEffortForModel(modelId) {
    if (!modelId) {
        return false;
    }
    const id = modelId.toLowerCase();
    return (id.includes("gemini") ||
        id.includes("gpt") ||
        id.startsWith("openai/o") ||
        id.includes("/o") ||
        id.startsWith("o") ||
        id.includes("grok"));
}
//# sourceMappingURL=reasoning-support.js.map
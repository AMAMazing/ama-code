import { discoverAvailableSkills, getSkillContent } from "@core/context/instructions/user-instructions/skills";
import { telemetryService } from "@/services/telemetry";
import { ClineDefaultTool } from "@/shared/tools";
export class UseSkillToolHandler {
    name = ClineDefaultTool.USE_SKILL;
    constructor() { }
    getDescription(block) {
        const skillName = block.params.skill_name;
        return skillName ? `[${block.name} for "${skillName}"]` : `[${block.name}]`;
    }
    async handlePartialBlock(block, uiHelpers) {
        const skillName = block.params.skill_name;
        if (uiHelpers.getConfig().isSubagentExecution) {
            return;
        }
        const message = JSON.stringify({ tool: "useSkill", path: skillName || "" });
        await uiHelpers.say("tool", message, undefined, undefined, true);
    }
    async execute(config, block) {
        const skillName = block.params.skill_name;
        if (!skillName) {
            config.taskState.consecutiveMistakeCount++;
            return `Error: Missing required parameter 'skill_name'. Please provide the name of the skill to activate.`;
        }
        // Discover skills on-demand (lazy loading)
        const remoteSkillEntries = config.services.stateManager.getRemoteConfigSettings().remoteGlobalSkills || [];
        const stateManager = config.services.stateManager;
        const availableSkills = await discoverAvailableSkills(config.cwd, {
            remoteSkillEntries,
            globalSkillsToggles: stateManager.getGlobalSettingsKey("globalSkillsToggles") ?? {},
            localSkillsToggles: stateManager.getWorkspaceStateKey("localSkillsToggles") ?? {},
            remoteSkillsToggles: stateManager.getGlobalStateKey("remoteSkillsToggles") ?? {},
        });
        if (availableSkills.length === 0) {
            return `Error: No skills are available. Skills may be disabled or not configured.`;
        }
        const globalCount = availableSkills.filter((skill) => skill.source === "global").length;
        const projectCount = availableSkills.filter((skill) => skill.source === "project").length;
        const apiConfig = config.services.stateManager.getApiConfiguration();
        const currentMode = config.services.stateManager.getGlobalSettingsKey("mode");
        const provider = currentMode === "plan" ? apiConfig.planModeApiProvider : apiConfig.actModeApiProvider;
        // Show tool message
        const message = JSON.stringify({ tool: "useSkill", path: skillName });
        if (!config.isSubagentExecution) {
            await config.callbacks.say("tool", message, undefined, undefined, false);
        }
        config.taskState.consecutiveMistakeCount = 0;
        try {
            const skillContent = await getSkillContent(skillName, availableSkills, remoteSkillEntries);
            if (!skillContent) {
                const availableNames = availableSkills.map((s) => s.name).join(", ");
                return `Error: Skill "${skillName}" not found. Available skills: ${availableNames || "none"}`;
            }
            telemetryService.safeCapture(() => telemetryService.captureSkillUsed({
                ulid: config.ulid,
                skillName,
                skillSource: skillContent.source === "global" ? "global" : "project",
                skillsAvailableGlobal: globalCount,
                skillsAvailableProject: projectCount,
                provider,
                modelId: config.api.getModel().id,
            }), "UseSkillToolHandler.execute");
            const skillDirNote = skillContent.path.startsWith("remote:")
                ? ""
                : ` You may access other files in the skill directory at: ${skillContent.path.replace(/SKILL\.md$/, "")}`;
            return `# Skill "${skillContent.name}" is now active

${skillContent.instructions}

---
IMPORTANT: The skill is now loaded. Do NOT call use_skill again for this task. Simply follow the instructions above to complete the user's request.${skillDirNote}`;
        }
        catch (error) {
            return `Error loading skill "${skillName}": ${error?.message}`;
        }
    }
}
//# sourceMappingURL=UseSkillToolHandler.js.map
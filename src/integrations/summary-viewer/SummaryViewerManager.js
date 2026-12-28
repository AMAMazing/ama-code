import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { WebviewProvider } from "@core/webview";
import { openFile as openFileIntegration } from "@integrations/misc/open-file";
import { ShowMessageType } from "@shared/proto/host/window";
import { Logger } from "@shared/services/Logger";
import { fileExistsAtPath } from "@utils/fs";
import { arePathsEqual } from "@utils/path";
import { HostProvider } from "@/hosts/host-provider";
import { DEFAULT_SUMMARY_VIEWER_HTML, SAMPLE_SUMMARY_TEXT } from "./defaultTemplate";
export const AMA_SUMMARY_URI_SCHEME = "ama-summary://";
const SUMMARY_TEMPLATE_FILENAME = "summary-viewer.html";
const SUMMARY_PANEL_VIEW_TYPE = "amaCode.summaryViewer";
const AMP = "&";
let activePanel;
let saveWatcherDisposable;
let lastPayload;
export function getSummaryViewerTemplatePath() {
    const baseDir = HostProvider.isInitialized() ? HostProvider.get().globalStorageFsPath : path.join(os.homedir(), ".cline");
    return path.join(baseDir, SUMMARY_TEMPLATE_FILENAME);
}
export async function ensureSummaryViewerTemplateFile() {
    const templatePath = getSummaryViewerTemplatePath();
    await fs.mkdir(path.dirname(templatePath), { recursive: true });
    if (!(await fileExistsAtPath(templatePath))) {
        await fs.writeFile(templatePath, DEFAULT_SUMMARY_VIEWER_HTML, "utf8");
    }
    return templatePath;
}
export async function readSummaryViewerTemplate() {
    try {
        const templatePath = await ensureSummaryViewerTemplateFile();
        const content = await fs.readFile(templatePath, "utf8");
        return content.trim().length > 0 ? content : DEFAULT_SUMMARY_VIEWER_HTML;
    }
    catch (error) {
        Logger.error("[SummaryViewer] Failed to read custom template, using default:", error);
        return DEFAULT_SUMMARY_VIEWER_HTML;
    }
}
export async function hasCustomSummaryViewerTemplate() {
    try {
        const templatePath = getSummaryViewerTemplatePath();
        if (!(await fileExistsAtPath(templatePath))) {
            return false;
        }
        const content = await fs.readFile(templatePath, "utf8");
        return content.replace(/\r\n/g, "\n").trim() !== DEFAULT_SUMMARY_VIEWER_HTML.replace(/\r\n/g, "\n").trim();
    }
    catch {
        return false;
    }
}
function escapeHtml(text) {
    return text
        .replace(/&/g, `${AMP}amp;`)
        .replace(/</g, `${AMP}lt;`)
        .replace(/>/g, `${AMP}gt;`)
        .replace(/"/g, `${AMP}quot;`);
}
function serializePayloadForScript(payload) {
    return JSON.stringify(payload)
        .replace(/</g, "\\u003c")
        .replace(/>/g, "\\u003e")
        .replace(/&/g, "\\u0026")
        .replace(/\u2028/g, "\\u2028")
        .replace(/\u2029/g, "\\u2029");
}
export function extractSummaryText(src, isDirectCompletion = true) {
    let s = src.replace(/\r\n?/g, "\n");
    const open = /<attempt_completion\b[^>]*>/gi;
    let m;
    let last = -1;
    while ((m = open.exec(s))) {
        last = m.index + m[0].length;
    }
    const hasAC = last !== -1;
    if (hasAC) {
        s = s.slice(last);
        const closeIdx = s.search(/<\/attempt_completion>/i);
        if (closeIdx !== -1) {
            s = s.slice(0, closeIdx);
        }
    }
    const r = s.match(/<result\b[^>]*>/i);
    if (r && r.index !== undefined) {
        s = s.slice(r.index + r[0].length);
        const closeIdx = s.search(/<\/result>/i);
        if (closeIdx !== -1) {
            s = s.slice(0, closeIdx);
        }
    }
    else if (hasAC) {
        const taskProgressIdx = s.search(/<task_progress\b[^>]*>/i);
        if (taskProgressIdx !== -1) {
            s = s.slice(0, taskProgressIdx);
        }
    }
    let end = -1;
    const ownLine = /^[ \t]*-{2,}[ \t]*summary[ \t]*-{2,}[ \t]*$/gim;
    while ((m = ownLine.exec(s))) {
        end = m.index + m[0].length;
    }
    if (end === -1) {
        const inlineMarker = /-{2,}\s*summary\s*-{2,}/gi;
        while ((m = inlineMarker.exec(s))) {
            end = m.index + m[0].length;
        }
    }
    if (end !== -1) {
        let trimmed = s.slice(end);
        const trailingTag = trimmed.search(/\n\s*<\/?(?:result|task_progress|attempt_completion)\b[^>]*>/i);
        if (trailingTag !== -1) {
            trimmed = trimmed.slice(0, trailingTag);
        }
        return trimmed.trim();
    }
    return hasAC || r || isDirectCompletion ? s.trim() : "";
}
export function buildSummaryViewerHtml(templateHtml, payload) {
    const serialized = serializePayloadForScript(payload);
    let html = templateHtml
        .replace(/\{\{AMA_SUMMARY_TEXT\}\}/g, escapeHtml(payload.extracted))
        .replace(/\{\{AMA_RAW_TEXT\}\}/g, escapeHtml(payload.raw))
        .replace(/\{\{AMA_SUMMARY_JSON\}\}/g, serialized);
    const payloadScript = `<script>window.__AMA_SUMMARY_PAYLOAD__ = ${serialized};</script>`;
    if (/<\/head>/i.test(html)) {
        html = html.replace(/<\/head>/i, `${payloadScript}\n</head>`);
    }
    else if (/<body\b[^>]*>/i.test(html)) {
        html = html.replace(/<body\b[^>]*>/i, (match) => `${match}\n${payloadScript}`);
    }
    else {
        html = `${payloadScript}\n${html}`;
    }
    return html;
}
async function renderPanelWithPayload(payload) {
    if (!activePanel) {
        return;
    }
    const templateHtml = await readSummaryViewerTemplate();
    activePanel.webview.html = buildSummaryViewerHtml(templateHtml, payload);
}
export async function openSummaryViewer(rawText, options) {
    const isDirectCompletion = options?.isDirectCompletion ?? true;
    const payload = {
        raw: rawText,
        extracted: extractSummaryText(rawText, isDirectCompletion),
        isDirectCompletion,
        taskId: options?.taskId,
        timestamp: Date.now(),
    };
    lastPayload = payload;
    let vscodeModule;
    try {
        vscodeModule = await import("vscode");
    }
    catch (error) {
        Logger.warn("[SummaryViewer] VS Code API unavailable; skipping webview panel:", error);
        return;
    }
    const panelTitle = options?.title || "Summary";
    const templateHtml = await readSummaryViewerTemplate();
    const renderedHtml = buildSummaryViewerHtml(templateHtml, payload);
    if (activePanel) {
        activePanel.title = panelTitle;
        activePanel.webview.html = renderedHtml;
        activePanel.reveal(activePanel.viewColumn ?? vscodeModule.ViewColumn.Active, false);
        return;
    }
    const panel = vscodeModule.window.createWebviewPanel(SUMMARY_PANEL_VIEW_TYPE, panelTitle, vscodeModule.ViewColumn.Active, {
        enableScripts: true,
        retainContextWhenHidden: true,
    });
    activePanel = panel;
    panel.webview.html = renderedHtml;
    panel.webview.onDidReceiveMessage(async (message) => {
        if (!message || typeof message !== "object") {
            return;
        }
        if (message.type === "copy" && typeof message.text === "string") {
            await vscodeModule.env.clipboard.writeText(message.text);
        }
        else if (message.type === "editTemplate") {
            await editSummaryViewerTemplate();
        }
        else if (message.type === "resetTemplate") {
            await resetSummaryViewerTemplate();
        }
    });
    saveWatcherDisposable?.dispose();
    saveWatcherDisposable = vscodeModule.workspace.onDidSaveTextDocument(async (doc) => {
        const templatePath = getSummaryViewerTemplatePath();
        if (activePanel && lastPayload && arePathsEqual(doc.uri.fsPath, templatePath)) {
            await renderPanelWithPayload(lastPayload);
        }
    });
    panel.onDidDispose(() => {
        activePanel = undefined;
        saveWatcherDisposable?.dispose();
        saveWatcherDisposable = undefined;
    });
}
export async function openSummaryViewerPreview() {
    const previewText = lastPayload?.raw || SAMPLE_SUMMARY_TEXT;
    await openSummaryViewer(previewText, {
        isDirectCompletion: true,
        title: "Summary Preview",
    });
}
export async function editSummaryViewerTemplate() {
    const templatePath = await ensureSummaryViewerTemplateFile();
    await openFileIntegration(templatePath);
}
export async function resetSummaryViewerTemplate() {
    const templatePath = getSummaryViewerTemplatePath();
    await fs.mkdir(path.dirname(templatePath), { recursive: true });
    await fs.writeFile(templatePath, DEFAULT_SUMMARY_VIEWER_HTML, "utf8");
    if (activePanel && lastPayload) {
        await renderPanelWithPayload(lastPayload);
    }
    HostProvider.window.showMessage({
        type: ShowMessageType.INFORMATION,
        message: "Summary Viewer template reset to default.",
    });
}
export async function postSummaryViewerStateToWebview(controller) {
    const enabled = controller.stateManager.getGlobalStateKey("summaryViewerEnabled") ?? true;
    const templatePath = getSummaryViewerTemplatePath();
    const hasCustomTemplate = await hasCustomSummaryViewerTemplate();
    try {
        const provider = (WebviewProvider.getVisibleInstance() ?? WebviewProvider.getInstance());
        const webviewView = provider?.getWebview?.();
        if (webviewView?.webview) {
            await webviewView.webview.postMessage({
                type: "summary_viewer_state",
                summaryViewerState: {
                    enabled,
                    templatePath,
                    hasCustomTemplate,
                },
            });
        }
    }
    catch (error) {
        Logger.warn("[SummaryViewer] Could not post summary viewer state to webview:", error);
    }
}
export async function handleSummaryViewerUri(controller, uri) {
    const action = uri.slice(AMA_SUMMARY_URI_SCHEME.length);
    if (action === "sync-state") {
        await postSummaryViewerStateToWebview(controller);
        return;
    }
    if (action === "set-enabled/true" || action === "set-enabled/false") {
        const enabled = action.endsWith("/true");
        controller.stateManager.setGlobalState("summaryViewerEnabled", enabled);
        await postSummaryViewerStateToWebview(controller);
        return;
    }
    if (action === "edit-template") {
        await editSummaryViewerTemplate();
        await postSummaryViewerStateToWebview(controller);
        return;
    }
    if (action === "preview") {
        await openSummaryViewerPreview();
        return;
    }
    if (action === "reset-template") {
        await resetSummaryViewerTemplate();
        await postSummaryViewerStateToWebview(controller);
        return;
    }
    Logger.warn(`[SummaryViewer] Unknown summary viewer URI action: ${uri}`);
}
export function disposeSummaryViewer() {
    saveWatcherDisposable?.dispose();
    saveWatcherDisposable = undefined;
    activePanel?.dispose();
    activePanel = undefined;
}
//# sourceMappingURL=SummaryViewerManager.js.map
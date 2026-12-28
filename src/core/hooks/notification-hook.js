import { ulid } from "ulid";
import { Logger } from "@/shared/services/Logger";
import * as HookExecutor from "./hook-executor";
export const NOTIFICATION_MESSAGE_MAX_LENGTH = 8000;
const NOTIFICATION_EVENT_VERSION = "1";
const NOTIFICATION_SEVERITY_INFO = "info";
export function buildNotificationData(input) {
    const message = input.message;
    const messageTruncated = message.length > NOTIFICATION_MESSAGE_MAX_LENGTH;
    return {
        event: input.event,
        source: input.source,
        message: messageTruncated ? `${message.slice(0, NOTIFICATION_MESSAGE_MAX_LENGTH)}\n...[truncated]` : message,
        waitingForUserInput: input.waitingForUserInput,
        eventVersion: NOTIFICATION_EVENT_VERSION,
        eventId: input.eventId ?? ulid(),
        messageTruncated,
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        requiresUserAction: input.requiresUserAction,
        severity: input.severity ?? NOTIFICATION_SEVERITY_INFO,
    };
}
export async function emitNotificationHook(context, notification) {
    if (!context.hooksEnabled) {
        return;
    }
    try {
        const result = await HookExecutor.executeHook({
            hookName: "Notification",
            hookInput: {
                notification,
            },
            isCancellable: false,
            say: async () => undefined,
            messageStateHandler: context.messageStateHandler,
            taskId: context.taskId,
            hooksEnabled: context.hooksEnabled,
            model: context.model,
        });
        if (result.cancel) {
            Logger.warn("[Notification Hook] Ignoring unsupported cancel output");
        }
        if (result.contextModification) {
            Logger.warn("[Notification Hook] Ignoring unsupported contextModification output");
        }
    }
    catch (error) {
        Logger.error("[Notification Hook] Failed (non-fatal):", error);
    }
}
export async function emitUserAttentionNotification(context, input) {
    const notification = buildNotificationData({
        event: "user_attention",
        source: input.source,
        sourceType: "ask",
        sourceId: input.source,
        message: input.message,
        waitingForUserInput: input.waitingForUserInput ?? true,
        requiresUserAction: input.requiresUserAction ?? true,
        severity: NOTIFICATION_SEVERITY_INFO,
    });
    await emitNotificationHook(context, notification);
}
export async function emitTaskCompleteNotification(context, input) {
    const notification = buildNotificationData({
        event: "task_complete",
        source: "attempt_completion",
        sourceType: "tool",
        sourceId: "attempt_completion",
        message: input.message,
        waitingForUserInput: false,
        requiresUserAction: false,
        severity: NOTIFICATION_SEVERITY_INFO,
    });
    await emitNotificationHook(context, notification);
}
//# sourceMappingURL=notification-hook.js.map
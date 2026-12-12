import { useCallback, useRef } from "react";
import { create } from "zustand";
import { useSessionStore, selectAgentTurnPresentation } from "@/stores/session-store";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import { dispatchComposerAgentMessage, enqueueComposerAgentMessage } from "@/composer/actions";
import { createMessageSubmissionWriter } from "@/composer/submission/writer";
import { useToast } from "@/contexts/toast-context";
import { i18n } from "@/i18n/i18next";
import { buildGitChatCommand, currentGitChat, type GitChatAction } from "./chat-command";

// Shared by header and Changes pane: a double click must never submit twice.
const useGitChatSubmission = create<{ pending: Set<string> }>(() => ({ pending: new Set() }));

function resolveChatRecipient(serverId: string, cwd: string, workspaceId?: string) {
  const store = useSessionStore.getState();
  const session = store.sessions[serverId];
  const client = session?.client;
  if (!client?.isConnected) throw new Error(i18n.t("workspace.terminal.hostDisconnected"));
  const matches = [...session.workspaces.values()].filter(
    (entry) =>
      entry.workspaceDirectory === cwd && (workspaceId === undefined || entry.id === workspaceId),
  );
  const workspace = matches.length === 1 ? matches[0] : undefined;
  const workspaceKey = workspace
    ? buildWorkspaceTabPersistenceKey({ serverId: serverId, workspaceId: workspace.id })
    : null;
  const layouts = useWorkspaceLayoutStore.getState();
  const agentId = currentGitChat(
    workspaceKey ? layouts.layoutByWorkspace[workspaceKey] : undefined,
  );
  if (!agentId || !workspaceKey) throw new Error(i18n.t("workspace.git.actions.chat.selectChat"));
  const agent = session.agents.get(agentId);
  if (!agent || agent.cwd !== cwd || agent.archivedAt)
    throw new Error(i18n.t("workspace.git.actions.chat.selectChat"));
  return { session, client, workspaceKey, agentId };
}

export function useGitChatCommand(input: {
  serverId: string;
  workspaceId?: string;
  cwd: string;
  branch: string | null;
  baseRef: string | null;
  pullRequestUrl: string | null;
  headSha: string | null;
}) {
  const { serverId, workspaceId, cwd, branch, baseRef, pullRequestUrl, headSha } = input;
  const toast = useToast();
  const dismissFailure = useRef<(() => void) | null>(null);
  const key = `${serverId}:${cwd}`;
  const pending = useGitChatSubmission((state) => state.pending.has(key));
  const send = useCallback(
    async (action: GitChatAction) => {
      if (useGitChatSubmission.getState().pending.has(key)) return;
      dismissFailure.current?.();
      useGitChatSubmission.setState((state) => ({ pending: new Set(state.pending).add(key) }));
      try {
        const { session, client, workspaceKey, agentId } = resolveChatRecipient(
          serverId,
          cwd,
          workspaceId,
        );
        const text = buildGitChatCommand({ cwd, branch, baseRef, pullRequestUrl, headSha, action });
        useWorkspaceLayoutStore
          .getState()
          .openTab({ workspaceKey, target: { kind: "agent", agentId }, intent: "reveal" });
        const busy =
          selectAgentTurnPresentation(session, agentId).isActive ||
          session.initializingAgents.get(agentId) === true;
        // The selected chat may not have mounted its queue subscription yet.
        // COMPAT(agentMessageQueue): added in v0.18.2, remove gate after 2027-06-01.
        const queued =
          busy || session.serverInfo?.features?.agentMessageQueue
            ? (await client.listAgentQueue(agentId)).items
            : [];
        if (busy || queued.length) {
          if (queued.some((message) => message.text === text)) return;
          await enqueueComposerAgentMessage({ client, agentId, text, attachments: [] });
          toast.show(i18n.t("workspace.git.actions.chat.queued"));
        } else {
          await dispatchComposerAgentMessage({
            client,
            agentId,
            text,
            attachments: [],
            submission: createMessageSubmissionWriter(serverId),
            activeTurnBehavior: "steer",
          });
        }
      } catch (error) {
        dismissFailure.current = toast.show(
          error instanceof Error ? error.message : i18n.t("composer.errors.failedToSend"),
          { variant: "error", durationMs: null, nativeAndroid: false },
        );
      } finally {
        useGitChatSubmission.setState((state) => {
          const next = new Set(state.pending);
          next.delete(key);
          return { pending: next };
        });
      }
    },
    [serverId, workspaceId, cwd, branch, baseRef, pullRequestUrl, headSha, key, toast],
  );
  return { send, pending };
}

import { getPaseoToolActionLabel } from "@getpaseo/protocol/paseo-tool-presentation/index";
import { formatMcpServerName } from "@getpaseo/protocol/tool-name-normalization";
import { isTurnTrigger } from "@/agent-stream/turn-membership";

import {
  describeToolCall,
  getMcpServerForCall,
  type GroupableItem,
  type ToolCallRun,
} from "../grouping";

const DIRECT_SEARCH_TOOL_SUFFIX_PATTERN = /(?:^|[_.:/])(?:web_search|llm_context)$/;

export interface OverviewSummary {
  thoughtCount: number;
  toolCallCount: number;
  editedFileCount: number;
  commandCount: number;
  readFileCount: number;
  searchCount: number;
  otherToolCount: number;
  paseoActions: Record<string, number>;
}

export interface OverviewToolCallGroup {
  mode: "overview";
  run: ToolCallRun;
  summary: OverviewSummary;
  isLoading: boolean;
  mcpServer?: string;
}

function isSearchCall(name: string): boolean {
  return DIRECT_SEARCH_TOOL_SUFFIX_PATTERN.test(name);
}

/** Counts tool calls by what they did, for any summary of a stretch of agent work. */
export function summarizeToolCalls(calls: readonly GroupableItem[]): OverviewSummary {
  const editedFiles = new Set<string>();
  const readFiles = new Set<string>();
  let thoughtCount = 0;
  let toolCallCount = 0;
  let commandCount = 0;
  let searchCount = 0;
  let otherToolCount = 0;
  const paseoActions: Record<string, number> = {};

  for (const call of calls) {
    if (call.kind === "thought") {
      thoughtCount += 1;
      continue;
    }
    if (isTurnTrigger(call)) continue;
    toolCallCount += 1;
    const descriptor = describeToolCall(call);
    const normalizedName = descriptor.name.trim().toLowerCase();
    const action = getPaseoToolActionLabel(descriptor.name, descriptor.mcp);
    if (action) {
      paseoActions[action] = (paseoActions[action] ?? 0) + 1;
    } else if (descriptor.detail.type === "edit" || descriptor.detail.type === "write") {
      editedFiles.add(descriptor.detail.filePath);
    } else if (descriptor.detail.type === "shell") {
      commandCount += 1;
    } else if (descriptor.detail.type === "read") {
      readFiles.add(descriptor.detail.filePath);
    } else if (descriptor.detail.type === "search" || isSearchCall(normalizedName)) {
      searchCount += 1;
    } else {
      otherToolCount += 1;
    }
  }

  return {
    thoughtCount,
    toolCallCount,
    editedFileCount: editedFiles.size,
    commandCount,
    readFileCount: readFiles.size,
    searchCount,
    otherToolCount,
    paseoActions,
  };
}

function commonMcpServer(run: ToolCallRun): string | null {
  let server: string | null = null;
  for (const call of run.calls) {
    const callServer = getMcpServerForCall(call);
    if (!callServer || (server !== null && server !== callServer)) return null;
    server = callServer;
  }
  return server;
}

export function buildOverviewGroup(run: ToolCallRun): OverviewToolCallGroup {
  const isLoading = run.calls.some((call) => {
    if (call.kind === "thought") return call.status !== "ready";
    const status = describeToolCall(call).status;
    return status === "running" || status === "executing";
  });
  const mcpServer = commonMcpServer(run);
  return {
    mode: "overview",
    run,
    isLoading,
    summary: summarizeToolCalls(run.calls),
    ...(mcpServer ? { mcpServer: formatMcpServerName(mcpServer) } : {}),
  };
}

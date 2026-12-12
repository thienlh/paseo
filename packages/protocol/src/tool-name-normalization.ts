import type { McpToolIdentity } from "./agent-types.js";

const TOOL_TOKEN_REGEX = /[a-z0-9]+/g;
const STANDARD_NAMESPACE_SEPARATOR_REGEX = /[.:/]/;

export function normalizeToolName(name: string): string {
  return name.trim().toLowerCase();
}

export function tokenizeToolName(name: string): string[] {
  const normalized = normalizeToolName(name);
  return normalized.match(TOOL_TOKEN_REGEX) ?? [];
}

export function getToolLeafName(name: string): string | null {
  const tokens = tokenizeToolName(name);
  return tokens.length > 0 ? tokens[tokens.length - 1] : null;
}

export function isSpeakToolName(name: string): boolean {
  return getToolLeafName(name) === "speak";
}

export function isLikelyNamespacedToolName(name: string): boolean {
  const normalized = normalizeToolName(name);
  if (STANDARD_NAMESPACE_SEPARATOR_REGEX.test(normalized)) {
    return true;
  }
  if (!normalized.includes("__")) {
    return false;
  }

  // Keep `__` handling strict to avoid false positives on arbitrary custom names.
  const segments = normalized.split("__").filter((segment) => segment.length > 0);
  if (segments.length >= 3) {
    return true;
  }
  if (segments.length === 2 && segments[1].includes("_")) {
    return true;
  }
  return false;
}

function isPaseoServerName(server: string): boolean {
  const normalized = normalizeToolName(server);
  return normalized === "paseo" || normalized.startsWith("paseo_");
}

/** `mcp` decides when the call carries it; the name is read for calls recorded without it. */
export function isPaseoToolName(name: string, mcp?: McpToolIdentity): boolean {
  const normalized = normalizeToolName(mcp ? mcp.tool : name);
  if (isSpeakToolName(normalized)) {
    return false;
  }
  return getPaseoToolLeafName(name, mcp) !== null;
}

export function getPaseoToolLeafName(name: string, mcp?: McpToolIdentity): string | null {
  if (mcp) {
    return isPaseoServerName(mcp.server) ? normalizeToolName(mcp.tool) : null;
  }
  const normalized = normalizeToolName(name);
  if (normalized.includes("__")) {
    const segments = normalized.split("__").filter((s) => s.length > 0);
    if (segments.length >= 3 && segments[0] === "mcp" && isPaseoServerName(segments[1])) {
      return segments.slice(2).join("__");
    }
    return null;
  }
  if (normalized.includes(".")) {
    const [firstSegment, ...rest] = normalized.split(".");
    return isPaseoServerName(firstSegment) ? rest.join(".") : null;
  }
  return null;
}

export function isLikelyExternalToolName(name: string): boolean {
  const normalized = normalizeToolName(name);
  if (!normalized) {
    return false;
  }
  if (isSpeakToolName(normalized)) {
    return true;
  }
  return isLikelyNamespacedToolName(normalized);
}

export interface McpToolName {
  server: string;
  method: string;
}

const MCP_PREFIX = "mcp__";

export function parseMcpToolName(name: string): McpToolName | null {
  const trimmed = name.trim();
  if (!trimmed.startsWith(MCP_PREFIX)) return null;
  const separator = trimmed.indexOf("__", MCP_PREFIX.length);
  if (separator <= MCP_PREFIX.length || separator + 2 >= trimmed.length) return null;
  return {
    server: trimmed.slice(MCP_PREFIX.length, separator),
    method: trimmed.slice(separator + 2),
  };
}

function identifierWords(identifier: string): string[] {
  return identifier.split(/[._-]+/).filter((word) => word.length > 0);
}

export function formatMcpServerName(server: string): string {
  return identifierWords(server)
    .map((word) => `${word[0]?.toUpperCase()}${word.slice(1)}`)
    .join(" ");
}

export function formatMcpMethodName(method: string): string {
  const words = identifierWords(method).join(" ").toLowerCase();
  return words.length > 0 ? `${words[0]?.toUpperCase()}${words.slice(1)}` : method;
}

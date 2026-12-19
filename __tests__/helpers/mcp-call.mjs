/**
 * mcp-call.mjs — call one tool on an in-process MCP server the way an agent
 * does, and read its answer back as the object the tool wrote.
 */

// The tool's JSON result with its `isError` flag, or `{ rpcError }` when the
// server refused the request itself.
export async function callTool(srv, name, args = {}) {
  const response = await srv.handle({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name, arguments: args },
  })
  if (response.error) return { rpcError: response.error }
  return {
    ...JSON.parse(response.result.content[0].text),
    isError: response.result.isError,
  }
}

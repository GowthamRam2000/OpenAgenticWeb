# WWAW WebMCP bridge

Expose site-owned actions to WebMCP and a WWAW browser network. MIT, ES modules, no runtime dependencies. Use Node 22+ for the CLI.

## Quickstart

Save this as `manifest.json`.

```json
{
  "origin": "https://example.org",
  "name": "catalog",
  "brand": "Catalog",
  "description": "Check public stock counts.",
  "capabilities": [{
    "name": "stock", "description": "Read current stock", "effect": "read",
    "inputSchema": {"type":"object","properties":{"sku":{"type":"string"}},"required":["sku"],"additionalProperties":false}
  }]
}
```

```sh
node cli.mjs emit manifest.json --out public
node cli.mjs check public
```

Add `public/handlers.js` with your own site logic.

```js
export const handlers = {
  async stock({sku}) {
    const response = await fetch('/stock/' + encodeURIComponent(sku))
    if (!response.ok) throw Error('Stock unavailable')
    return response.json()
  }
}
export const confirmWrite = async () => false
```

Serve the files with public CORS for the manifest, links and network. Install the WWAW browser runtime separately and load the top network from your page. Configure your publisher-funded router at `/inference/v1`. The generated discovery documents describe the site. Hosting the router and implementing any advertised A2A transport remain application responsibilities.

## API

- `createBridge(capabilities, options)` accepts the array above with an async `execute(args, context)` per entry. Pass the runtime's scoped `actions` or a raw `registry` with `scope: {base, network}`. WebMCP defaults to navigator or document modelContext. Override with `modelContext`. Returns a Map by name.
- Execution checks object, array and primitive types, required fields, extra fields when disallowed, enum and numeric bounds. It returns `{result, receipt}`. Receipts bind request ID, origin, action, effect, status and duration in milliseconds. The event target defaults to the window and receives `oaw:interaction` even on rejection. Errors reject the call.
- A read must be side-effect free. Draft handlers may only prepare unsent data. WWAW represents drafts conservatively as writes. For `write` or `write-confirm`, declare a fixed `destination` and supply `confirmWrite(review)`. Show the exact destination and arguments to the reviewer. Only boolean true permits this invocation. Handlers must use the supplied context destination and enforce server permissions.
- `generateWWAWArtifacts(config)` returns a filename-to-value object. Optional fields include `sample_queries`, `model`, `peers` (slot to network URL) and `agents` (front agent first). Use `agent(name, description, tools, instructions)` for agents. The CLI also copies the bridge module.
- `validateManifestBundle({manifest, links, network})` returns true or throws on invalid single-network profile invariants. Run the upstream checker separately to verify deployment, CORS and browser execution.

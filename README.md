# Longform

Longform is a personal web app for long-form reading and English reading practice.

The app is MCP-first. The web app stores articles, reading progress, and vocabulary. External agents use the MCP endpoint to import articles. Longform does not run an internal article import agent loop.

## Features

- Article library with unread, reading, finished, and archived states
- Import queue for URLs that wait for an external MCP agent
- MCP tools for static fetching, browser rendering, article writes, and import completion
- Reading view with paper and ink themes, font size, width, and line spacing controls
- Scroll progress sync and reading time tracking
- Selection translation through an OpenAI-compatible chat API
- Vocabulary notebook with source context
- Reading dashboard with article, word, time, and vocabulary counts

## Run locally

You need Go 1.25 or newer, Node.js 24 or newer, and Chrome or Chromium.

```bash
cd web
npm install
npm run build
cd ..
go build -o bin/longform ./cmd/server
LONGFORM_ADDR=:8080 ./bin/longform
```

Open `http://localhost:8080`.

Data is stored in `data/state.json` by default. Set `LONGFORM_DATA` to use another file.

## MCP endpoint

The streamable HTTP MCP endpoint is:

```text
/mcp
```

If you run the server on localhost, the full endpoint is:

```text
http://localhost:8080/mcp
```

Set `LONGFORM_MCP_TOKEN` before you start the server to require a bearer token:

```bash
LONGFORM_MCP_TOKEN=secret-token ./bin/longform
```

Example client configuration:

```json
{
  "mcpServers": {
    "longform": {
      "type": "http",
      "url": "http://localhost:8080/mcp",
      "headers": {
        "Authorization": "Bearer secret-token"
      }
    }
  }
}
```

## Import workflow for agents

1. The user adds a URL in the web app.
2. The agent calls `list_import_requests` with `status` set to `queued`.
3. The agent calls `claim_import_request`.
4. The agent calls `fetch_page` first.
5. If the page depends on JavaScript, the agent calls `render_page`.
6. The agent reads the result and removes navigation, ads, recommendations, comments, and controls.
7. The agent calls `put_article` with normalized blocks.
8. The agent calls `complete_import_request`.
9. If the import cannot complete, the agent calls `fail_import_request` with the reason.

Supported block types are `paragraph`, `heading`, `quote`, `list`, `image`, `code`, and `divider`.

## Main MCP tools

- `list_import_requests`
- `create_import_request`
- `claim_import_request`
- `fetch_page`
- `render_page`
- `put_article`
- `complete_import_request`
- `fail_import_request`
- `list_articles`
- `get_article`
- `update_article`
- `add_vocabulary`
- `list_vocabulary`

## Translation AI

Selection translation uses an OpenAI-compatible chat completion endpoint. Configure it in the web app settings page or with these environment variables:

```bash
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=gpt-4.1-mini
OPENAI_API_KEY=sk-...
```

Article import does not use this setting. External agents control article import through MCP.

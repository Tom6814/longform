# Longform

Longform is a personal reading app for long-form articles and English reading practice.

The app is MCP-first. The interface stores articles, reading progress, and a Words Book. External agents use the MCP endpoint to import articles. Longform does not run an internal article import agent loop.

## Features

- MyGo desktop shell with typed Go and TypeScript IPC
- Browser fallback that uses the same React interface through HTTP APIs
- Quiet article library with a collapsible search control
- Client-side paths for the library, progress, Words Book, settings, and individual articles
- Gray-blue and night-blue dark modes with a bottom Liquid Glass navigation bar
- Import queue for URLs created or claimed by external MCP agents
- MCP tools for static fetching, browser rendering, article writes, and import completion
- Reading view with automatic light and dark themes, paper and ink overrides, font size, width, and line spacing controls
- Reliable scroll progress sync, including leaving the reader mid-scroll, plus reading time tracking
- Selection translation through an OpenAI-compatible chat API
- Words Book for words, phrases, and sentences with collapsible source context
- Server-saved Chinese or English interface language, reader toolbar preference, and optional article contents
- Reading dashboard with article, word, time, and Words Book counts

## Run the MyGo app

You need Go 1.27.3 or newer and Node.js 24 or newer. On Linux you also need GTK 4.6 or newer and WebKitGTK 6.0.

Debian or Ubuntu:

```bash
sudo apt-get install libgtk-4-1 libwebkitgtk-6.0-4
```

Install dependencies and build:

```bash
npm install
npm install --prefix web
npm run build
```

The packaged app is written to `build/linux-amd64` on Linux. For development with the Vite dev server:

```bash
npm run dev
```

The MyGo app also starts the HTTP API and MCP server. The default address is `:8080`; set `LONGFORM_ADDR` to change it.

## Run the browser version

```bash
npm install --prefix web
npm run build --prefix web
go build -o bin/longform ./cmd/server
LONGFORM_ADDR=:8080 ./bin/longform
```

Open `http://localhost:8080`.

The standalone server stores data in `data/state.json` by default. Set `LONGFORM_DATA` to use another file. The MyGo app stores data in its user data directory unless `LONGFORM_DATA` is set.

For a public deployment, set `LONGFORM_PASSWORD` to enable the lightweight login page and cookie session. Set `LONGFORM_SECURE_COOKIE=1` when serving through HTTPS. If `LONGFORM_MCP_TOKEN` is not set, the same password is also required as the MCP bearer token.

## MCP endpoint

The streamable HTTP MCP endpoint is:

```text
/mcp
```

If you run the app on localhost, the full endpoint is:

```text
http://localhost:8080/mcp
```

Set `LONGFORM_MCP_TOKEN` before you start the app to require a bearer token:

```bash
LONGFORM_MCP_TOKEN=secret-token ./build/linux-amd64/longform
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

1. An external agent creates a request with `create_import_request`, or chooses an existing queued request.
2. The agent calls `list_import_requests` with `status` set to `queued`.
3. The agent calls `claim_import_request`.
4. The agent calls `fetch_page` first.
5. If the page depends on JavaScript, the agent calls `render_page`.
6. The agent reads the result and removes navigation, ads, recommendations, comments, and controls.
7. The agent calls `put_article` with normalized blocks.
8. The agent calls `complete_import_request`.
9. If the import cannot complete, the agent calls `fail_import_request` with the reason.

Supported block types are `paragraph`, `heading`, `quote`, `list`, `image`, `audio`, `interactive`, `timeline`, `chart`, `code`, and `divider`. Use the interactive types as simple readable stand-ins for source-site demos. Do not import long article-length audio; short illustrative clips can use `audio` blocks. Preserve stable section ids in `block.anchor`, and write links as Markdown links in text. `#fragment` links jump inside the article.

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

Selection translation uses an OpenAI-compatible chat completion endpoint. English words and phrases are answered in a compact dictionary format such as `adj. 持续的；持久的`, with multiple parts of speech on separate lines; longer passages receive only the Chinese translation. Configure it in the settings page or with these environment variables:

```bash
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=gpt-4.1-mini
OPENAI_API_KEY=sk-...
```

Article import does not use this setting. External agents control article import through MCP.

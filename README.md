# mcp-krs

## Instalacja (zalecana, Windows / macOS / Linux)

Jednorazowo w terminalu (wymaga Node.js 20+):

```bash
npm install -g https://github.com/pwasniowski/mcp-krs/archive/refs/heads/main.tar.gz
```

Potem w `claude_desktop_config.json` (sciezke do folderu sprawdzisz komenda `npm root -g`):

```json
"krs": { "command": "node", "args": ["<npm root -g>/@legal-link/mcp-krs/dist/index.js"] }
```

Windows, domyslnie: `C:\\Users\\<uzytkownik>\\AppData\\Roaming\\npm\\node_modules\\@legal-link\\mcp-krs\\dist\\index.js`.
Aktualizacja: ta sama komenda `npm install -g ...`, potem restart Claude.

Gotowy `dist/` jest w repozytorium, wiec instalacja niczego nie kompiluje (kilka sekund).
Uruchamianie przez `npx -y github:...` (opisane nizej) tez dziala, ale przy pierwszym starcie
bywa wolniejsze niz limit startu Claude Desktop.


## Installation

Repository: [github.com/pwasniowski/mcp-krs](https://github.com/pwasniowski/mcp-krs) (npm package
name: `@legal-link/mcp-krs`). Requires Node 18+.

### Run straight from GitHub (no npm release needed)

```bash
npx -y github:pwasniowski/mcp-krs
```

`npx` clones the repo, installs dependencies and builds `dist/` via the `prepare` script, then
starts the stdio server. Pin a commit or tag with `github:pwasniowski/mcp-krs#<ref>`.

### Claude Desktop

Add to `claude_desktop_config.json` (macOS: `~/Library/Application Support/Claude/`,
Windows: `%APPDATA%\Claude\`) and restart Claude Desktop:

```json
{
  "mcpServers": {
    "krs": {
      "command": "npx",
      "args": ["-y", "github:pwasniowski/mcp-krs"]
    }
  }
}
```

Once published to npm the same works with `"args": ["-y", "@legal-link/mcp-krs"]`.

(Building from source - below.)

[![MCP](https://img.shields.io/badge/MCP-Server-blue)](https://modelcontextprotocol.io) [![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE) [![Node](https://img.shields.io/badge/Node-18%2B-brightgreen)](https://nodejs.org)

MCP server for the **Krajowy Rejestr Sadowy / KRS (National Court Register)** via the official, free
Ministerstwo Sprawiedliwosci (Ministry of Justice) API (`api-krs.ms.gov.pl/api/krs`).

## Why

A law firm asks about a counterparty -> Patron returns full register data:
name, legal form, NIP, REGON, address, share capital, **board composition, representation
rules, commercial proxies (prokurenci)**, primary PKD code, status (active / liquidation /
bankruptcy). Plus a URL to the Ministry of Justice search tool.

Critical for contract work: the question "can this person sign this contract
for company X on their own" reduces to **two moves** -
`krs__get_board` with the KRS number, then comparing the representation rules
against the signing party.

## Tools

- **`get_entity(krs, rejestr?)`** - current extract (full entity data).
- **`get_entity_full(krs, rejestr?)`** - full extract: the current state is computed from the
  entry history (only entries without `nrWpisuWykr`, latest `nrWpisuWprow`), plus former names
  and the number of entries. Full history is not formatted (`status: "degraded"`). Fields that
  cannot be determined print as `brak danych` - never a guessed value; status
  `rozwiazana`/`likwidacja`/`upadlosc` only from a current, non-struck entry in section 6.
- **`get_board(krs, rejestr?)`** - short form: representation body (rules + composition),
  supervisory bodies, commercial proxies (prokurenci).

Parameters:
- `krs` - 1-10 digits, leading zeros padded automatically
  (`28860` -> `0000028860`).
- `rejestr` - `P` (entrepreneurs register, default) or `S` (associations, foundations, SPZOZ);
  case-insensitive, any other value -> `invalid_rejestr`. On `not_found` try the other register.

Every response contains `structuredContent.citations` with fields:
`title`, `url` (Ministry of Justice search), `krs`, `nazwa`, `nip`, `regon`,
`forma_prawna`, `status`, `miejscowosc`, `sad_rejestrowy`, `rejestr`.

Patron reads the field automatically and renders it in the UI panel as a
**"Krajowy Rejestr Sadowy (KRS - MS)"** section.

## Stack

- Node 18+ (built-in `fetch`)
- `@modelcontextprotocol/sdk`
- Stdio transport
- Throttle 500 ms (2 req/s) - the Ministry of Justice API is tolerant, but be polite

## Build + run

```bash
npm install
npm run build
node dist/index.js
```

## Wiring into Patron

In `patron/backend/mcp-servers.json`:

```json
{
  "name": "krs",
  "transport": "stdio",
  "command": "node",
  "args": ["C:/Users/<YOUR-USER>/mcp-krs/dist/index.js"],
  "enabled": true
}
```

## Smoke test

```bash
echo '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"s","version":"0"}}}
{"jsonrpc":"2.0","method":"notifications/initialized"}
{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"get_board","arguments":{"krs":"28860"}}}' \
  | node dist/index.js
```

Should return ORLEN SA, representation rules "two board members
acting jointly", board composition, commercial proxies (prokurenci) + URL.

## GDPR notes / masked names

The Ministry of Justice API (`api-krs.ms.gov.pl`) itself returns **masked** personal data of
natural persons (board members, supervisory board, prokurenci): first letter + asterisks for
first names and surnames (e.g. `J*** K*******`), masked PESEL. The masking is done by the
**source**, not by this connector - the connector cannot unmask it. Whenever masked names are
detected, the tool output says so explicitly (and sets
`structuredContent.dane_osob_zamaskowane_przez_zrodlo: true`) and points to the official full
extract for KYC/AML: [wyszukiwarka-krs.ms.gov.pl](https://wyszukiwarka-krs.ms.gov.pl) (free
current/full extract) or [ekrs.ms.gov.pl](https://ekrs.ms.gov.pl).

## Lineage

API contract from the official documentation
[MS api-krs.ms.gov.pl](https://api-krs.ms.gov.pl). TypeScript implementation from scratch.

## License

MIT.

## Origin

Forked from [matematicsolutions/mcp-krs](https://github.com/matematicsolutions/mcp-krs)
(MIT, original copyright retained in [LICENSE](./LICENSE)); maintained at
[pwasniowski/mcp-krs](https://github.com/pwasniowski/mcp-krs) by Legal Link. The upstream
project is part of the MateMatic connector family:

This connector queries its source live. It is one of the Polish and EU source connectors bundled in [PATRON](https://github.com/matematicsolutions/patron) and works with any MCP client.

- Poland, one server for all sources: [prawo-pl-mcp](https://github.com/matematicsolutions/prawo-pl-mcp) · each source on its own: [mcp-saos](https://github.com/matematicsolutions/mcp-saos) · [mcp-nsa](https://github.com/matematicsolutions/mcp-nsa) · [mcp-isap](https://github.com/matematicsolutions/mcp-isap) · **mcp-krs** (this repo) · [mcp-eureka](https://github.com/matematicsolutions/mcp-eureka) · [kio-orzeczenia-mcp](https://github.com/matematicsolutions/kio-orzeczenia-mcp)
- European Union: [mcp-eu-sparql](https://github.com/matematicsolutions/mcp-eu-sparql) (live) · [mcp-eu-compliance](https://github.com/matematicsolutions/mcp-eu-compliance) (offline corpus)
- A prepared corpus of Polish and EU law with a citation graph: [Repertorium](https://github.com/matematicsolutions/repertorium)

`mcp-saos`, `mcp-nsa`, `mcp-isap`, `mcp-krs` and `mcp-eu-sparql` share one `structuredContent.citations`
contract: each tool returns an array of `{title, url, snippet?, ...metadata}`
that legal agents can render directly in their citation panel.

See [matematicsolutions/.github](https://github.com/matematicsolutions)
for the full org profile.

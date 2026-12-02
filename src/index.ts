#!/usr/bin/env node
// MCP server - Krajowy Rejestr Sadowy (KRS) przez oficjalne API Ministerstwa
// Sprawiedliwosci. Publiczne, darmowe, brak rejestracji klucza.
//
// Endpoint: https://api-krs.ms.gov.pl/api/krs/OdpisAktualny|OdpisPelny/{KRS}
//
// Tooly:
//   - get_entity      - odpis aktualny (kto, gdzie, NIP/REGON, status)
//   - get_entity_full - odpis pelny (z historia wpisow)
//   - get_board       - skrocona reprezentacja: zarzad + sposob reprezentacji
//
// Pelnotekstowy search po nazwie/NIP - poza zakresem MVP (wymaga GUS REGON API
// z rejestracja klucza, oddzielny serwer MCP w przyszlosci).
//
// structuredContent.citations w kazdej zwrotce - Patron czyta automatycznie.

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
    CallToolRequestSchema,
    ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { fetchJson, bladJakoWynik, KrsError, type KrsErrorCode } from "./krs-http.js";
import {
    BRAK,
    daneOsobZamaskowane,
    formatAdres,
    formatPkd,
    liniePrezentacji,
    migawka,
    naglowek,
    podstawowe,
    statusOdpisu,
    tekst,
    wartosciHistoryczne,
    type Odpis,
} from "./odpis.js";

// ---------------------------------------------------------------------------
// HTTP client
// ---------------------------------------------------------------------------

// KRS_BASE_URL nadpisuje zrodlo (testy E2E na lokalnej atrapie API KRS; jak SAOS_BASE_URL).
const BASE_URL = (process.env.KRS_BASE_URL ?? "https://api-krs.ms.gov.pl/api/krs").replace(/\/+$/, "");
const KRS_UI_BASE = "https://wyszukiwarka-krs.ms.gov.pl/krs/PrzegladKrsRoz";
const HTTP_TIMEOUT_MS = 30000;
const DEFAULT_USER_AGENT =
    "mcp-krs/1.3 (+https://github.com/pwasniowski/mcp-krs)";

// Throttle 500ms - api-krs.ms.gov.pl wytrzymuje wiecej, ale grzecznie.
const MIN_INTERVAL_MS = 500;
let lastRequestAt = 0;
async function throttled<T>(fn: () => Promise<T>): Promise<T> {
    const wait = Math.max(0, MIN_INTERVAL_MS - (Date.now() - lastRequestAt));
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastRequestAt = Date.now();
    return fn();
}

// 404 -> null; kazda inna awaria -> KrsError (src/krs-http.ts). Bez ponawiania:
// 401/403 to zmiana zabezpieczen zrodla i decyzja czlowieka, nie petla.
async function apiGet<T>(path: string): Promise<T | null> {
    return (await fetchJson(
        `${BASE_URL}${path}`,
        {
            "User-Agent": DEFAULT_USER_AGENT,
            Accept: "application/json",
            "Accept-Language": "pl-PL,pl;q=0.9",
        },
        HTTP_TIMEOUT_MS,
    )) as T | null;
}

// ---------------------------------------------------------------------------
// KRS validation + helpers
// ---------------------------------------------------------------------------

function normalizeKrs(input: string): string {
    // Numer KRS to 10 cyfr, akceptujemy z mysłnikami lub bez.
    const digits = String(input).replace(/\D/g, "");
    if (digits.length === 0 || digits.length > 10) {
        throw new Error(
            `Nieprawidlowy numer KRS: "${input}". Wymagane 1-10 cyfr (zera wiodace dopelniane).`,
        );
    }
    return digits.padStart(10, "0");
}

function krsUiUrl(krs: string): string {
    return `${KRS_UI_BASE}?krs=${encodeURIComponent(krs)}`;
}

// ---------------------------------------------------------------------------
// Parsowanie odpisu - src/odpis.ts (czyste funkcje, testowane bez serwera)
// ---------------------------------------------------------------------------

interface OdpisResponse {
    odpis?: Odpis;
}

// ---------------------------------------------------------------------------
// Citation builder
// ---------------------------------------------------------------------------

interface KrsCitation {
    title: string;
    url: string;
    snippet?: string;
    krs: string;
    nazwa?: string;
    nip?: string;
    regon?: string;
    forma_prawna?: string;
    status?: string;
    miejscowosc?: string;
    sad_rejestrowy?: string;
    rejestr?: string;
    odpis_date?: string;
}

/** `odpis` musi byc stanem biezacym (odpis aktualny albo `migawka()` odpisu pelnego). */
function buildCitation(krs: string, odpis: Odpis): KrsCitation {
    const p = podstawowe(odpis);
    const n = naglowek(odpis);
    const nazwa = p.nazwa ?? `KRS ${krs}`;
    const title = p.formaPrawna ? `${nazwa} (${p.formaPrawna})` : nazwa;
    const snippetParts: string[] = [];
    if (p.miejscowosc) snippetParts.push(p.miejscowosc);
    if (p.nip) snippetParts.push(`NIP ${p.nip}`);
    if (p.regon) snippetParts.push(`REGON ${p.regon}`);
    const sad = tekst(n.oznaczenieSaduDokonujacegoOstatniegoWpisu);
    const rejestr = tekst(n.rejestr);
    const data = tekst(n.stanZDnia) ?? tekst(n.dataCzasOdpisu);

    return {
        title,
        url: krsUiUrl(krs),
        ...(snippetParts.length && { snippet: snippetParts.join(" · ") }),
        krs,
        ...(p.nazwa && { nazwa: p.nazwa }),
        ...(p.nip && { nip: p.nip }),
        ...(p.regon && { regon: p.regon }),
        ...(p.formaPrawna && { forma_prawna: p.formaPrawna }),
        status: statusOdpisu(odpis),
        ...(p.miejscowosc && { miejscowosc: p.miejscowosc }),
        ...(sad && { sad_rejestrowy: sad }),
        ...(rejestr && { rejestr }),
        ...(data && { odpis_date: data }),
    };
}

// ---------------------------------------------------------------------------
// Provenance w kazdym udanym wyniku (wzorzec soba-labs/krs-mcp #1, `src/tools/common.ts:38-51`):
// zrodlo, czas pobrania, czas wytworzenia i co zrobil konektor - pod warunki ponownego
// wykorzystania informacji sektora publicznego MS. Inaczej niz SAOS, KRS PODAJE czas
// wytworzenia odpisu (`dataCzasOdpisu`); przepisujemy go doslownie w formacie MS
// (DD.MM.YYYY HH:MM:SS, strefy zrodlo nie podaje - nie zgadujemy). Brak pola = jawne null.
// ---------------------------------------------------------------------------

function provenance(source: string, odpis: Odpis, processing: string) {
    const produced =
        odpis.naglowekA?.dataCzasOdpisu ?? odpis.naglowekP?.dataCzasOdpisu;
    return {
        source,
        retrieved_at: new Date().toISOString(),
        source_produced_at: typeof produced === "string" ? produced : null,
        processing,
    };
}

const PROCESSING_ENTITY =
    "Odpis aktualny z API KRS MS bez zmian merytorycznych; konektor wybral pola (dane podmiotu, " +
    "adres, kapital, reprezentacja, organy nadzoru, prokurenci, PKD), wyliczyl status z dzialu 6 " +
    "i zbudowal citations. Dane osob fizycznych w postaci, w jakiej poda je zrodlo (API KRS je maskuje).";
const PROCESSING_ENTITY_FULL =
    "Odpis pelny z API KRS MS; konektor wyliczyl stan biezacy z historii wpisow (tylko wpisy bez " +
    "nrWpisuWykr, najnowszy nrWpisuWprow), wyliczyl status z niewykreslonych wpisow dzialu 6, " +
    "podal poprzednie nazwy; pelnej historii wpisow nie formatuje.";
const PROCESSING_BOARD =
    "Odpis aktualny z API KRS MS bez zmian merytorycznych; konektor wybral tylko dzial 2 " +
    "(reprezentacja, sposob reprezentacji, organy nadzoru, prokurenci) i zbudowal citations. " +
    "Dane osob fizycznych w postaci, w jakiej poda je zrodlo (API KRS je maskuje).";

// ---------------------------------------------------------------------------
// Text formatters - kazde pole przez tekst(): nigdy "[object Object]", brak = "brak danych"
// ---------------------------------------------------------------------------

/** `odpis` = stan biezacy (odpis aktualny albo migawka odpisu pelnego). */
function formatEntity(krs: string, odpis: Odpis, tytul?: string): string {
    const p = podstawowe(odpis);
    const n = naglowek(odpis);
    const d1 = odpis.dane?.dzial1;
    const kapital = d1?.kapital?.wysokoscKapitaluZakladowego;
    const opp = d1?.danePodmiotu?.czyPosiadaStatusOPP;

    const lines: string[] = [
        tytul ?? `=== Odpis ${tekst(odpis.rodzaj) ?? "aktualny"} KRS ${krs} ===`,
        "",
        `Nazwa        : ${p.nazwa ?? BRAK}`,
        `Forma prawna : ${p.formaPrawna ?? BRAK}`,
        `NIP          : ${p.nip ?? BRAK}`,
        `REGON        : ${p.regon ?? BRAK}`,
        `Status       : ${statusOdpisu(odpis)}`,
        `Adres        : ${formatAdres(d1?.siedzibaIAdres?.adres)}`,
        `Rejestr      : ${tekst(n.rejestr) ?? BRAK}`,
    ];
    if (opp === true) lines.push("Status OPP   : TAK (organizacja pozytku publicznego)");
    const kw = tekst(kapital?.wartosc);
    if (kw) lines.push(`Kapital zakl.: ${kw} ${tekst(kapital?.waluta) ?? ""}`.trim());
    const nadzor = tekst(d1?.organSprawujacyNadzor?.nazwa);
    if (nadzor) lines.push(`Organ nadzoru (dzial 1): ${nadzor}`);

    lines.push("", "--- Reprezentacja (dzial 2) ---", ...liniePrezentacji(odpis.dane));

    const pd = odpis.dane?.dzial3?.przedmiotDzialalnosci;
    const glowne = Array.isArray(pd?.przedmiotPrzewazajacejDzialalnosci)
        ? pd.przedmiotPrzewazajacejDzialalnosci
        : [];
    const pozostale = Array.isArray(pd?.przedmiotPozostalejDzialalnosci)
        ? pd.przedmiotPozostalejDzialalnosci
        : [];
    if (glowne.length || pozostale.length) {
        lines.push("", "--- Przedmiot dzialalnosci (PKD) ---");
        lines.push(`Przewazajacy: ${glowne.length ? formatPkd(glowne[0]) : BRAK}`);
        if (pozostale.length) lines.push(`Pozostalych pozycji PKD: ${pozostale.length}`);
    }

    lines.push("", `URL rejestru: ${krsUiUrl(krs)}`);
    const stan = tekst(n.stanZDnia);
    if (stan) lines.push(`Stan na dzien: ${stan}`);
    const czas = tekst(n.dataCzasOdpisu);
    if (czas) lines.push(`Odpis z     : ${czas}`);
    const rej = tekst(n.dataRejestracjiWKRS);
    if (rej) lines.push(`Data wpisu  : ${rej}`);
    const ost = tekst(n.dataOstatniegoWpisu);
    if (ost) lines.push(`Ostatni wpis: ${ost} (Nr ${tekst(n.numerOstatniegoWpisu) ?? BRAK})`);
    const sad = tekst(n.oznaczenieSaduDokonujacegoOstatniegoWpisu);
    if (sad) lines.push(`Sad rej.    : ${sad}`);
    return lines.join("\n");
}

function formatBoardOnly(krs: string, odpis: Odpis): string {
    const p = podstawowe(odpis);
    const n = naglowek(odpis);
    const lines: string[] = [
        `=== Reprezentacja KRS ${krs} - ${p.nazwa ?? BRAK} ===`,
        `Status: ${statusOdpisu(odpis)}`,
        "",
        ...liniePrezentacji(odpis.dane),
        "",
        `URL rejestru: ${krsUiUrl(krs)}`,
    ];
    const stan = tekst(n.stanZDnia) ?? tekst(n.dataCzasOdpisu);
    if (stan) lines.push(`Stan na dzien: ${stan}`);
    return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Tool definitions
// ---------------------------------------------------------------------------

const REJESTR_OPTIONS = ["P", "S"] as const;

// ---------------------------------------------------------------------------
// Instructions (procedural orchestration)
// Pattern z dograh-hq/dograh v1.31.0 (BSD-2) via mcp-eu-compliance v0.2.0.
// ---------------------------------------------------------------------------

const INSTRUCTIONS = `Ten serwer MCP udostepnia Krajowy Rejestr Sadowy (KRS) przez oficjalne darmowe API Ministerstwa Sprawiedliwosci (api.krs.ms.gov.pl). Dane KRS publiczne ale RODO dotyczy przy laczeniu (zarzad = osoby fizyczne).

## Kolejnosc wywolan

### Stan aktualny podmiotu
1. \`get_entity\` - odpis aktualny po KRS (np. '0000028860' lub krocej '28860' - auto-padding). Zwraca nazwe, NIP, REGON, adres, kapital, zarzad, prokurentow, status.

### Tylko reprezentacja
2. \`get_board\` - skrocony: tylko organ reprezentacji (sklad + sposob reprezentacji), organy nadzoru i prokurenci. Szybciej niz get_entity gdy potrzebujesz tylko "kto reprezentuje X".

### Historia zmian
3. \`get_entity_full\` - odpis pelny: konektor wylicza z historii wpisow stan BIEZACY (tylko niewykreslone wpisy) + poprzednie nazwy i liczbe wpisow. Pelnej historii nie formatuje (wynik \`degraded\`). Gdy pole nie da sie ustalic - "brak danych", nigdy zgadywanie.

## Twarde ograniczenia

- **Snapshot in time** - odpis ma date wystawienia. Cytowanie "KRS na dzien YYYY-MM-DD" jest KLUCZOWE. Outdated = blad merytoryczny.
- **Rejestr P (przedsiebiorcy) vs S (stowarzyszenia, inne organizacje spoleczne i zawodowe, fundacje, SPZOZ)** - default P. Fundacja/stowarzyszenie moze byc w obu (S, a gdy prowadzi dzialalnosc gospodarcza - takze P); przy \`not_found\` sprobuj drugi rejestr.
- **Dane osob fizycznych sa MASKOWANE PRZEZ ZRODLO** - API KRS zwraca imiona i nazwiska jako pierwsza litere + gwiazdki (np. 'J*** K*******'), PESEL zamaskowany. To nie blad konektora; \`structuredContent.dane_osob_zamaskowane_przez_zrodlo\` = true. Do KYC/AML odeslij do oficjalnego odpisu: https://wyszukiwarka-krs.ms.gov.pl lub https://ekrs.ms.gov.pl. NIE zgaduj pelnych nazwisk.
- **NIE buduj profili osob fizycznych** - get_board zwraca jak sa, ale agregacja "ktora osoba w ilu zarzadach" to ryzyko RODO (cel przetwarzania). To powinno byc w produkcie z podstawa, NIE w konektorze.
- **Stateless, bez cache** - kazde wywolanie fresh do MS API.
- **\`structuredContent.citations\`**: title (nazwa podmiotu), url (krs.ms.gov.pl), krs_number, odpis_date, rejestr. Cytuj w odpowiedzi.

## Iteracja po bledach

Tool zwraca \`isError: true\` + tekst z prefixem \`[code]\`; \`structuredContent\` niesie \`error_code\`, \`fault\` (caller/upstream/network/server) i \`retryable\`. Ponawiaj TYLKO przy \`retryable: true\`, i to raz. Kody:
- \`missing_arg\` - brak \`krs\` (numer 1-10 cyfr wymagany).
- \`invalid_krs\` - format nieprawidlowy (np. niecyfry, ponad 10 cyfr).
- \`invalid_rejestr\` - \`rejestr\` inny niz 'P' lub 'S'.
- \`not_found\` - KRS nie istnieje w danym rejestrze. Sprobuj drugi rejestr (P↔S) lub sprawdz cyfry.
- \`rate_limited\` - zrodlo ogranicza liczbe zapytan; odczekaj \`retry_after_s\` i ponow raz.
- \`forbidden\` - API KRS odmowilo dostepu (401/403). NIE ponawiaj, nie obchodz zabezpieczen; powiedz uzytkownikowi.
- \`upstream_unavailable\` - API KRS nie odpowiada (5xx, timeout, siec). Ponow raz pozniej.
- \`upstream_shape\` - zrodlo oddalo cos innego niz odpis JSON. To NIE jest brak podmiotu.
- \`upstream_error\` - inna nieoczekiwana odpowiedz API KRS. Powiedz o awarii zamiast zgadywac.
- \`internal_error\` - blad tego serwera, nie zrodla. Nie ponawiaj.

Kazdy udany wynik niesie \`structuredContent.provenance\`: \`source\` (URL odpisu), \`retrieved_at\`, \`source_produced_at\` (czas wytworzenia odpisu z naglowka MS, doslownie; null gdy brak) i \`processing\`.

## Styl odpowiedzi

- Cytuj z data odpisu: "KRS 0000028860 (PKO BP S.A., odpis na 2026-05-25)".
- Dla zarzadu wymien funkcje + nazwiska + role (Prezes/Czlonek), z disclaimerem o RODO przy publikacji. Gdy nazwiska sa zamaskowane przez zrodlo - powiedz to wprost i podaj link do oficjalnego odpisu.
- NIE wymyslaj nazw firm ani sklad zarzadu - wszystko z \`structuredContent.citations\`.`;

const READ_ONLY_ANNOTATIONS = {
    readOnlyHint: true,
    idempotentHint: true,
    destructiveHint: false,
    openWorldHint: true, // upstream MS API live
} as const;

const TOOLS = [
    {
        name: "get_entity",
        annotations: READ_ONLY_ANNOTATIONS,
        description:
            "Pobiera ODPIS AKTUALNY z Krajowego Rejestru Sadowego po numerze KRS. " +
            "Zwraca pelne dane podmiotu: nazwa, forma prawna, NIP, REGON, adres, " +
            "kapital zakladowy, reprezentacja (zarzad + sposob reprezentacji), " +
            "prokurenci, glowny PKD, status (aktywny/likwidacja/upadlosc) + URL " +
            "do wyszukiwarki KRS. Numer KRS uzupelnij zerami wiodacymi (lub podaj " +
            "krotszy - zostanie wyrównany do 10 cyfr).",
        inputSchema: {
            type: "object",
            properties: {
                krs: {
                    type: "string",
                    description:
                        "Numer KRS (1-10 cyfr, np. '28860' -> automatyczne '0000028860').",
                },
                rejestr: {
                    type: "string",
                    description:
                        "Rejestr: 'P' = przedsiebiorcow (domyslnie), 'S' = stowarzyszen/fundacji/SPZOZ.",
                    enum: ["P", "S"],
                },
            },
            required: ["krs"],
        },
    },
    {
        name: "get_entity_full",
        annotations: READ_ONLY_ANNOTATIONS,
        description:
            "Pobiera ODPIS PELNY z KRS i wylicza z historii wpisow stan biezacy (nazwa, NIP, " +
            "REGON, status, adres, reprezentacja) + poprzednie nazwy i liczbe wpisow. Pelnej " +
            "historii (dawne sklady organow) nie formatuje - po nia odeslij do wyszukiwarki KRS.",
        inputSchema: {
            type: "object",
            properties: {
                krs: {
                    type: "string",
                    description: "Numer KRS (1-10 cyfr).",
                },
                rejestr: {
                    type: "string",
                    description: "Rejestr: 'P' (default) lub 'S'.",
                    enum: ["P", "S"],
                },
            },
            required: ["krs"],
        },
    },
    {
        name: "get_board",
        annotations: READ_ONLY_ANNOTATIONS,
        description:
            "SKROCONA wersja: tylko sklad zarzadu + sposob reprezentacji + organy nadzoru + prokurenci. " +
            "UWAGA: API KRS maskuje imiona i nazwiska osob fizycznych (pierwsza litera + gwiazdki) - " +
            "pelne dane w oficjalnym odpisie na wyszukiwarka-krs.ms.gov.pl. " +
            "Szybciej niz get_entity gdy potrzebujesz tylko 'kto reprezentuje X'. " +
            "Bazuje na odpisie aktualnym.",
        inputSchema: {
            type: "object",
            properties: {
                krs: {
                    type: "string",
                    description: "Numer KRS (1-10 cyfr).",
                },
                rejestr: {
                    type: "string",
                    description: "Rejestr: 'P' (default) lub 'S'.",
                    enum: ["P", "S"],
                },
            },
            required: ["krs"],
        },
    },
] as const;

// ---------------------------------------------------------------------------
// MCP Server setup
// ---------------------------------------------------------------------------

// Strukturalne kody bledow - jedna tabela KODY w src/krs-http.ts (wina, ponawialnosc,
// co zrobic); drift test pilnuje jej w obie strony z INSTRUCTIONS.
type ErrorCode = KrsErrorCode;

function errorResult(text: string, code: ErrorCode) {
    return bladJakoWynik(new KrsError(code, text));
}

const server = new Server(
    { name: "mcp-krs", version: "1.3.2" },
    { capabilities: { tools: {} }, instructions: INSTRUCTIONS },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: TOOLS.map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema,
        annotations: t.annotations,
    })),
}));

async function fetchOdpis(
    krs: string,
    rejestr: string,
    typ: "OdpisAktualny" | "OdpisPelny",
): Promise<{ krs: string; odpis: Odpis | null; source: string }> {
    const normalized = normalizeKrs(krs);
    const path = `/${typ}/${normalized}?rejestr=${encodeURIComponent(rejestr)}&format=json`;
    const source = `${BASE_URL}${path}`;
    const data = await throttled(() => apiGet<OdpisResponse>(path));
    if (data === null) return { krs: normalized, odpis: null, source };
    // 200 bez obiektu `odpis` to zmiana kontraktu zrodla, nie brak podmiotu
    // (do 2026-10-13 konczylo sie jako `not_found` "sprawdz cyfry").
    if (typeof data !== "object" || typeof data.odpis !== "object" || data.odpis === null) {
        throw new KrsError(
            "upstream_shape",
            `API KRS oddalo JSON bez obiektu 'odpis' (zmiana kontraktu?): ${source}`,
        );
    }
    return { krs: normalized, odpis: data.odpis, source };
}

// Claude Code (i niektore inne klienty MCP) pokazuja modelowi TYLKO structuredContent, gdy jest
// obecne - pelny tekst odpowiedzi (content[].text) wtedy ginie (zgloszone 2026-12-02: sklad zarzadu,
// tresc przepisu). Dlatego kazdy wynik z structuredContent dostaje w nim tez pole "text" z pelna trescia.
export function zPelnymTekstem<T>(wynik: T): T {
    const r = wynik as unknown as { content?: Array<{ type?: string; text?: string }>; structuredContent?: unknown };
    const sc = r?.structuredContent;
    if (!sc || typeof sc !== "object" || Array.isArray(sc) || !Array.isArray(r.content)) return wynik;
    const tekst = r.content.filter((c) => c?.type === "text" && typeof c.text === "string").map((c) => c.text).join("\n\n");
    if (!tekst) return wynik;
    const klucz = "text" in (sc as Record<string, unknown>) ? "tresc_pelna" : "text";
    r.structuredContent = { [klucz]: tekst, ...(sc as Record<string, unknown>) };
    return wynik;
}
{
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const zarejestruj = server.setRequestHandler.bind(server) as (...a: any[]) => unknown;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (server as any).setRequestHandler = (schema: unknown, handler: (...a: any[]) => unknown) =>
        zarejestruj(
            schema,
            schema === CallToolRequestSchema
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                ? async (...a: any[]) => zPelnymTekstem(await handler(...a))
                : handler,
        );
}

server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    const a = (args ?? {}) as Record<string, unknown>;
    const krsRaw = a.krs;
    // Rejestr: "P"/"S" bez wzgledu na wielkosc liter; inna wartosc to blad, nie cichy fallback na P.
    let rejestr = "P";
    if (a.rejestr !== undefined && a.rejestr !== null && a.rejestr !== "") {
        const r = String(a.rejestr).trim().toUpperCase();
        if (r !== "P" && r !== "S") {
            return errorResult(
                `parametr 'rejestr' = '${String(a.rejestr)}' nieprawidlowy. Dozwolone: 'P' (przedsiebiorcow) lub 'S' (stowarzyszen, fundacji, SPZOZ).`,
                "invalid_rejestr",
            );
        }
        rejestr = r;
    }

    if (typeof krsRaw !== "string" || krsRaw.length === 0) {
        return errorResult(
            "parametr 'krs' (numer rejestrowy 1-10 cyfr) jest wymagany.",
            "missing_arg",
        );
    }
    if (!/^\d{1,10}$/.test(krsRaw)) {
        return errorResult(
            `numer KRS '${krsRaw}' nieprawidlowy. Wymagane 1-10 cyfr (np. '28860' lub '0000028860').`,
            "invalid_krs",
        );
    }

    try {
        switch (name) {
            case "get_entity": {
                const { krs, odpis, source } = await fetchOdpis(
                    krsRaw,
                    rejestr,
                    "OdpisAktualny",
                );
                if (!odpis) {
                    return errorResult(
                        `Brak wpisu o numerze KRS ${krs} w rejestrze "${rejestr}". Sprawdz w wyszukiwarce: ${krsUiUrl(krs)}. Sprobuj tez drugi rejestr (${rejestr === "P" ? "S" : "P"}).`,
                        "not_found",
                    );
                }
                return {
                    content: [{ type: "text", text: formatEntity(krs, odpis) }],
                    structuredContent: {
                        dane_osob_zamaskowane_przez_zrodlo: daneOsobZamaskowane(odpis.dane),
                        citations: [buildCitation(krs, odpis)],
                        provenance: provenance(source, odpis, PROCESSING_ENTITY),
                    },
                };
            }

            case "get_entity_full": {
                const { krs, odpis, source } = await fetchOdpis(
                    krsRaw,
                    rejestr,
                    "OdpisPelny",
                );
                if (!odpis) {
                    return errorResult(
                        `Brak odpisu pelnego dla KRS ${krs} (rejestr "${rejestr}"). Sprobuj drugi rejestr (${rejestr === "P" ? "S" : "P"}).`,
                        "not_found",
                    );
                }
                // Do 2026-10-13 odpis pelny szedl przez szablon odpisu aktualnego: tablice
                // historii drukowaly sie jako "[object Object]", a pusty kontener dzialu 6
                // dawal "rozwiazana" dla aktywnej spolki. Teraz caly odpis sprowadzamy do stanu
                // biezacego (migawka: tylko niewykreslone wpisy, najnowszy nrWpisuWprow) i
                // formatujemy tym samym, odpornym formatterem co odpis aktualny.
                const biez = migawka(odpis) as Odpis;
                const dawneNazwy = wartosciHistoryczne(
                    odpis.dane?.dzial1?.danePodmiotu?.nazwa,
                    "nazwa",
                );
                const partial = {
                    dlaczego:
                        "Odpis pelny niesie historie wszystkich wpisow (setki KB); konektor podaje " +
                        "stan biezacy wyliczony z historii i liste poprzednich nazw.",
                    czego_brakuje:
                        "Pelna historia wpisow (dawne sklady organow, zmiany adresu, kapitalu, PKD) " +
                        "nie jest sformatowana w tej odpowiedzi.",
                    jak_uzupelnic:
                        "Stan biezacy potwierdzisz `get_entity`; pelna historia wpisow: odpis pelny " +
                        `w wyszukiwarce KRS (${krsUiUrl(krs)}).`,
                };
                const n = naglowek(odpis);
                const tekstWyniku = [
                    `Wynik niepelny: ${partial.czego_brakuje} ${partial.dlaczego} ${partial.jak_uzupelnic}`,
                    "",
                    formatEntity(
                        krs,
                        biez,
                        `=== Odpis pelny KRS ${krs} - stan biezacy wyliczony z historii wpisow ===`,
                    ),
                    "",
                    "--- Historia (skrot) ---",
                    `Liczba wpisow w rejestrze: ${tekst(n.numerOstatniegoWpisu) ?? BRAK}`,
                    `Poprzednie nazwy: ${dawneNazwy.length ? dawneNazwy.join(" | ") : "brak (lub brak danych)"}`,
                ].join("\n");
                return {
                    content: [{ type: "text", text: tekstWyniku }],
                    structuredContent: {
                        status: "degraded",
                        partial_result: partial,
                        dane_osob_zamaskowane_przez_zrodlo: daneOsobZamaskowane(biez.dane),
                        citations: [buildCitation(krs, biez)],
                        provenance: provenance(source, odpis, PROCESSING_ENTITY_FULL),
                    },
                };
            }

            case "get_board": {
                const { krs, odpis, source } = await fetchOdpis(
                    krsRaw,
                    rejestr,
                    "OdpisAktualny",
                );
                if (!odpis) {
                    return errorResult(
                        `Brak wpisu o numerze KRS ${krs} w rejestrze "${rejestr}". Sprobuj drugi rejestr (${rejestr === "P" ? "S" : "P"}).`,
                        "not_found",
                    );
                }
                return {
                    content: [
                        { type: "text", text: formatBoardOnly(krs, odpis) },
                    ],
                    structuredContent: {
                        dane_osob_zamaskowane_przez_zrodlo: daneOsobZamaskowane(odpis.dane),
                        citations: [buildCitation(krs, odpis)],
                        provenance: provenance(source, odpis, PROCESSING_BOARD),
                    },
                };
            }

            default:
                return errorResult(`Nieznane narzedzie: ${name}`, "missing_arg");
        }
    } catch (err: unknown) {
        // Kod z KrsError (wina + ponawialnosc z KODY); cokolwiek innego to `internal_error`.
        // Do 2026-10-13: regex /404|not found/ na tresci bledu + "Sprobuj ponownie" dla reszty.
        return bladJakoWynik(err);
    }
});

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

async function main() {
    const transport = new StdioServerTransport();
    await server.connect(transport);
    process.stderr.write("mcp-krs server started (stdio transport)\n");
}

void REJESTR_OPTIONS;

main().catch((err) => {
    process.stderr.write(`Fatal error: ${err}\n`);
    process.exit(1);
});

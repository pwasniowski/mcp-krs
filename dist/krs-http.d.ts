/**
 * HTTP do API KRS (Ministerstwo Sprawiedliwosci) + jeden katalog bledow (kanon MCP 6b/6c).
 *
 * Osobny modul, zeby testy (test/krs-http.test.mjs) mogly go importowac bez startu
 * serwera MCP na stdio. Wzorzec: mcp-saos `src/saos-http.ts`.
 */
/** Czyja wina: caller (pytanie), upstream (API KRS), network (siec), server (ten serwer). */
export type Fault = "caller" | "upstream" | "network" | "server";
export type KrsErrorCode = "missing_arg" | "invalid_krs" | "invalid_rejestr" | "not_found" | "rate_limited" | "forbidden" | "upstream_unavailable" | "upstream_shape" | "upstream_error" | "internal_error";
/** Jedna tabela: kod -> wina, czy ponawiac, co zrobic. Drift test pilnuje jej w obie strony. */
export declare const KODY: Record<KrsErrorCode, {
    fault: Fault;
    retryable: boolean;
    coZrobic: string;
}>;
export declare class KrsError extends Error {
    readonly code: KrsErrorCode;
    readonly fault: Fault;
    readonly retryable: boolean;
    readonly status?: number;
    readonly retryAfterS?: number;
    constructor(code: KrsErrorCode, message: string, opts?: {
        status?: number;
        retryAfterS?: number;
        fault?: Fault;
    });
}
/**
 * Wyjatek albo KrsError -> wynik MCP z kodem, wina i ponawialnoscia.
 * Wyjatek spoza KrsError (TypeError w formatterze itp.) to `internal_error` z wina `server` -
 * do 2026-10-13 kazdy taki blad szedl jako "Blad komunikacji z API MS KRS, sprobuj ponownie".
 */
export declare function bladJakoWynik(err: unknown): {
    content: {
        type: "text";
        text: string;
    }[];
    structuredContent: Record<string, unknown>;
    isError: boolean;
};
/**
 * Klasyfikacja odpowiedzi API KRS. Czysta funkcja: status + typ + cialo -> JSON | null | KrsError.
 * 404 -> null (brak podmiotu; komunikat z podpowiedzia rejestru buduje narzedzie).
 * Typ zawartosci sprawdzamy ZANIM sparsujemy - inaczej strona HTML/200 konczy jako blad parsera.
 */
export declare function klasyfikuj(url: string, status: number, contentType: string, body: string, retryAfter?: string | null): unknown;
/**
 * GET JSON z API KRS; 404 -> null, kazda inna awaria -> KrsError z kodem z KODY.
 * Timeout obejmuje takze czytanie ciala (odpis pelny potrafi miec setki kB).
 */
export declare function fetchJson(url: string, headers: Record<string, string>, timeoutMs?: number): Promise<unknown>;
//# sourceMappingURL=krs-http.d.ts.map
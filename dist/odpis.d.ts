/**
 * Parsowanie odpisu KRS (aktualnego i pelnego) do bezpiecznego tekstu.
 *
 * Osobny modul (czyste funkcje), zeby testy mogly go importowac bez startu serwera MCP.
 *
 * Zasady (po bledzie z odpisem pelnym, zgloszonym na KRS 0000028860):
 * - nigdy nie drukujemy obiektu/tablicy jako tekstu ("[object Object]"): kazde pole idzie
 *   przez `tekst()`, a gdy wartosci nie da sie ustalic - "brak danych", nie zgadywanie;
 * - odpis pelny trzyma pola jako TABLICE HISTORII wpisow `{ ..., nrWpisuWprow, nrWpisuWykr? }`;
 *   `migawka()` sprowadza go do stanu biezacego (tylko wpisy bez `nrWpisuWykr`);
 * - status "rozwiazana"/"likwidacja"/"upadlosc"/"zawieszona" wylacznie z BIEZACEGO,
 *   niewykreslonego wpisu z trescia w dziale 6 - nigdy z samego istnienia (pustej) sekcji.
 */
export declare const BRAK = "brak danych";
export interface Naglowek {
    rejestr?: string;
    numerKRS?: string;
    dataCzasOdpisu?: string;
    stanZDnia?: string;
    dataRejestracjiWKRS?: string;
    numerOstatniegoWpisu?: number | string;
    dataOstatniegoWpisu?: string;
    oznaczenieSaduDokonujacegoOstatniegoWpisu?: string;
    [k: string]: unknown;
}
export interface OsobaSkladuOrganu {
    nazwisko?: {
        nazwiskoICzlon?: string;
        pierwszeImie?: string;
        drugieImie?: string;
    } | string;
    imiona?: {
        imie?: string;
        imieDrugie?: string;
    } | string;
    identyfikator?: {
        pesel?: string;
    };
    funkcjaWOrganie?: string;
    funkcja?: string;
    czyZawieszona?: boolean;
    rodzajProkury?: string;
    nazwa?: string;
    [k: string]: unknown;
}
export interface Organ {
    nazwaOrganu?: string;
    nazwa?: string;
    sklad?: OsobaSkladuOrganu[];
    sposobReprezentacji?: string;
    [k: string]: unknown;
}
export interface Pkd {
    opis?: string;
    kodDzial?: string;
    kodKlasa?: string;
    kodPodklasa?: string;
    kodPKD?: string;
}
export interface OdpisData {
    dzial1?: {
        danePodmiotu?: {
            formaPrawna?: unknown;
            identyfikatory?: unknown;
            nazwa?: unknown;
            czyPosiadaStatusOPP?: unknown;
            [k: string]: unknown;
        };
        siedzibaIAdres?: {
            siedziba?: Record<string, unknown>;
            adres?: Record<string, unknown>;
            adresPocztyElektronicznej?: unknown;
            adresStronyInternetowej?: unknown;
            [k: string]: unknown;
        };
        kapital?: {
            wysokoscKapitaluZakladowego?: {
                wartosc?: unknown;
                waluta?: unknown;
            };
            [k: string]: unknown;
        };
        organSprawujacyNadzor?: {
            nazwa?: unknown;
        };
        [k: string]: unknown;
    };
    dzial2?: {
        reprezentacja?: Organ;
        organNadzoru?: Organ[];
        prokurenci?: OsobaSkladuOrganu[];
        [k: string]: unknown;
    };
    dzial3?: {
        przedmiotDzialalnosci?: {
            przedmiotPrzewazajacejDzialalnosci?: Pkd[];
            przedmiotPozostalejDzialalnosci?: Pkd[];
        };
        [k: string]: unknown;
    };
    dzial6?: {
        likwidacja?: unknown;
        rozwiazanieUniewaznienie?: unknown;
        zawieszenieDzialalnosci?: unknown;
        postepowanieUpadlosciowe?: unknown;
        [k: string]: unknown;
    };
    [k: string]: unknown;
}
export interface Odpis {
    rodzaj?: string;
    naglowekA?: Naglowek;
    naglowekP?: Naglowek;
    dane?: OdpisData;
}
/** Wartosc skalarna jako tekst; obiekt, tablica, pusty string -> undefined (nigdy "[object Object]"). */
export declare function tekst(v: unknown): string | undefined;
export declare function naglowek(odpis: Odpis): Naglowek;
/** Wpis wykreslony = ma niepuste `nrWpisuWykr`. */
export declare function wykreslony(e: unknown): boolean;
/**
 * Odpis (pelny lub aktualny) -> stan biezacy. Tablica historii jednej wartosci
 * (`[{ <klucz>: wartosc, nrWpisuWprow, nrWpisuWykr? }]` albo `[{ ...pola, nrWpisuWprow }]`)
 * staje sie wartoscia z najnowszego NIEWYKRESLONEGO wpisu (obiekty z kilku biezacych wpisow
 * sa scalane - np. REGON i NIP wpisane osobnymi wpisami). Brak biezacego wpisu -> undefined.
 * Listy (sklad, prokurenci, PKD...) zostaja listami, bez wykreslonych pozycji.
 * Odpis aktualny (bez metryki wpisow) przechodzi bez zmian.
 */
export declare function migawka(x: unknown, klucz?: string): unknown;
/** Poprzednie (wykreslone) wartosci pola historii, np. dawne nazwy. Odpis aktualny -> []. */
export declare function wartosciHistoryczne(pole: unknown, klucz: string): string[];
/**
 * Czy sekcja niesie BIEZACY wpis z trescia. Odpis pelny ma np. `dzial6.rozwiazanieUniewaznienie`
 * jako PUSTY kontener `{ okreslenieOkolicznosci: [] }` (zmierzone na zywo) - to NIE jest
 * rozwiazanie. Wpis z `nrWpisuWykr` jest wykreslony, czyli nieaktualny.
 */
export declare function maBiezacaTresc(x: unknown): boolean;
export declare function detectStatus(d?: OdpisData): string;
/** Status z odpisu; podmiot wykreslony z rejestru (data wykreslenia w naglowku) ma pierwszenstwo. */
export declare function statusOdpisu(odpis: Odpis): string;
export interface PodstawowePola {
    nazwa?: string;
    formaPrawna?: string;
    nip?: string;
    regon?: string;
    miejscowosc?: string;
}
/** Pola naglowka podmiotu ze stanu biezacego (wynik `migawka()` lub odpis aktualny). */
export declare function podstawowe(odpis: Odpis): PodstawowePola;
export declare function formatAdres(a: unknown): string;
export declare function formatPkd(p: unknown): string;
export declare const NOTA_MASKOWANIE: string;
export declare function imieNazwisko(o: OsobaSkladuOrganu): string | undefined;
export declare function czyZamaskowana(o: OsobaSkladuOrganu): boolean;
export declare function osobaAsText(o: unknown): string;
/** Organ reprezentacji: obiekt (odpis aktualny) albo LISTA organow (odpis pelny, zmierzone na zywo). */
export declare function organReprezentacji(d2: unknown): Record<string, unknown> | undefined;
/** Wszystkie osoby z dzialu 2 (reprezentacja, organy nadzoru, prokurenci). */
export declare function osobyDzialu2(d?: OdpisData): OsobaSkladuOrganu[];
export declare function daneOsobZamaskowane(d?: OdpisData): boolean;
/** Linie tekstu dzialu 2: organ reprezentacji, sposob reprezentacji, sklad, organy nadzoru, prokurenci. */
export declare function liniePrezentacji(d?: OdpisData): string[];
//# sourceMappingURL=odpis.d.ts.map
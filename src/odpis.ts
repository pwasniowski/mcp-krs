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

export const BRAK = "brak danych";

// ---------------------------------------------------------------------------
// Typy - czastkowe modelowanie odpowiedzi API KRS (pola wg odpisu aktualnego JSON)
// ---------------------------------------------------------------------------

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
    // API KRS: nazwisko.nazwiskoICzlon, imiona.imie / imiona.imieDrugie, funkcjaWOrganie.
    nazwisko?: { nazwiskoICzlon?: string; pierwszeImie?: string; drugieImie?: string } | string;
    imiona?: { imie?: string; imieDrugie?: string } | string;
    identyfikator?: { pesel?: string };
    funkcjaWOrganie?: string;
    funkcja?: string; // starszy/alternatywny klucz - akceptujemy oba
    czyZawieszona?: boolean;
    rodzajProkury?: string;
    nazwa?: string; // czlonek bedacy osoba prawna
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
            wysokoscKapitaluZakladowego?: { wartosc?: unknown; waluta?: unknown };
            [k: string]: unknown;
        };
        organSprawujacyNadzor?: { nazwa?: unknown };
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
    // Odpis pelny niesie naglowekP (zmierzone na zywo 2026-10-13), nie naglowekA.
    naglowekP?: Naglowek;
    dane?: OdpisData;
}

// ---------------------------------------------------------------------------
// Bezpieczny tekst
// ---------------------------------------------------------------------------

/** Wartosc skalarna jako tekst; obiekt, tablica, pusty string -> undefined (nigdy "[object Object]"). */
export function tekst(v: unknown): string | undefined {
    if (typeof v === "string") return v.trim() === "" ? undefined : v.trim();
    if (typeof v === "number" && Number.isFinite(v)) return String(v);
    return undefined;
}

function jakoObiekt(v: unknown): Record<string, unknown> | undefined {
    return v !== null && typeof v === "object" && !Array.isArray(v)
        ? (v as Record<string, unknown>)
        : undefined;
}

export function naglowek(odpis: Odpis): Naglowek {
    return odpis.naglowekA ?? odpis.naglowekP ?? {};
}

// ---------------------------------------------------------------------------
// Odpis pelny -> stan biezacy
// ---------------------------------------------------------------------------

/** Klucze, pod ktorymi tablica jest LISTA (wiele rownoczesnych pozycji), a nie historia jednej wartosci. */
const KOLEKCJE = new Set([
    "sklad",
    "prokurenci",
    "organNadzoru",
    "przedmiotPrzewazajacejDzialalnosci",
    "przedmiotPozostalejDzialalnosci",
    "wspolnicySpzoo",
    "wspolnicy",
    "oddzialy",
    "jednostkiTerenowe",
    "jednostkiTerenoweOddzialy",
    "emisjeAkcji",
    "informacjaOWniesieniuAportu",
    "zalegleZobowiazania",
    "wzmianki",
    "sprawozdaniaFinansowe",
    "wzmiankaOZlozeniuRocznegoSprawozdaniaFinansowego",
    "pozostaleInformacje",
    "okreslenieOkolicznosci",
    "polaczenieDzialPrzeksztalcenie",
    "polaczeniePodzialPrzeksztalcenie",
    "likwidatorzy",
    "zarzadcaSadowy",
    "pelnomocnicy",
]);

function maMetryke(e: unknown): e is Record<string, unknown> {
    const o = jakoObiekt(e);
    return !!o && ("nrWpisuWprow" in o || "nrWpisuWykr" in o);
}

/** Wpis wykreslony = ma niepuste `nrWpisuWykr`. */
export function wykreslony(e: unknown): boolean {
    const o = jakoObiekt(e);
    if (!o) return false;
    const w = o.nrWpisuWykr;
    return w !== undefined && w !== null && String(w).trim() !== "";
}

function nrWpisu(e: Record<string, unknown>): number {
    const n = Number.parseInt(String(e.nrWpisuWprow ?? ""), 10);
    return Number.isFinite(n) ? n : 0;
}

function bezMetryki(o: Record<string, unknown>): Record<string, unknown> {
    const r: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(o)) if (!k.startsWith("nrWpisu")) r[k] = v;
    return r;
}

/**
 * Odpis (pelny lub aktualny) -> stan biezacy. Tablica historii jednej wartosci
 * (`[{ <klucz>: wartosc, nrWpisuWprow, nrWpisuWykr? }]` albo `[{ ...pola, nrWpisuWprow }]`)
 * staje sie wartoscia z najnowszego NIEWYKRESLONEGO wpisu (obiekty z kilku biezacych wpisow
 * sa scalane - np. REGON i NIP wpisane osobnymi wpisami). Brak biezacego wpisu -> undefined.
 * Listy (sklad, prokurenci, PKD...) zostaja listami, bez wykreslonych pozycji.
 * Odpis aktualny (bez metryki wpisow) przechodzi bez zmian.
 */
export function migawka(x: unknown, klucz?: string): unknown {
    if (Array.isArray(x)) {
        const historia = x.length > 0 && x.every(maMetryke);
        if (!historia) {
            // Lista pozycji (np. sklad w odpisie pelnym: osoby, ktorych KAZDE pole to historia).
            // Osoba/pozycja, ktorej wszystkie wpisy sa wykreslone, nie jest biezaca -> odpada
            // (dla ORLEN sklad zarzadu w odpisie pelnym ma 69 osob historycznych).
            return x
                .map((e) => migawka(e))
                .filter((v) => v !== undefined && (jakoObiekt(v) ? maBiezacaTresc(v) : true));
        }
        const biezace = (x as Record<string, unknown>[])
            .filter((e) => !wykreslony(e))
            .map((e, i) => ({ e, i }))
            .sort((a, b) => nrWpisu(a.e) - nrWpisu(b.e) || a.i - b.i)
            .map(({ e }) => e);
        const opakowane =
            klucz !== undefined &&
            (x as Record<string, unknown>[]).every((e) => klucz in e);
        if (opakowane) {
            const wartosci = biezace
                .map((e) => migawka(e[klucz as string]))
                .filter((v) => v !== undefined && v !== null);
            return scal(wartosci);
        }
        const elementy = biezace.map((e) => migawka(bezMetryki(e)));
        if (klucz !== undefined && KOLEKCJE.has(klucz)) return elementy;
        // Historia jednej wartosci bez opakowania (np. kapital: [{wartosc, waluta, nrWpisuWprow}]).
        return scal(elementy.filter((v) => v !== undefined && v !== null));
    }
    const o = jakoObiekt(x);
    if (o) {
        if (wykreslony(o)) return undefined;
        const r: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(o)) {
            if (k.startsWith("nrWpisu")) continue;
            r[k] = migawka(v, k);
        }
        return r;
    }
    return x;
}

function scal(wartosci: unknown[]): unknown {
    if (wartosci.length === 0) return undefined;
    if (wartosci.every((v) => jakoObiekt(v))) {
        return Object.assign({}, ...(wartosci as Record<string, unknown>[]));
    }
    return wartosci[wartosci.length - 1];
}

/** Poprzednie (wykreslone) wartosci pola historii, np. dawne nazwy. Odpis aktualny -> []. */
export function wartosciHistoryczne(pole: unknown, klucz: string): string[] {
    if (!Array.isArray(pole)) return [];
    return pole
        .filter((e) => maMetryke(e) && wykreslony(e))
        .map((e) => tekst((e as Record<string, unknown>)[klucz]))
        .filter((s): s is string => !!s);
}

// ---------------------------------------------------------------------------
// Status z dzialu 6
// ---------------------------------------------------------------------------

/**
 * Czy sekcja niesie BIEZACY wpis z trescia. Odpis pelny ma np. `dzial6.rozwiazanieUniewaznienie`
 * jako PUSTY kontener `{ okreslenieOkolicznosci: [] }` (zmierzone na zywo) - to NIE jest
 * rozwiazanie. Wpis z `nrWpisuWykr` jest wykreslony, czyli nieaktualny.
 */
export function maBiezacaTresc(x: unknown): boolean {
    if (x === null || x === undefined) return false;
    if (typeof x === "string") return x.trim() !== "";
    if (typeof x === "number") return true;
    if (typeof x === "boolean") return x;
    if (Array.isArray(x)) return x.some(maBiezacaTresc);
    if (typeof x === "object") {
        const o = x as Record<string, unknown>;
        if (wykreslony(o)) return false;
        return Object.entries(o).some(([k, v]) => !k.startsWith("nrWpisu") && maBiezacaTresc(v));
    }
    return false;
}

export function detectStatus(d?: OdpisData): string {
    if (!d?.dzial6) return "aktywny";
    const d6 = d.dzial6;
    if (maBiezacaTresc(d6.postepowanieUpadlosciowe)) return "upadlosc";
    if (maBiezacaTresc(d6.likwidacja)) return "likwidacja";
    if (maBiezacaTresc(d6.rozwiazanieUniewaznienie)) return "rozwiazana";
    if (maBiezacaTresc(d6.zawieszenieDzialalnosci)) return "zawieszona";
    return "aktywny";
}

/** Status z odpisu; podmiot wykreslony z rejestru (data wykreslenia w naglowku) ma pierwszenstwo. */
export function statusOdpisu(odpis: Odpis): string {
    const n = naglowek(odpis);
    for (const [k, v] of Object.entries(n)) {
        if (/^dataWykreslenia/i.test(k) && tekst(v)) return "wykreslony z rejestru";
    }
    return detectStatus(odpis.dane);
}

// ---------------------------------------------------------------------------
// Pola podmiotu
// ---------------------------------------------------------------------------

export interface PodstawowePola {
    nazwa?: string;
    formaPrawna?: string;
    nip?: string;
    regon?: string;
    miejscowosc?: string;
}

/** Pola naglowka podmiotu ze stanu biezacego (wynik `migawka()` lub odpis aktualny). */
export function podstawowe(odpis: Odpis): PodstawowePola {
    const dp = jakoObiekt(odpis.dane?.dzial1?.danePodmiotu) ?? {};
    const id = jakoObiekt(dp.identyfikatory) ?? {};
    const adres = jakoObiekt(odpis.dane?.dzial1?.siedzibaIAdres?.adres) ?? {};
    const siedziba = jakoObiekt(odpis.dane?.dzial1?.siedzibaIAdres?.siedziba) ?? {};
    return {
        nazwa: tekst(dp.nazwa),
        formaPrawna: tekst(dp.formaPrawna),
        nip: tekst(id.nip),
        regon: tekst(id.regon),
        miejscowosc: tekst(adres.miejscowosc) ?? tekst(siedziba.miejscowosc),
    };
}

export function formatAdres(a: unknown): string {
    const o = jakoObiekt(a);
    if (!o) return BRAK;
    const ulica = [tekst(o.ulica), tekst(o.nrDomu)].filter(Boolean).join(" ");
    const lokal = tekst(o.nrLokalu) ? ` lok. ${tekst(o.nrLokalu)}` : "";
    const miasto = [tekst(o.kodPocztowy), tekst(o.miejscowosc)].filter(Boolean).join(" ");
    const kraj = tekst(o.kraj);
    const s = [ulica + lokal, miasto, kraj && kraj.toUpperCase() !== "POLSKA" ? kraj : ""]
        .filter(Boolean)
        .join(", ");
    return s || BRAK;
}

export function formatPkd(p: unknown): string {
    // Odpis pelny: { pozycja: [historia] } -> po migawce { pozycja: {opis, kodDzial...} }.
    const opak = jakoObiekt(p);
    const o = jakoObiekt(opak?.pozycja) ?? opak;
    if (!o) return BRAK;
    const kod =
        tekst(o.kodPKD) ??
        ([tekst(o.kodDzial), tekst(o.kodKlasa), tekst(o.kodPodklasa)].every(Boolean)
            ? `${tekst(o.kodDzial)}.${tekst(o.kodKlasa)}.${tekst(o.kodPodklasa)}`
            : undefined);
    const opis = tekst(o.opis);
    if (!kod && !opis) return BRAK;
    return [kod, opis].filter(Boolean).join(" - ");
}

// ---------------------------------------------------------------------------
// Osoby (dzial 2): maskowanie po stronie zrodla
// ---------------------------------------------------------------------------

/** Wzorzec maskowania API KRS: pierwsza litera + gwiazdki (np. "K*******"). */
const MASKA = /\*{2,}/;

export const NOTA_MASKOWANIE =
    "UWAGA: API KRS Ministerstwa Sprawiedliwosci (api-krs.ms.gov.pl) zwraca dane osob fizycznych " +
    "w postaci zanonimizowanej (imiona i nazwiska jako pierwsza litera + gwiazdki, PESEL " +
    "zamaskowany). Maskowanie robi ZRODLO, nie ten konektor - pelnych danych nie da sie pobrac " +
    "przez to API. Do KYC/AML i weryfikacji osob reprezentujacych uzyj oficjalnego odpisu: " +
    "https://wyszukiwarka-krs.ms.gov.pl (bezplatny odpis aktualny/pelny PDF) lub " +
    "https://ekrs.ms.gov.pl.";

export function imieNazwisko(o: OsobaSkladuOrganu): string | undefined {
    const n = o.nazwisko;
    const nObj = jakoObiekt(n) ?? {};
    const im = jakoObiekt(o.imiona) ?? {};
    const czesci = [
        tekst(im.imie) ?? tekst(nObj.pierwszeImie) ?? tekst(o.imiona),
        tekst(im.imieDrugie) ?? tekst(nObj.drugieImie),
        tekst(nObj.nazwiskoICzlon) ?? tekst(n),
    ].filter(Boolean);
    if (czesci.length) return czesci.join(" ");
    return tekst(o.nazwa); // czlonek organu bedacy osoba prawna
}

export function czyZamaskowana(o: OsobaSkladuOrganu): boolean {
    const n = imieNazwisko(o);
    return !!n && MASKA.test(n);
}

export function osobaAsText(o: unknown): string {
    const os = (jakoObiekt(o) ?? {}) as OsobaSkladuOrganu;
    const nazwa = imieNazwisko(os) ?? "(brak danych o osobie)";
    const dopiski = [
        tekst(os.funkcjaWOrganie) ?? tekst(os.funkcja),
        tekst(os.rodzajProkury),
        os.czyZawieszona === true ? "ZAWIESZONY W CZYNNOSCIACH" : undefined,
    ].filter(Boolean);
    return dopiski.length ? `${nazwa} (${dopiski.join("; ")})` : nazwa;
}

function lista<T = unknown>(v: unknown): T[] {
    return Array.isArray(v) ? (v as T[]) : [];
}

/** Organ reprezentacji: obiekt (odpis aktualny) albo LISTA organow (odpis pelny, zmierzone na zywo). */
export function organReprezentacji(d2: unknown): Record<string, unknown> | undefined {
    const r = jakoObiekt(d2)?.reprezentacja;
    if (Array.isArray(r)) {
        const organy = r.map(jakoObiekt).filter((o): o is Record<string, unknown> => !!o && maBiezacaTresc(o));
        if (organy.length === 0) return undefined;
        // Kilka biezacych organow reprezentacji zdarza sie rzadko; sklad laczymy.
        return { ...organy[0], sklad: organy.flatMap((o) => lista(o.sklad)) };
    }
    return jakoObiekt(r);
}

/** Wszystkie osoby z dzialu 2 (reprezentacja, organy nadzoru, prokurenci). */
export function osobyDzialu2(d?: OdpisData): OsobaSkladuOrganu[] {
    const d2 = d?.dzial2;
    const rep = organReprezentacji(d2);
    return [
        ...lista<OsobaSkladuOrganu>(rep?.sklad),
        ...lista<Organ>(d2?.organNadzoru).flatMap((o) => lista<OsobaSkladuOrganu>(jakoObiekt(o)?.sklad)),
        ...lista<OsobaSkladuOrganu>(d2?.prokurenci),
    ];
}

export function daneOsobZamaskowane(d?: OdpisData): boolean {
    return osobyDzialu2(d).some(czyZamaskowana);
}

/** Linie tekstu dzialu 2: organ reprezentacji, sposob reprezentacji, sklad, organy nadzoru, prokurenci. */
export function liniePrezentacji(d?: OdpisData): string[] {
    const d2 = d?.dzial2;
    const rep = organReprezentacji(d2);
    const lines: string[] = [];
    lines.push(`Organ reprezentacji : ${tekst(rep?.nazwaOrganu) ?? tekst(rep?.nazwa) ?? BRAK}`);
    lines.push(`Sposob reprezentacji: ${tekst(rep?.sposobReprezentacji) ?? BRAK}`);
    const sklad = lista(rep?.sklad);
    if (sklad.length) {
        lines.push("Sklad:");
        for (const o of sklad) lines.push(`  - ${osobaAsText(o)}`);
    } else {
        lines.push(`Sklad: ${BRAK} (odpis nie zawiera skladu organu reprezentacji)`);
    }
    for (const org of lista(d2?.organNadzoru)) {
        const o = jakoObiekt(org);
        lines.push("", `Organ nadzoru: ${tekst(o?.nazwa) ?? tekst(o?.nazwaOrganu) ?? BRAK}`);
        const s = lista(o?.sklad);
        if (s.length) for (const x of s) lines.push(`  - ${osobaAsText(x)}`);
        else lines.push(`  (sklad: ${BRAK})`);
    }
    const prok = lista(d2?.prokurenci);
    lines.push("", prok.length ? "Prokurenci:" : "Prokurenci: brak wpisanych prokurentow");
    for (const p of prok) lines.push(`  - ${osobaAsText(p)}`);
    if (daneOsobZamaskowane(d)) lines.push("", NOTA_MASKOWANIE);
    return lines;
}

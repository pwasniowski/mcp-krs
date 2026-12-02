"use strict";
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
Object.defineProperty(exports, "__esModule", { value: true });
exports.NOTA_MASKOWANIE = exports.BRAK = void 0;
exports.tekst = tekst;
exports.naglowek = naglowek;
exports.wykreslony = wykreslony;
exports.migawka = migawka;
exports.wartosciHistoryczne = wartosciHistoryczne;
exports.maBiezacaTresc = maBiezacaTresc;
exports.detectStatus = detectStatus;
exports.statusOdpisu = statusOdpisu;
exports.podstawowe = podstawowe;
exports.formatAdres = formatAdres;
exports.formatPkd = formatPkd;
exports.imieNazwisko = imieNazwisko;
exports.czyZamaskowana = czyZamaskowana;
exports.osobaAsText = osobaAsText;
exports.organReprezentacji = organReprezentacji;
exports.osobyDzialu2 = osobyDzialu2;
exports.daneOsobZamaskowane = daneOsobZamaskowane;
exports.liniePrezentacji = liniePrezentacji;
exports.BRAK = "brak danych";
// ---------------------------------------------------------------------------
// Bezpieczny tekst
// ---------------------------------------------------------------------------
/** Wartosc skalarna jako tekst; obiekt, tablica, pusty string -> undefined (nigdy "[object Object]"). */
function tekst(v) {
    if (typeof v === "string")
        return v.trim() === "" ? undefined : v.trim();
    if (typeof v === "number" && Number.isFinite(v))
        return String(v);
    return undefined;
}
function jakoObiekt(v) {
    return v !== null && typeof v === "object" && !Array.isArray(v)
        ? v
        : undefined;
}
function naglowek(odpis) {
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
function maMetryke(e) {
    const o = jakoObiekt(e);
    return !!o && ("nrWpisuWprow" in o || "nrWpisuWykr" in o);
}
/** Wpis wykreslony = ma niepuste `nrWpisuWykr`. */
function wykreslony(e) {
    const o = jakoObiekt(e);
    if (!o)
        return false;
    const w = o.nrWpisuWykr;
    return w !== undefined && w !== null && String(w).trim() !== "";
}
function nrWpisu(e) {
    const n = Number.parseInt(String(e.nrWpisuWprow ?? ""), 10);
    return Number.isFinite(n) ? n : 0;
}
function bezMetryki(o) {
    const r = {};
    for (const [k, v] of Object.entries(o))
        if (!k.startsWith("nrWpisu"))
            r[k] = v;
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
function migawka(x, klucz) {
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
        const biezace = x
            .filter((e) => !wykreslony(e))
            .map((e, i) => ({ e, i }))
            .sort((a, b) => nrWpisu(a.e) - nrWpisu(b.e) || a.i - b.i)
            .map(({ e }) => e);
        const opakowane = klucz !== undefined &&
            x.every((e) => klucz in e);
        if (opakowane) {
            const wartosci = biezace
                .map((e) => migawka(e[klucz]))
                .filter((v) => v !== undefined && v !== null);
            return scal(wartosci);
        }
        const elementy = biezace.map((e) => migawka(bezMetryki(e)));
        if (klucz !== undefined && KOLEKCJE.has(klucz))
            return elementy;
        // Historia jednej wartosci bez opakowania (np. kapital: [{wartosc, waluta, nrWpisuWprow}]).
        return scal(elementy.filter((v) => v !== undefined && v !== null));
    }
    const o = jakoObiekt(x);
    if (o) {
        if (wykreslony(o))
            return undefined;
        const r = {};
        for (const [k, v] of Object.entries(o)) {
            if (k.startsWith("nrWpisu"))
                continue;
            r[k] = migawka(v, k);
        }
        return r;
    }
    return x;
}
function scal(wartosci) {
    if (wartosci.length === 0)
        return undefined;
    if (wartosci.every((v) => jakoObiekt(v))) {
        return Object.assign({}, ...wartosci);
    }
    return wartosci[wartosci.length - 1];
}
/** Poprzednie (wykreslone) wartosci pola historii, np. dawne nazwy. Odpis aktualny -> []. */
function wartosciHistoryczne(pole, klucz) {
    if (!Array.isArray(pole))
        return [];
    return pole
        .filter((e) => maMetryke(e) && wykreslony(e))
        .map((e) => tekst(e[klucz]))
        .filter((s) => !!s);
}
// ---------------------------------------------------------------------------
// Status z dzialu 6
// ---------------------------------------------------------------------------
/**
 * Czy sekcja niesie BIEZACY wpis z trescia. Odpis pelny ma np. `dzial6.rozwiazanieUniewaznienie`
 * jako PUSTY kontener `{ okreslenieOkolicznosci: [] }` (zmierzone na zywo) - to NIE jest
 * rozwiazanie. Wpis z `nrWpisuWykr` jest wykreslony, czyli nieaktualny.
 */
function maBiezacaTresc(x) {
    if (x === null || x === undefined)
        return false;
    if (typeof x === "string")
        return x.trim() !== "";
    if (typeof x === "number")
        return true;
    if (typeof x === "boolean")
        return x;
    if (Array.isArray(x))
        return x.some(maBiezacaTresc);
    if (typeof x === "object") {
        const o = x;
        if (wykreslony(o))
            return false;
        return Object.entries(o).some(([k, v]) => !k.startsWith("nrWpisu") && maBiezacaTresc(v));
    }
    return false;
}
function detectStatus(d) {
    if (!d?.dzial6)
        return "aktywny";
    const d6 = d.dzial6;
    if (maBiezacaTresc(d6.postepowanieUpadlosciowe))
        return "upadlosc";
    if (maBiezacaTresc(d6.likwidacja))
        return "likwidacja";
    if (maBiezacaTresc(d6.rozwiazanieUniewaznienie))
        return "rozwiazana";
    if (maBiezacaTresc(d6.zawieszenieDzialalnosci))
        return "zawieszona";
    return "aktywny";
}
/** Status z odpisu; podmiot wykreslony z rejestru (data wykreslenia w naglowku) ma pierwszenstwo. */
function statusOdpisu(odpis) {
    const n = naglowek(odpis);
    for (const [k, v] of Object.entries(n)) {
        if (/^dataWykreslenia/i.test(k) && tekst(v))
            return "wykreslony z rejestru";
    }
    return detectStatus(odpis.dane);
}
/** Pola naglowka podmiotu ze stanu biezacego (wynik `migawka()` lub odpis aktualny). */
function podstawowe(odpis) {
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
function formatAdres(a) {
    const o = jakoObiekt(a);
    if (!o)
        return exports.BRAK;
    const ulica = [tekst(o.ulica), tekst(o.nrDomu)].filter(Boolean).join(" ");
    const lokal = tekst(o.nrLokalu) ? ` lok. ${tekst(o.nrLokalu)}` : "";
    const miasto = [tekst(o.kodPocztowy), tekst(o.miejscowosc)].filter(Boolean).join(" ");
    const kraj = tekst(o.kraj);
    const s = [ulica + lokal, miasto, kraj && kraj.toUpperCase() !== "POLSKA" ? kraj : ""]
        .filter(Boolean)
        .join(", ");
    return s || exports.BRAK;
}
function formatPkd(p) {
    // Odpis pelny: { pozycja: [historia] } -> po migawce { pozycja: {opis, kodDzial...} }.
    const opak = jakoObiekt(p);
    const o = jakoObiekt(opak?.pozycja) ?? opak;
    if (!o)
        return exports.BRAK;
    const kod = tekst(o.kodPKD) ??
        ([tekst(o.kodDzial), tekst(o.kodKlasa), tekst(o.kodPodklasa)].every(Boolean)
            ? `${tekst(o.kodDzial)}.${tekst(o.kodKlasa)}.${tekst(o.kodPodklasa)}`
            : undefined);
    const opis = tekst(o.opis);
    if (!kod && !opis)
        return exports.BRAK;
    return [kod, opis].filter(Boolean).join(" - ");
}
// ---------------------------------------------------------------------------
// Osoby (dzial 2): maskowanie po stronie zrodla
// ---------------------------------------------------------------------------
/** Wzorzec maskowania API KRS: pierwsza litera + gwiazdki (np. "K*******"). */
const MASKA = /\*{2,}/;
exports.NOTA_MASKOWANIE = "UWAGA: API KRS Ministerstwa Sprawiedliwosci (api-krs.ms.gov.pl) zwraca dane osob fizycznych " +
    "w postaci zanonimizowanej (imiona i nazwiska jako pierwsza litera + gwiazdki, PESEL " +
    "zamaskowany). Maskowanie robi ZRODLO, nie ten konektor - pelnych danych nie da sie pobrac " +
    "przez to API. Do KYC/AML i weryfikacji osob reprezentujacych uzyj oficjalnego odpisu: " +
    "https://wyszukiwarka-krs.ms.gov.pl (bezplatny odpis aktualny/pelny PDF) lub " +
    "https://ekrs.ms.gov.pl.";
function imieNazwisko(o) {
    const n = o.nazwisko;
    const nObj = jakoObiekt(n) ?? {};
    const im = jakoObiekt(o.imiona) ?? {};
    const czesci = [
        tekst(im.imie) ?? tekst(nObj.pierwszeImie) ?? tekst(o.imiona),
        tekst(im.imieDrugie) ?? tekst(nObj.drugieImie),
        tekst(nObj.nazwiskoICzlon) ?? tekst(n),
    ].filter(Boolean);
    if (czesci.length)
        return czesci.join(" ");
    return tekst(o.nazwa); // czlonek organu bedacy osoba prawna
}
function czyZamaskowana(o) {
    const n = imieNazwisko(o);
    return !!n && MASKA.test(n);
}
function osobaAsText(o) {
    const os = (jakoObiekt(o) ?? {});
    const nazwa = imieNazwisko(os) ?? "(brak danych o osobie)";
    const dopiski = [
        tekst(os.funkcjaWOrganie) ?? tekst(os.funkcja),
        tekst(os.rodzajProkury),
        os.czyZawieszona === true ? "ZAWIESZONY W CZYNNOSCIACH" : undefined,
    ].filter(Boolean);
    return dopiski.length ? `${nazwa} (${dopiski.join("; ")})` : nazwa;
}
function lista(v) {
    return Array.isArray(v) ? v : [];
}
/** Organ reprezentacji: obiekt (odpis aktualny) albo LISTA organow (odpis pelny, zmierzone na zywo). */
function organReprezentacji(d2) {
    const r = jakoObiekt(d2)?.reprezentacja;
    if (Array.isArray(r)) {
        const organy = r.map(jakoObiekt).filter((o) => !!o && maBiezacaTresc(o));
        if (organy.length === 0)
            return undefined;
        // Kilka biezacych organow reprezentacji zdarza sie rzadko; sklad laczymy.
        return { ...organy[0], sklad: organy.flatMap((o) => lista(o.sklad)) };
    }
    return jakoObiekt(r);
}
/** Wszystkie osoby z dzialu 2 (reprezentacja, organy nadzoru, prokurenci). */
function osobyDzialu2(d) {
    const d2 = d?.dzial2;
    const rep = organReprezentacji(d2);
    return [
        ...lista(rep?.sklad),
        ...lista(d2?.organNadzoru).flatMap((o) => lista(jakoObiekt(o)?.sklad)),
        ...lista(d2?.prokurenci),
    ];
}
function daneOsobZamaskowane(d) {
    return osobyDzialu2(d).some(czyZamaskowana);
}
/** Linie tekstu dzialu 2: organ reprezentacji, sposob reprezentacji, sklad, organy nadzoru, prokurenci. */
function liniePrezentacji(d) {
    const d2 = d?.dzial2;
    const rep = organReprezentacji(d2);
    const lines = [];
    lines.push(`Organ reprezentacji : ${tekst(rep?.nazwaOrganu) ?? tekst(rep?.nazwa) ?? exports.BRAK}`);
    lines.push(`Sposob reprezentacji: ${tekst(rep?.sposobReprezentacji) ?? exports.BRAK}`);
    const sklad = lista(rep?.sklad);
    if (sklad.length) {
        lines.push("Sklad:");
        for (const o of sklad)
            lines.push(`  - ${osobaAsText(o)}`);
    }
    else {
        lines.push(`Sklad: ${exports.BRAK} (odpis nie zawiera skladu organu reprezentacji)`);
    }
    for (const org of lista(d2?.organNadzoru)) {
        const o = jakoObiekt(org);
        lines.push("", `Organ nadzoru: ${tekst(o?.nazwa) ?? tekst(o?.nazwaOrganu) ?? exports.BRAK}`);
        const s = lista(o?.sklad);
        if (s.length)
            for (const x of s)
                lines.push(`  - ${osobaAsText(x)}`);
        else
            lines.push(`  (sklad: ${exports.BRAK})`);
    }
    const prok = lista(d2?.prokurenci);
    lines.push("", prok.length ? "Prokurenci:" : "Prokurenci: brak wpisanych prokurentow");
    for (const p of prok)
        lines.push(`  - ${osobaAsText(p)}`);
    if (daneOsobZamaskowane(d))
        lines.push("", exports.NOTA_MASKOWANIE);
    return lines;
}
//# sourceMappingURL=odpis.js.map
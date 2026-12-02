// Regresja 1.3.1: struktura odpisu PELNEGO zmierzona na zywo (ORLEN, 2026-12-02, przez GitHub Actions):
// - dzial2.reprezentacja to LISTA organow, kazde pole osoby to historia wpisow,
// - sklad zawiera tez osoby wykreslone (ORLEN: 69 pozycji),
// - PKD: przedmiotPrzewazajacejDzialalnosci = [{ pozycja: [historia] }].
// Dane osob zmyslone i zamaskowane jak w API.
import { test } from "node:test";
import assert from "node:assert/strict";
import { migawka, liniePrezentacji, formatPkd, organReprezentacji } from "../dist/odpis.js";

const h = (klucz, wartosc, wprow, wykr) => ({ [klucz]: wartosc, nrWpisuWprow: String(wprow), ...(wykr ? { nrWpisuWykr: String(wykr) } : {}) });
const osoba = (nazw, imie, funkcja, wprow, wykr) => ({
  nazwisko: [h("nazwisko", { nazwiskoICzlon: nazw }, wprow, wykr)],
  imiona: [h("imiona", { imie }, wprow, wykr)],
  identyfikator: [h("pesel", "***********", wprow, wykr)],
  funkcjaWOrganie: [h("funkcjaWOrganie", funkcja, wprow, wykr)],
  czyZawieszona: [h("czyZawieszona", false, wprow, wykr)],
  dataZawieszeniaDo: [],
});
const odpisPelny = {
  rodzaj: "Pełny",
  naglowekP: { numerKRS: "0000028860" },
  dane: {
    dzial2: {
      reprezentacja: [{
        nazwaOrganu: [h("nazwaOrganu", "ZARZĄD STARY", 1, 100), h("nazwaOrganu", "ZARZĄD", 100)],
        sposobReprezentacji: [h("sposobReprezentacji", "DWÓCH CZŁONKÓW ZARZĄDU ŁĄCZNIE", 1)],
        sklad: [
          osoba("K*******", "J***", "PREZES ZARZĄDU", 300),
          osoba("N*****", "A****", "CZŁONEK ZARZĄDU", 310),
          osoba("W*******", "P****", "PREZES ZARZĄDU", 5, 299),
        ],
      }],
      organNadzoru: [{
        nazwa: [{ nazwa: "RADA NADZORCZA", nrWpisuWprow: "1" }],
        sklad: [osoba("S****", "M***", "PRZEWODNICZĄCY", 305), osoba("X****", "Y***", "CZŁONEK", 2, 50)],
      }],
      prokurenci: [
        { ...osoba("P*****", "E***", undefined, 320), rodzajProkury: [h("rodzajProkury", "PROKURA ŁĄCZNA", 320)] },
        { ...osoba("Q*****", "Z***", undefined, 3, 200), rodzajProkury: [h("rodzajProkury", "PROKURA SAMOISTNA", 3, 200)] },
      ],
    },
    dzial3: {
      przedmiotDzialalnosci: {
        przedmiotPrzewazajacejDzialalnosci: [{ pozycja: [
          { opis: "WYTWARZANIE I PRZETWARZANIE PRODUKTÓW RAFINACJI ROPY NAFTOWEJ", kodDzial: "19", kodKlasa: "20", kodPodklasa: "Z", nrWpisuWprow: "58", nrWpisuWykr: "218" },
          { opis: "WYTWARZANIE I PRZETWARZANIE PRODUKTÓW RAFINACJI ROPY NAFTOWEJ ORAZ PRODUKTÓW Z PALIW KOPALNYCH", kodDzial: "19", kodKlasa: "20", kodPodklasa: "Z", nrWpisuWprow: "218" },
        ] }],
        przedmiotPozostalejDzialalnosci: [
          { pozycja: [{ opis: "STARE PKD", kodDzial: "23", kodKlasa: "20", kodPodklasa: "A", nrWpisuWprow: "1", nrWpisuWykr: "44" }] },
          { pozycja: [{ opis: "HANDEL HURTOWY PALIWAMI", kodDzial: "46", kodKlasa: "71", kodPodklasa: "Z", nrWpisuWprow: "218" }] },
        ],
      },
    },
  },
};

const biez = migawka(odpisPelny);

test("reprezentacja jako lista organow: biezacy organ, sposob i sklad bez wykreslonych", () => {
  const rep = organReprezentacji(biez.dane.dzial2);
  assert.equal(rep.nazwaOrganu, "ZARZĄD");
  assert.equal(rep.sklad.length, 2, "wykreslony prezes nie moze byc w skladzie");
  const txt = liniePrezentacji(biez.dane).join("\n");
  assert.match(txt, /Organ reprezentacji : ZARZĄD/);
  assert.match(txt, /DWÓCH CZŁONKÓW ZARZĄDU/);
  assert.match(txt, /J\*\*\* K\*\*\*\*\*\*\* \(PREZES ZARZĄDU\)/);
  assert.doesNotMatch(txt, /W\*\*\*\*\*\*\*/);
  assert.doesNotMatch(txt, /brak danych \(odpis nie zawiera skladu/);
});

test("rada nadzorcza i prokurenci bez osob wykreslonych", () => {
  const txt = liniePrezentacji(biez.dane).join("\n");
  assert.match(txt, /Organ nadzoru: RADA NADZORCZA/);
  assert.match(txt, /S\*\*\*\*/);
  assert.doesNotMatch(txt, /X\*\*\*\*/);
  assert.match(txt, /PROKURA ŁĄCZNA/);
  assert.doesNotMatch(txt, /PROKURA SAMOISTNA/);
  assert.match(txt, /UWAGA: API KRS/);
});

test("PKD z opakowania { pozycja } - biezacy kod i bez wykreslonych pozycji", () => {
  const pd = biez.dane.dzial3.przedmiotDzialalnosci;
  assert.equal(formatPkd(pd.przedmiotPrzewazajacejDzialalnosci[0]), "19.20.Z - WYTWARZANIE I PRZETWARZANIE PRODUKTÓW RAFINACJI ROPY NAFTOWEJ ORAZ PRODUKTÓW Z PALIW KOPALNYCH");
  assert.equal(pd.przedmiotPozostalejDzialalnosci.length, 1);
  assert.match(formatPkd(pd.przedmiotPozostalejDzialalnosci[0]), /^46\.71\.Z/);
});

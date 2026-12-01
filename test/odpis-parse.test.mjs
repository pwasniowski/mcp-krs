// Parsowanie odpisu (src/odpis.ts) + E2E na atrapie API KRS z fiksturami w ksztalcie OdpisPelny /
// OdpisAktualny. Zgloszenie uzytkownika (KRS 0000028860): get_entity_full dawal "[object Object]",
// pusty NIP/REGON i status "rozwiazana" dla aktywnej spolki; nazwiska zarzadu "zamaskowane".
// Fikstury: test/fixtures/*.json - dane osob wylacznie zamaskowane i fikcyjne.
// Offline. Run: npm run build && npm run test:unit

import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import odpisMod from "../dist/odpis.js";

const { migawka, podstawowe, detectStatus, statusOdpisu, tekst, osobaAsText, formatPkd, daneOsobZamaskowane, wartosciHistoryczne, BRAK } = odpisMod;

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fx = (n) => JSON.parse(readFileSync(join(ROOT, "test", "fixtures", n), "utf-8"));
const PELNY = fx("odpis-pelny-duza-spolka.json");
const STOW = fx("odpis-aktualny-rejestr-s.json");

// --- czyste funkcje ---------------------------------------------------------------------------

test("tekst(): obiekt/tablica/pusty -> undefined, nigdy '[object Object]'", () => {
  assert.equal(tekst({ a: 1 }), undefined);
  assert.equal(tekst([{ nazwa: "X" }]), undefined);
  assert.equal(tekst("  "), undefined);
  assert.equal(tekst(12), "12");
  assert.equal(tekst(" A "), "A");
});

test("migawka odpisu pelnego: biezace wartosci, scalone identyfikatory z osobnych wpisow", () => {
  const b = migawka(PELNY.odpis);
  const p = podstawowe(b);
  assert.equal(p.nazwa, "ORLEN SPÓŁKA AKCYJNA");
  assert.equal(p.formaPrawna, "SPÓŁKA AKCYJNA");
  assert.equal(p.nip, "7740001454", "NIP wpisany osobnym wpisem nie moze zginac");
  assert.equal(p.regon, "61018820100000", "REGON z wpisu nr 1 nie moze zginac");
  assert.equal(p.miejscowosc, "PŁOCK");
  assert.equal(b.dane.dzial1.siedzibaIAdres.adres.ulica, "UL. CHEMIKÓW");
  assert.equal(b.dane.dzial1.kapital.wysokoscKapitaluZakladowego.wartosc, "1450000000,00");
});

test("migawka: wykresleni czlonkowie organow i prokurenci znikaja, funkcja = najnowsza", () => {
  const d2 = migawka(PELNY.odpis).dane.dzial2;
  assert.equal(d2.reprezentacja.nazwaOrganu, "ZARZĄD");
  assert.match(d2.reprezentacja.sposobReprezentacji, /DWÓCH CZŁONKÓW/);
  assert.equal(d2.reprezentacja.sklad.length, 2);
  assert.equal(d2.reprezentacja.sklad[0].funkcjaWOrganie, "PREZES ZARZĄDU");
  assert.equal(d2.organNadzoru.length, 1);
  assert.equal(d2.organNadzoru[0].nazwa, "RADA NADZORCZA");
  assert.equal(d2.organNadzoru[0].sklad.length, 1);
  assert.equal(d2.prokurenci.length, 1);
  assert.equal(d2.prokurenci[0].rodzajProkury, "PROKURA ŁĄCZNA");
});

test("status: puste kontenery dzialu 6 i polaczenie != rozwiazana/likwidacja", () => {
  assert.equal(statusOdpisu(migawka(PELNY.odpis)), "aktywny");
  assert.equal(detectStatus(PELNY.odpis.dane), "aktywny");
});

test("status: biezacy wpis likwidacji -> likwidacja; wykreslony -> aktywny", () => {
  const z = (likwidacja) => ({ dzial6: { likwidacja } });
  assert.equal(detectStatus(migawka(z({ likwidatorzy: [{ nazwisko: [{ nazwisko: { nazwiskoICzlon: "A***" }, nrWpisuWprow: "5" }], nrWpisuWprow: "5" }] }))), "likwidacja");
  assert.equal(detectStatus(migawka(z({ likwidatorzy: [{ nazwisko: [{ nazwisko: { nazwiskoICzlon: "A***" }, nrWpisuWprow: "5" }], nrWpisuWprow: "5", nrWpisuWykr: "6" }] }))), "aktywny");
});

test("status: wykreslenie podmiotu z rejestru w naglowku ma pierwszenstwo", () => {
  assert.equal(statusOdpisu({ naglowekA: { dataWykreslenia: "01.01.2020" }, dane: {} }), "wykreslony z rejestru");
});

test("nieznany ksztalt pola -> 'brak danych', nie zgadywanie", () => {
  const p = podstawowe({ dane: { dzial1: { danePodmiotu: { nazwa: [{ cos: "X", nrWpisuWprow: "1" }], identyfikatory: "zly" } } } });
  assert.equal(p.nazwa, undefined);
  assert.equal(p.nip, undefined);
  assert.equal(formatPkd({ foo: 1 }), BRAK);
});

test("osoby: imiona z `imiona.imie`, funkcja z `funkcjaWOrganie`, zawieszenie, prokura", () => {
  const s = STOW.odpis.dane.dzial2.reprezentacja.sklad;
  assert.equal(osobaAsText(s[0]), "J*** K******* (PREZES ZARZĄDU)");
  assert.equal(osobaAsText(s[1]), "A**** M**** N***** (SKARBNIK; ZAWIESZONY W CZYNNOSCIACH)");
  assert.equal(osobaAsText({ nazwa: "SPOLKA X SA", funkcjaWOrganie: "CZLONEK" }), "SPOLKA X SA (CZLONEK)");
  assert.equal(osobaAsText({}), "(brak danych o osobie)");
});

test("maskowanie wykrywane po ksztalcie zrodla; nazwiska pelne -> brak flagi", () => {
  assert.equal(daneOsobZamaskowane(STOW.odpis.dane), true);
  assert.equal(daneOsobZamaskowane({ dzial2: { reprezentacja: { sklad: [{ nazwisko: { nazwiskoICzlon: "KOWALSKI" }, imiona: { imie: "JAN" } }] } } }), false);
});

test("PKD z kodDzial/kodKlasa/kodPodklasa", () => {
  assert.equal(formatPkd({ kodDzial: "19", kodKlasa: "20", kodPodklasa: "Z", opis: "X" }), "19.20.Z - X");
});

test("poprzednie nazwy z historii", () => {
  assert.deepEqual(wartosciHistoryczne(PELNY.odpis.dane.dzial1.danePodmiotu.nazwa, "nazwa"), ["POLSKI KONCERN NAFTOWY ORLEN SPÓŁKA AKCYJNA"]);
});

// --- E2E przez protokol MCP -------------------------------------------------------------------

async function zAtrapa(trasy, fn) {
  const zapytania = [];
  const s = http.createServer((req, res) => {
    zapytania.push(req.url);
    const ciało = trasy(req.url);
    if (!ciało) {
      res.writeHead(404, { "content-type": "application/json" });
      return res.end('{"status":404}');
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(ciało));
  });
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  const t = new StdioClientTransport({
    command: process.execPath,
    args: [join(ROOT, "dist", "index.js")],
    env: { ...process.env, KRS_BASE_URL: `http://127.0.0.1:${s.address().port}/api/krs` },
    stderr: "ignore",
  });
  const c = new Client({ name: "odpis-parse", version: "1" });
  await c.connect(t);
  try {
    await fn(c, zapytania);
  } finally {
    await c.close();
    s.close();
  }
}

test("E2E get_entity_full (duza spolka): stan biezacy, bez [object Object], aktywny", async () => {
  await zAtrapa((u) => (u.includes("/OdpisPelny/") ? PELNY : null), async (c) => {
    const r = await c.callTool({ name: "get_entity_full", arguments: { krs: "28860" } });
    assert.notEqual(r.isError, true, r.content[0].text);
    const t = r.content[0].text;
    assert.doesNotMatch(t, /\[object Object\]/);
    assert.doesNotMatch(t, /undefined/);
    assert.match(t, /Nazwa\s*: ORLEN SPÓŁKA AKCYJNA/);
    assert.match(t, /NIP\s*: 7740001454/);
    assert.match(t, /REGON\s*: 61018820100000/);
    assert.match(t, /Status\s*: aktywny/);
    assert.doesNotMatch(t, /rozwiazana|rozwiązana/);
    assert.match(t, /UL\. CHEMIKÓW 7, 09-411 PŁOCK/);
    assert.match(t, /B\*\*\*\* C\*\*\* N\*\*\*\*\* \(PREZES ZARZĄDU\)/);
    assert.doesNotMatch(t, /A\*\*\* S\*\*\*\*\*\*\*/, "wykreslony prezes nie jest biezacy");
    assert.match(t, /RADA NADZORCZA/);
    assert.match(t, /PROKURA ŁĄCZNA/);
    assert.doesNotMatch(t, /PROKURA SAMOISTNA/);
    assert.match(t, /19\.20\.Z/);
    assert.match(t, /Poprzednie nazwy: POLSKI KONCERN NAFTOWY ORLEN/);
    assert.match(t, /Liczba wpisow w rejestrze: 1100/);
    assert.match(t, /wyszukiwarka-krs\.ms\.gov\.pl/);
    const cit = r.structuredContent.citations[0];
    assert.equal(cit.nip, "7740001454");
    assert.equal(cit.regon, "61018820100000");
    assert.equal(cit.status, "aktywny");
    assert.equal(cit.odpis_date, "01.12.2026");
    assert.equal(r.structuredContent.dane_osob_zamaskowane_przez_zrodlo, true);
  });
});

test("E2E get_board rejestr S (male 's'): organ nadzoru, zawieszenie, nota o maskowaniu przez zrodlo", async () => {
  await zAtrapa((u) => (u.includes("rejestr=S") ? STOW : null), async (c, zapytania) => {
    const r = await c.callTool({ name: "get_board", arguments: { krs: "123456", rejestr: "s" } });
    assert.notEqual(r.isError, true, r.content[0].text);
    assert.match(zapytania[0], /\/OdpisAktualny\/0000123456\?rejestr=S/);
    const t = r.content[0].text;
    assert.match(t, /Organ reprezentacji : ZARZĄD/);
    assert.match(t, /Organ nadzoru: KOMISJA REWIZYJNA/);
    assert.match(t, /ZAWIESZONY W CZYNNOSCIACH/);
    assert.match(t, /Prokurenci: brak wpisanych prokurentow/);
    assert.match(t, /maskowanie robi ZRODLO/i);
    assert.match(t, /https:\/\/wyszukiwarka-krs\.ms\.gov\.pl/);
    assert.match(t, /https:\/\/ekrs\.ms\.gov\.pl/);
    assert.equal(r.structuredContent.citations[0].rejestr, "RejS");
  });
});

test("E2E get_entity rejestr S: brak NIP i kapitalu -> 'brak danych', OPP, organ nadzoru dzialu 1", async () => {
  await zAtrapa(() => STOW, async (c) => {
    const r = await c.callTool({ name: "get_entity", arguments: { krs: "123456", rejestr: "S" } });
    const t = r.content[0].text;
    assert.match(t, /NIP\s*: brak danych/);
    assert.match(t, /REGON\s*: 012345678/);
    assert.match(t, /Status OPP\s*: TAK/);
    assert.match(t, /PREZYDENT M\. ST\. WARSZAWY/);
    assert.match(t, /UL\. TESTOWA 5 lok\. 2, 00-001 WARSZAWA/);
    assert.doesNotMatch(t, /\[object Object\]|undefined/);
  });
});

test("E2E rejestr spoza P/S -> invalid_rejestr, bez zapytania do zrodla", async () => {
  await zAtrapa(() => STOW, async (c, zapytania) => {
    const r = await c.callTool({ name: "get_entity", arguments: { krs: "1", rejestr: "X" } });
    assert.equal(r.isError, true);
    assert.equal(r.structuredContent.error_code, "invalid_rejestr");
    assert.equal(zapytania.length, 0);
  });
});

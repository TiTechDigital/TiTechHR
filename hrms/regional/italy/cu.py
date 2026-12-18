"""File telematico della Certificazione Unica (Agenzia delle Entrate, «Specifiche tecniche per la trasmissione telematica della certificazione Unica 2026»,
Allegato A): record A (testa), B (sostituto), D (percipiente), G (lavoro dipendente) e Z (coda) di 1.900 caratteri.

Record di tipo A, B e Z: campi posizionali. Record D e G: 89 caratteri posizionali, poi una tabella di 75 elementi da 24 caratteri (codice di 8 + valore di 16)
e 8 caratteri liberi, e infine i 3 caratteri di controllo («A», CR, LF). Formati dei valori: VP = importo con virgola e due decimali allineato a destra (es. «10,99»),
N3 = numero a destra, DT = data GGMMAAAA a destra, CB = casella barrata («1» a destra), AN = testo a sinistra, CF = codice fiscale.

È una BOZZA da far controllare con la procedura di controllo dell'Agenzia delle Entrate (Desktop Telematico): copre il lavoro dipendente ordinario con i dati di
base (redditi, giorni di detrazione, ritenute, addizionali, dati previdenziali INPS). Non copre detrazioni dettagliate, oneri, familiari a carico, conguagli di
730-4, TFR, annotazioni, redditi di altre categorie. Il codice fornitura dipende dall'anno (CUR26 per la CU 2026).
"""

from __future__ import annotations

import re
from decimal import ROUND_HALF_UP, Decimal

LUNG = 1900
TABELLA_ELEMENTI = 75
INIZIO_TABELLA = 90  # primo carattere della tabella
ELEMENTO = 24


class _Rec:
	def __init__(self, tipo: str):
		self.b = [" "] * LUNG
		self.put(1, tipo)

	def put(self, pos: int, valore: str, lung: int | None = None, num: bool = False):
		lung = lung or len(valore)
		v = str(valore)[:lung]
		v = v.rjust(lung, "0") if num else v.ljust(lung)
		self.b[pos - 1:pos - 1 + lung] = list(v)

	def chiudi(self) -> str:
		self.b[LUNG - 3], self.b[LUNG - 2], self.b[LUNG - 1] = "A", "\r", "\n"
		s = "".join(self.b)
		assert len(s) == LUNG
		return s


# ---- formati della parte non posizionale ------------------------------------------------------
def vp(x) -> str:
	d = Decimal(str(x)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
	if d < 0:
		raise ValueError("importo negativo in un campo VP")
	return f"{d:f}".replace(".", ",").rjust(16)


def n(x, cifre: int) -> str:
	s = str(int(x))
	if len(s) > cifre:
		raise ValueError("numero troppo lungo")
	return s.rjust(16)


def dt(giorno: str) -> str:
	"""GGMMAAAA a destra (accetta anche 'AAAA-MM-GG')."""
	if re.fullmatch(r"\d{4}-\d{2}-\d{2}", giorno):
		giorno = giorno[8:10] + giorno[5:7] + giorno[0:4]
	if not re.fullmatch(r"\d{8}", giorno):
		raise ValueError("data non valida: " + giorno)
	return giorno.rjust(16)


def cb() -> str:
	return "1".rjust(16)


def an(testo: str) -> str:
	return testo.upper()[:16].ljust(16)


def an_lungo(testo: str, lung: int) -> str:
	"""Un testo più lungo di 16 caratteri occupa più elementi consecutivi? No: i campi AN della tabella sono da 16 caratteri."""
	return testo.upper()[:16].ljust(16)


class _Tabella:
	"""Record a struttura variabile: tipo, parte posizionale, tabella di elementi."""

	def __init__(self, tipo: str, cf_sostituto: str, cf_percipiente: str, progressivo_cert: int, modulo: int = 1):
		self.r = _Rec(tipo)
		self.r.put(2, cf_sostituto, 16)
		self.r.put(18, f"{modulo:08d}")
		self.r.put(26, cf_percipiente, 16)
		self.r.put(42, f"{progressivo_cert:05d}")
		self.i = 0

	def add(self, codice: str, valore: str):
		if self.i >= TABELLA_ELEMENTI:
			raise ValueError("la tabella del record è piena")
		if not re.fullmatch(r"[A-Z]{2}\d{6}", codice):
			raise ValueError("codice non valido: " + codice)
		if len(valore) != 16:
			raise ValueError(f"il valore di {codice} deve essere di 16 caratteri")
		pos = INIZIO_TABELLA + ELEMENTO * self.i
		self.r.put(pos, codice)
		self.r.put(pos + 8, valore)
		self.i += 1

	def chiudi(self) -> str:
		return self.r.chiudi()


def _cf(x: str) -> str:
	x = (x or "").strip().upper()
	if not re.fullmatch(r"[A-Z0-9]{11,16}", x):
		raise ValueError("codice fiscale non valido: " + str(x))
	return x


def costruisci(anno_cu: int, sostituto: dict, percipienti: list[dict], firma: str, tipo_fornitore: str = "01") -> str:
	"""anno_cu: anno di emissione (2026 per i redditi 2025); firma: data GGMMAAAA o AAAA-MM-GG.

	sostituto: {"cf", "denominazione", "comune", "provincia", "cap", "indirizzo", "email", "telefono", "cf_rappresentante", "codice_carica", "rapp_cognome",
	            "rapp_nome", "cf_software"}
	percipiente: {"cf", "cognome", "nome", "sesso", "nascita" (AAAA-MM-GG), "comune_nascita", "provincia_nascita", "reddito", "tempo": "indeterminato|determinato",
	              "giorni_detrazione", "inizio_rapporto", "cessazione" | "in_forza": True, "ritenute_irpef", "add_regionale", "add_comunale_saldo_prec",
	              "add_comunale_acconto", "matricola_inps", "imponibile_previdenziale", "contributi_lavoratore"}"""
	cf_s = _cf(sostituto["cf"])
	recs: list[str] = []
	a = _Rec("A")
	a.put(16, f"CUR{str(anno_cu)[-2:]}")
	a.put(21, tipo_fornitore, 2, num=True)
	a.put(23, cf_s, 16)
	recs.append(a.chiudi())

	b = _Rec("B")
	b.put(2, cf_s, 16)
	b.put(18, "00000001")
	if sostituto.get("cf_software"):
		b.put(74, sostituto["cf_software"], 16)
	b.put(137, sostituto["denominazione"].upper(), 60)
	if sostituto.get("email"):
		b.put(197, sostituto["email"], 100)
	if sostituto.get("telefono"):
		b.put(297, re.sub(r"\D", "", sostituto["telefono"]), 12)
	if sostituto.get("cf_rappresentante"):
		b.put(311, _cf(sostituto["cf_rappresentante"]), 16)
		b.put(327, f"{int(sostituto.get('codice_carica', 1)):02d}")
		b.put(329, sostituto.get("rapp_cognome", "").upper(), 24)
		b.put(353, sostituto.get("rapp_nome", "").upper(), 20)
	b.put(402, f"{len(percipienti):08d}")
	b.put(411, "1")  # firma
	recs.append(b.chiudi())

	n_d = n_g = 0
	for prog, p in enumerate(percipienti, start=1):
		cf_p = _cf(p["cf"])
		d = _Tabella("D", cf_s, cf_p, prog)
		d.add("DA001001", cf_s.ljust(16))
		d.add("DA001002", an(sostituto["denominazione"]))
		if sostituto.get("comune"):
			d.add("DA001004", an(sostituto["comune"]))
		if sostituto.get("provincia"):
			d.add("DA001005", an(sostituto["provincia"]))
		d.add("DA002001", cf_p.ljust(16))
		d.add("DA002002", an(p["cognome"]))
		d.add("DA002003", an(p["nome"]))
		d.add("DA002004", an(p["sesso"]))
		d.add("DA002005", dt(p["nascita"]))
		d.add("DA002006", an(p["comune_nascita"]))
		d.add("DA002007", an(p["provincia_nascita"]))
		d.add("DA003001", dt(firma))
		d.add("DA003002", cb())
		recs.append(d.chiudi())
		n_d += 1

		g = _Tabella("G", cf_s, cf_p, prog)
		g.add("DB001001" if p.get("tempo", "indeterminato") == "indeterminato" else "DB001002", vp(p["reddito"]))
		if p.get("giorni_detrazione"):
			g.add("DB001006", n(p["giorni_detrazione"], 3))
		if p.get("inizio_rapporto"):
			g.add("DB001008", dt(p["inizio_rapporto"]))
		if p.get("cessazione"):
			g.add("DB001009", dt(p["cessazione"]))
		elif p.get("in_forza", True):
			g.add("DB001010", cb())
		for codice, chiave in (
			("DB001021", "ritenute_irpef"), ("DB001022", "add_regionale"), ("DB001025", "add_comunale_saldo_prec"), ("DB001026", "add_comunale_acconto"),
		):
			if p.get(chiave):
				g.add(codice, vp(p[chiave]))
		if p.get("matricola_inps"):
			g.add("DC001001", n(p["matricola_inps"], 10))
			g.add("DC001002", cb())
			if p.get("imponibile_previdenziale") is not None:
				g.add("DC001004", vp(p["imponibile_previdenziale"]))
			if p.get("contributi_lavoratore") is not None:
				g.add("DC001006", vp(p["contributi_lavoratore"]))
		recs.append(g.chiudi())
		n_g += 1

	z = _Rec("Z")
	z.put(16, "1".rjust(9, "0"))
	z.put(25, "0" * 9)
	z.put(34, str(n_d).rjust(9, "0"))
	z.put(43, str(n_g).rjust(9, "0"))
	z.put(52, "0" * 9)
	z.put(61, "0" * 9)
	recs.append(z.chiudi())
	return "".join(recs)

"""File telematico del modello F24 per le ritenute e i versamenti del sostituto d'imposta (Agenzia delle Entrate, specifiche tecniche
«trasmissione telematica dei Modelli F24 da parte dei contribuenti», record A, M, V, Z di 1.900 caratteri).

Funzione pura. Le posizioni dei campi sono quelle dell'allegato tecnico (modello con sezione Erario e sezione INPS, tipo modello 'A'). Si usano:
- sezione Erario: codice tributo, rateazione/regione, anno di riferimento, importo a debito/credito (6 righe per modulo);
- sezione INPS: codice sede, causale contributo, matricola, periodo da/a, importi (4 righe per modulo).
Gli importi vanno nel file in centesimi di euro; l'importo «saldo totale» nel record M è scritto con la virgola (es. 1.234,56).

È una BOZZA da controllare con il software di controllo dell'Agenzia delle Entrate prima dell'invio: non sono modellati crediti in compensazione con
certificazione, codice ufficio/atto, altre sezioni (IMU, Regioni, INAIL, altri enti). La trasmissione la fa il contribuente con le sue credenziali.
La versione delle specifiche in uso è quella dell'allegato 1 al provvedimento del 9 marzo 2015: da riconfermare sull'ultima pubblicata.
"""

from __future__ import annotations

import re
from decimal import ROUND_HALF_UP, Decimal

LUNG = 1900
ERARIO_RIGHE, INPS_RIGHE = 6, 4


def _cent(x) -> int:
	return int((Decimal(str(x)) * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def _virgola(centesimi: int) -> str:
	euro, c = divmod(abs(centesimi), 100)
	s = f"{euro:,}".replace(",", ".") + f",{c:02d}"
	if len(s) > 15:
		s = f"{euro}" + f",{c:02d}"
	return s


class _Rec:
	def __init__(self, tipo: str):
		self.b = [" "] * LUNG
		self.put(1, tipo)

	def put(self, pos: int, valore: str, lung: int | None = None, num: bool = False):
		lung = lung or len(valore)
		v = str(valore)[:lung]
		v = v.rjust(lung, "0") if num else v.ljust(lung)
		self.b[pos - 1:pos - 1 + lung] = list(v)

	def num(self, pos: int, valore: int, lung: int):
		if valore < 0 or len(str(valore)) > lung:
			raise ValueError("numero fuori misura nel campo F24")
		self.put(pos, str(valore), lung, num=True)

	def chiudi(self) -> str:
		self.b[LUNG - 3] = "A"
		self.b[LUNG - 2] = "\r"
		self.b[LUNG - 1] = "\n"
		s = "".join(self.b)
		assert len(s) == LUNG
		return s


def _cf(x: str) -> str:
	x = x.strip().upper()
	if not re.fullmatch(r"[A-Z0-9]{11,16}", x):
		raise ValueError("codice fiscale non valido: " + x)
	return x


def _tipo_fornitore(cf: str) -> str:
	return "14" if re.fullmatch(r"\d{11}", cf) else "04"


def costruisci(contribuente: dict, versamento: str, erario: list[dict], inps: list[dict] | None = None) -> str:
	"""contribuente: {"cf", "denominazione"} (anche fornitore del flusso); versamento "GG-MM-AAAA";
	erario: [{"tributo": "1001", "anno": 2026, "rateazione": "0012" (mese, opz.), "debito": 123.45, "credito": 0}];
	inps: [{"sede": "0000", "causale": "DM10", "matricola": "1234567890", "da": "112026", "a": "112026", "debito": 100.0, "credito": 0}].
	Restituisce il file (record A, M, V…, Z) con i terminatori CR LF."""
	if not re.fullmatch(r"\d{2}-\d{2}-\d{4}", versamento):
		raise ValueError("la data di versamento deve essere GG-MM-AAAA")
	cf = _cf(contribuente["cf"])
	if cf != cf.upper():
		raise ValueError("cf")
	erario, inps = list(erario or []), list(inps or [])
	if not erario and not inps:
		raise ValueError("nessuna riga da versare")

	a = _Rec("A")
	a.put(16, "F24A0")
	a.put(21, _tipo_fornitore(cf))
	a.put(23, cf, 16)
	if _tipo_fornitore(cf) == "14":
		a.put(216, contribuente["denominazione"].upper(), 60)
	a.put(522, "001")
	a.put(525, "001")

	moduli = max(-(-len(erario) // ERARIO_RIGHE), -(-len(inps) // INPS_RIGHE), 1)
	v_recs, saldo_tot = [], 0
	for i in range(moduli):
		v = _Rec("V")
		v.put(2, cf, 16)
		v.put(18, f"{i + 1:08d}")
		v.put(90, "A")
		deb_e = cred_e = 0
		for r, riga in enumerate(erario[i * ERARIO_RIGHE:(i + 1) * ERARIO_RIGHE]):
			base = 105 + 58 * r
			if not re.fullmatch(r"\d{4}", str(riga["tributo"])):
				raise ValueError("codice tributo non valido: " + str(riga["tributo"]))
			v.put(base, str(riga["tributo"]))
			if riga.get("rateazione"):
				v.put(base + 20, str(riga["rateazione"]), 4)
			if riga.get("anno"):
				v.num(base + 24, int(riga["anno"]), 4)
			d, c = _cent(riga.get("debito", 0)), _cent(riga.get("credito", 0))
			v.num(base + 28, d, 15)
			v.num(base + 43, c, 15)
			deb_e, cred_e = deb_e + d, cred_e + c
		if erario[i * ERARIO_RIGHE:(i + 1) * ERARIO_RIGHE]:
			v.num(453, deb_e, 15)
			v.num(468, cred_e, 15)
			v.put(483, "N" if cred_e > deb_e else "P")
			v.num(484, abs(deb_e - cred_e), 15)
		deb_i = cred_i = 0
		for r, riga in enumerate(inps[i * INPS_RIGHE:(i + 1) * INPS_RIGHE]):
			base = 499 + 67 * r
			v.num(base, int(riga["sede"]), 4)
			v.put(base + 4, str(riga["causale"]), 4)
			v.put(base + 8, str(riga["matricola"]), 17)
			v.num(base + 25, int(riga["da"]), 6)
			v.num(base + 31, int(riga["a"]), 6)
			d, c = _cent(riga.get("debito", 0)), _cent(riga.get("credito", 0))
			v.num(base + 37, d, 15)
			v.num(base + 52, c, 15)
			deb_i, cred_i = deb_i + d, cred_i + c
		if inps[i * INPS_RIGHE:(i + 1) * INPS_RIGHE]:
			v.num(767, deb_i, 15)
			v.num(782, cred_i, 15)
			v.put(797, "N" if cred_i > deb_i else "P")
			v.num(798, abs(deb_i - cred_i), 15)
		saldo = (deb_e + deb_i) - (cred_e + cred_i)
		if saldo <= 0:
			raise ValueError("il saldo finale di ogni modulo F24 deve essere maggiore di zero")
		v.num(1793, saldo, 15)
		saldo_tot += saldo
		v_recs.append(v)

	m = _Rec("M")
	m.put(2, cf, 16)
	m.put(18, "00000001")
	m.put(91, "E")
	m.num(92, 0, 1)
	m.num(93, 0, 1)
	m.put(1869, "EURO")
	m.put(1873, _virgola(saldo_tot), 15)
	m.put(1888, versamento, 10)

	z = _Rec("Z")
	z.num(16, len(v_recs), 9)
	z.num(25, 1, 9)
	return "".join(r.chiudi() for r in [a, m, *v_recs, z])

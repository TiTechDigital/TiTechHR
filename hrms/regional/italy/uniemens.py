"""Flusso UniEmens (denuncia mensile INPS) per il caso ordinario: lavoratori dipendenti a tempo pieno, senza eventi particolari.

Funzione pura (senza Frappe): prende dati già pronti e restituisce l'XML. Il file è controllato contro lo schema ufficiale INPS (schemi/UniEMENSind-*.xsd,
vedi test_uniemens.py). Codici da Documento tecnico INPS (Allegato tecnico UniEmens individuale): Tipo mittente 1 = azienda, 2 = consulente del lavoro;
Composizione CP = denuncia completa; Qualifica1 1 = operaio, 2 = impiegato, 3 = dirigente, Q = quadro; Qualifica2 F = tempo pieno, P/V/M = parziale;
Qualifica3 I = tempo indeterminato, D/A = determinato.

COSA NON FA (da compilare con il consulente o in una versione successiva): eventi (assunzione, cessazione, malattia, maternità, CIG), part-time, apprendisti,
ANF, TFR, conguagli, fondi, arretrati, denunce con più posizioni contributive. Il file è una BOZZA: va controllato con la procedura di controllo INPS
prima di trasmettere, e la trasmissione la fa l'azienda con le sue credenziali (o un intermediario abilitato).
"""

from __future__ import annotations

import re
from decimal import ROUND_HALF_UP, Decimal
from xml.sax.saxutils import escape

QUALIFICA1 = {"operaio": "1", "impiegato": "2", "dirigente": "3", "quadro": "Q"}
CONTRATTO = {"indeterminato": "I", "determinato": "D"}


def _maiuscolo(s: str) -> str:
	"""Lo schema accetta solo maiuscole e un insieme ristretto di segni: toglie gli accenti e scarta il resto."""
	import unicodedata

	s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().upper()
	return re.sub(r"[^A-Z0-9 '\-./*&,()+#^%\"]", " ", s).strip()


def _euro_interi(x) -> str:
	return str(int(Decimal(str(x)).quantize(Decimal("1"), rounding=ROUND_HALF_UP)))


def _virgola(x) -> str:
	"""Importo con la virgola decimale e al massimo due decimali, come richiede lo schema (es. 123,45; 0)."""
	d = Decimal(str(x)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
	if d == 0:
		return "0"
	s = f"{d:f}".replace(".", ",")
	return s[:-1] if s.endswith("0") and "," in s else s


def _giorni_settimane(giorni_lavorati: int) -> tuple[int, int]:
	return max(0, round(giorni_lavorati / 6)), giorni_lavorati


def costruisci(anno_mese: str, mittente: dict, azienda: dict, lavoratori: list[dict]) -> str:
	"""anno_mese "AAAA-MM".

	mittente: {"tipo": 1, "cf_persona", "rag_soc", "cf", "cf_software"}
	azienda: {"cf", "rag_soc", "matricola", "composizione": "CP", "trattamento_quota_lav": "S"}
	lavoratori: [{"cf", "cognome", "nome", "qualifica": "impiegato", "contratto": "indeterminato", "imponibile", "contributo_lavoratore",
	              "giorni", "settimane"(opzionale)}]
	"""
	if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", anno_mese):
		raise ValueError("anno_mese deve essere AAAA-MM")
	righe = ['<?xml version="1.0" encoding="UTF-8"?>', "<DenunceMensili>"]
	righe.append(f'<DatiMittente Tipo="{int(mittente.get("tipo", 1))}">')
	righe.append(f"<CFPersonaMittente>{escape(mittente['cf_persona'].upper())}</CFPersonaMittente>")
	righe.append(f"<RagSocMittente>{escape(_maiuscolo(mittente['rag_soc'])[:50])}</RagSocMittente>")
	righe.append(f"<CFMittente>{escape(mittente['cf'].upper())}</CFMittente>")
	righe.append(f"<CFSoftwarehouse>{escape(mittente['cf_software'].upper())}</CFSoftwarehouse>")
	righe.append("</DatiMittente>")
	righe.append("<Azienda>")
	righe.append(f"<AnnoMeseDenuncia>{anno_mese}</AnnoMeseDenuncia>")
	righe.append(f"<CFAzienda>{escape(azienda['cf'].upper())}</CFAzienda>")
	righe.append(f"<RagSocAzienda>{escape(_maiuscolo(azienda['rag_soc'])[:50])}</RagSocAzienda>")
	righe.append(f'<PosContributiva Composizione="{azienda.get("composizione", "CP")}">')
	righe.append(f"<Matricola>{escape(str(azienda['matricola']))}</Matricola>")
	for lav in lavoratori:
		sett, gg = _giorni_settimane(int(lav["giorni"]))
		sett = int(lav.get("settimane") or sett)
		righe.append("<DenunciaIndividuale>")
		righe.append(f"<CFLavoratore>{escape(lav['cf'].upper())}</CFLavoratore>")
		righe.append(f"<Cognome>{escape(_maiuscolo(lav['cognome']))}</Cognome>")
		righe.append(f"<Nome>{escape(_maiuscolo(lav['nome']))}</Nome>")
		righe.append(f"<Qualifica1>{QUALIFICA1[lav.get('qualifica', 'impiegato')]}</Qualifica1>")
		righe.append("<Qualifica2>F</Qualifica2>")
		righe.append(f"<Qualifica3>{CONTRATTO[lav.get('contratto', 'indeterminato')]}</Qualifica3>")
		righe.append("<DatiRetributivi>")
		righe.append(f"<Imponibile>{_euro_interi(lav['imponibile'])}</Imponibile>")
		righe.append(f"<Contributo>{_virgola(lav['contributo_lavoratore'])}</Contributo>")
		righe.append(f"<SettimaneUtili>{sett}</SettimaneUtili>")
		righe.append("</DatiRetributivi>")
		righe.append("</DenunciaIndividuale>")
	totale = sum(Decimal(str(lav["contributo_lavoratore"])) for lav in lavoratori)
	righe.append("<DenunciaAziendale>")
	righe.append(f"<TrattQuotaLav>{azienda.get('trattamento_quota_lav', 'S')}</TrattQuotaLav>")
	righe.append(f"<NumLavoratori>{len(lavoratori)}</NumLavoratori>")
	righe.append(f"<ForzaAziendale>{len(lavoratori)}</ForzaAziendale>")
	righe.append(
		f"<DatiQuadraturaRetrContr><NumDenIndiv>{len(lavoratori)}</NumDenIndiv><TotaleADebito>{_euro_interi(totale)}</TotaleADebito><TotaleACredito>0</TotaleACredito></DatiQuadraturaRetrContr>"
	)
	righe.append("</DenunciaAziendale>")
	righe.append("</PosContributiva>")
	righe.append("</Azienda>")
	righe.append("</DenunceMensili>")
	return "\n".join(righe) + "\n"

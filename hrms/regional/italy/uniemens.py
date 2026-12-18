"""Flusso UniEmens (denuncia mensile INPS) per il caso ordinario: lavoratori dipendenti a tempo pieno, senza eventi particolari.

Funzione pura (senza Frappe): prende dati già pronti e restituisce l'XML. Il file è controllato contro lo schema ufficiale INPS (schemi/UniEMENSind-*.xsd,
vedi test_uniemens.py). Codici da Documento tecnico INPS (Allegato tecnico UniEmens individuale): Tipo mittente 1 = azienda, 2 = consulente del lavoro;
Composizione CP = denuncia completa; Qualifica1 1 = operaio, 2 = impiegato, 3 = dirigente, Q = quadro; Qualifica2 F = tempo pieno, P/V/M = parziale;
Qualifica3 I = tempo indeterminato, D/A = determinato.

Copre: assunzione e cessazione nel mese, part-time (orizzontale, verticale, misto), apprendisti, malattia e maternità con i relativi conguagli dell'indennità anticipata
(MalACredito, MatACredito), calendario settimanale e giornaliero con gli eventi (malattia, maternità, infortunio), TFR di febbraio. Importi in unità di euro (imponibile,
retribuzione teorica) o con virgola e due decimali (contributi, indennità); percentuali e orari in centesimi; mensilità in millesimi.
NON copre: ANF, CIG e fondi di solidarietà, incentivi, arretrati e variabili retributive, lavoratori con tipologie particolari (spettacolo, marittimi, edili), più posizioni
contributive. Il file è una BOZZA: va controllato con la procedura di controllo INPS prima di trasmettere, e la trasmissione la fa l'azienda con le sue credenziali
(o un intermediario abilitato). Il Codice contratto INPS (o CNEL) dell'azienda va chiesto all'INPS o al consulente: non si indovina.
"""

from __future__ import annotations

import calendar
import datetime
import re
from decimal import ROUND_HALF_UP, Decimal
from xml.sax.saxutils import escape

QUALIFICA1 = {"operaio": "1", "impiegato": "2", "dirigente": "3", "apprendista": "5", "quadro": "Q"}
CONTRATTO = {"indeterminato": "I", "determinato": "D"}
TIPO_PART_TIME = {"orizzontale": "P", "verticale": "V", "misto": "M"}
CESSAZIONE = {"dimissioni": "1B", "fine_contratto": "1C", "licenziamento_giusta_causa": "1D", "risoluzione_consensuale": "1G", "licenziamento_gmo": "1A"}
EVENTO = {"malattia": "MAL", "infortunio": "INF", "maternita": "MA1"}


def _maiuscolo(s: str) -> str:
	"""Lo schema accetta solo maiuscole e un insieme ristretto di segni: toglie gli accenti e scarta il resto."""
	import unicodedata

	s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().upper()
	return re.sub(r"[^A-Z0-9 '\-./*&,()+#^%\"]", " ", s).strip()


def _euro_interi(x) -> str:
	return str(int(Decimal(str(x)).quantize(Decimal("1"), rounding=ROUND_HALF_UP)))


def _virgola(x) -> str:
	"""Importo con la virgola decimale e al massimo due decimali, come richiede lo schema (es. 123,45; 110,2; 1200; 0)."""
	d = Decimal(str(x)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
	if d == d.to_integral_value():
		return str(int(d))
	s = f"{d:f}".replace(".", ",")
	return s[:-1] if s.endswith("0") else s


def _centesimi(x) -> str:
	return str(int((Decimal(str(x)) * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP)))


def id_settimana(d: datetime.date) -> int:
	"""Progressivo assoluto della settimana (da domenica a sabato), o frazione, nell'anno: la settimana 1 contiene il 1° gennaio."""
	primo = datetime.date(d.year, 1, 1)
	scostamento = (primo.weekday() + 1) % 7  # 0 = domenica
	return (d.timetuple().tm_yday - 1 + scostamento) // 7 + 1


def _periodo_rapporto(anno: int, mese: int, assunzione, cessazione):
	primo = datetime.date(anno, mese, 1)
	ultimo = datetime.date(anno, mese, calendar.monthrange(anno, mese)[1])
	da = max(primo, assunzione) if assunzione else primo
	a = min(ultimo, cessazione) if cessazione else ultimo
	return primo, ultimo, da, a


def _giorni_pagati_convenzionali(da: datetime.date, a: datetime.date) -> int:
	"""Giorni per i quali è dovuta la retribuzione: 26 per il mese intero (convenzione dell'INPS), in proporzione ai giorni di rapporto nei mesi parziali."""
	giorni_mese = calendar.monthrange(da.year, da.month)[1]
	if da.day == 1 and a.day == giorni_mese:
		return 26
	return round(26 * ((a - da).days + 1) / giorni_mese)


def _date(x):
	if x is None or isinstance(x, datetime.date):
		return x
	return datetime.date.fromisoformat(str(x)[:10])


def _lavoratore_xml(anno: int, mese: int, lav: dict, azienda: dict) -> tuple[list[str], Decimal, Decimal]:
	"""Restituisce (righe XML, contributo a debito del mese, indennità a credito)."""
	assunzione, cessazione = _date(lav.get("assunzione")), _date(lav.get("cessazione"))
	primo, ultimo, da, a = _periodo_rapporto(anno, mese, assunzione if assunzione and assunzione.year == anno and assunzione.month == mese else None,
		cessazione if cessazione and cessazione.year == anno and cessazione.month == mese else None)
	assenze = {_date(k): v for k, v in (lav.get("assenze") or {}).items()}
	pt = lav.get("tempo_parziale")
	qual = lav.get("qualifica", "impiegato")
	r = ["<DenunciaIndividuale>"]
	r.append(f"<CFLavoratore>{escape(lav['cf'].upper())}</CFLavoratore>")
	r.append(f"<Cognome>{escape(_maiuscolo(lav['cognome']))}</Cognome>")
	r.append(f"<Nome>{escape(_maiuscolo(lav['nome']))}</Nome>")
	r.append(f"<Qualifica1>{QUALIFICA1[qual]}</Qualifica1>")
	r.append(f"<Qualifica2>{TIPO_PART_TIME[pt['tipo']] if pt else 'F'}</Qualifica2>")
	r.append(f"<Qualifica3>{CONTRATTO[lav.get('contratto', 'indeterminato')]}</Qualifica3>")
	if qual == "apprendista":
		r.append(f"<TipoApprendistato>{lav.get('tipo_apprendistato', 'APPB')}</TipoApprendistato>")
	if azienda.get("codice_contratto"):
		r.append(f"<CodiceContratto>{escape(str(azienda['codice_contratto']))}</CodiceContratto>")
		r.append(f"<TipoCodiceContratto>{azienda.get('tipo_codice_contratto', '01')}</TipoCodiceContratto>")
	r.append("<TipoPaga>M</TipoPaga>")
	if lav.get("orario_settimanale"):
		r.append(f"<OrarioContrattuale>{_centesimi(lav['orario_settimanale'])}</OrarioContrattuale>")
	if lav.get("tipo_retr_mal") is not None:
		r.append(f"<TipoRetrMal>{lav['tipo_retr_mal']}</TipoRetrMal>")
	if pt:
		r.append(f"<PercPartTime>{_centesimi(pt['percentuale'])}</PercPartTime>")
		if pt["tipo"] in ("verticale", "misto"):
			r.append(f"<PercPartTimeMese>{_centesimi(pt.get('percentuale_mese', pt['percentuale']))}</PercPartTimeMese>")
	if lav.get("mensilita"):
		r.append(f"<NumMensilita>{int(round(float(lav['mensilita']) * 1000))}</NumMensilita>")
	if da > primo:
		r.append(f"<Assunzione><GiornoAssunzione>{da.day}</GiornoAssunzione><TipoAssunzione>{lav.get('tipo_assunzione', '1')}</TipoAssunzione></Assunzione>")
	if cessazione and primo <= cessazione <= ultimo:
		r.append(f"<Cessazione><GiornoCessazione>{cessazione.day}</GiornoCessazione><TipoCessazione>{CESSAZIONE[lav.get('tipo_cessazione', 'dimissioni')]}</TipoCessazione></Cessazione>")

	contributo = Decimal(str(lav["contributo"]))
	ind_mal = Decimal(str(lav.get("indennita_malattia") or 0))
	ind_mat = Decimal(str(lav.get("indennita_maternita") or 0))
	r.append("<DatiRetributivi>")
	r.append(f"<Imponibile>{_euro_interi(lav['imponibile'])}</Imponibile>")
	r.append(f"<Contributo>{_virgola(contributo)}</Contributo>")
	if ind_mal > 0:
		r.append(f"<Malattia><MalACredito><IndennitaMalattia>{_virgola(ind_mal)}</IndennitaMalattia></MalACredito></Malattia>")
	if ind_mat > 0:
		r.append(f"<Maternita><MatACredito><IndMat1Fascia>{_virgola(ind_mat)}</IndMat1Fascia></MatACredito></Maternita>")
	if lav.get("retrib_teorica") is not None:
		r.append(f"<RetribTeorica>{_euro_interi(lav['retrib_teorica'])}</RetribTeorica>")
	# settimane (domenica-sabato) comprese nel periodo di rapporto, con copertura X salvo eventi di durata non inferiore a sette giorni
	eventi_lunghi = {}
	for tipo in ("malattia", "infortunio", "maternita"):
		giorni = sorted(d for d, v in assenze.items() if v == tipo)
		blocco: list[datetime.date] = []
		for d in giorni + [None]:
			if d is not None and (not blocco or d == blocco[-1] + datetime.timedelta(days=1)):
				blocco.append(d)
				continue
			if len(blocco) >= 7:
				for x in blocco:
					eventi_lunghi[x] = tipo
			blocco = [d] if d is not None else []
	settimane: dict[int, list[datetime.date]] = {}
	d = da
	while d <= a:
		settimane.setdefault(id_settimana(d), []).append(d)
		d += datetime.timedelta(days=1)
	for sett, giorni in settimane.items():
		ev = {eventi_lunghi[g] for g in giorni if g in eventi_lunghi}
		lavorabili = [g for g in giorni if g.weekday() != 6]
		assenti = [g for g in lavorabili if g in eventi_lunghi]
		if not ev:
			r.append(f"<Settimana><IdSettimana>{sett}</IdSettimana><TipoCopertura>X</TipoCopertura></Settimana>")
		else:
			copertura = "1" if lavorabili and len(assenti) == len(lavorabili) else "2"
			codici = "".join(f"<CodiceEvento>{EVENTO[e]}</CodiceEvento>" for e in sorted(ev))
			r.append(f"<Settimana><IdSettimana>{sett}</IdSettimana><TipoCopertura>{copertura}</TipoCopertura>{codici}</Settimana>")
	# giorni: obbligatori in costanza di rapporto
	d = da
	while d <= a:
		lavorato = "N" if (d.weekday() == 6 or d in assenze or (lav.get("giorni_lavoro_settimana", 5) == 5 and d.weekday() == 5)) else "S"
		ev = f"<EventoGiorn><CodiceEventoGiorn>{EVENTO[assenze[d]]}</CodiceEventoGiorn></EventoGiorn>" if assenze.get(d) in EVENTO else ""
		r.append(f'<Giorno GG="{d.day}"><Lavorato>{lavorato}</Lavorato>{ev}</Giorno>')
		d += datetime.timedelta(days=1)
	pagati = _giorni_pagati_convenzionali(da, a) - sum(1 for x, v in assenze.items() if da <= x <= a and v == "non_retribuita" and x.weekday() != 6)
	r.append(f"<GiorniRetribuiti>{max(pagati, 0)}</GiorniRetribuiti>")
	if pt:
		r.append(f"<OreContribuite>{_centesimi(lav.get('ore_contribuite', 0))}</OreContribuite>")
		sett_utili = lav.get("settimane_utili")
		if sett_utili is not None:
			r.append(f"<SettimaneUtili>{int(round(sett_utili * 100))}</SettimaneUtili>")
	else:
		r.append(f"<GiorniContribuiti>{max(pagati, 0)}</GiorniContribuiti>")
	if ind_mal > 0 or ind_mat > 0:
		r.append('<RispettoMinimale>N</RispettoMinimale>')
	r.append("</DatiRetributivi>")
	if mese == 2 and lav.get("tfr_31_12") is not None:
		r.append(f"<TFR>{_euro_interi(lav['tfr_31_12'])}</TFR>")
	r.append("</DenunciaIndividuale>")
	return r, contributo, ind_mal + ind_mat


def costruisci(anno_mese: str, mittente: dict, azienda: dict, lavoratori: list[dict]) -> str:
	"""anno_mese "AAAA-MM".

	mittente: {"tipo": 1, "cf_persona", "rag_soc", "cf", "cf_software"}
	azienda: {"cf", "rag_soc", "matricola", "composizione": "CP", "trattamento_quota_lav": "S", "codice_contratto", "tipo_codice_contratto"}
	lavoratore: {"cf", "cognome", "nome", "qualifica", "contratto", "imponibile", "contributo" (totale: quota azienda + quota lavoratore), "retrib_teorica",
	             "mensilita", "orario_settimanale", "tipo_retr_mal", "assunzione", "cessazione", "tipo_cessazione", "tempo_parziale": {"tipo", "percentuale"},
	             "assenze": {data: "malattia"|"infortunio"|"maternita"|"non_retribuita"}, "indennita_malattia", "indennita_maternita", "giorni_lavoro_settimana",
	             "ore_contribuite", "settimane_utili", "tfr_31_12", "tipo_apprendistato"}"""
	if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", anno_mese):
		raise ValueError("anno_mese deve essere AAAA-MM")
	anno, mese = int(anno_mese[:4]), int(anno_mese[5:7])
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
	debito = credito = Decimal("0")
	in_forza = 0
	for lav in lavoratori:
		blocco, contr, cred = _lavoratore_xml(anno, mese, lav, azienda)
		righe.extend(blocco)
		debito += contr
		credito += cred
		cess = _date(lav.get("cessazione"))
		if not (cess and cess.year == anno and cess.month == mese):
			in_forza += 1
	righe.append("<DenunciaAziendale>")
	righe.append(f"<TrattQuotaLav>{azienda.get('trattamento_quota_lav', 'S')}</TrattQuotaLav>")
	righe.append(f"<NumLavoratori>{len(lavoratori)}</NumLavoratori>")
	righe.append(f"<ForzaAziendale>{in_forza}</ForzaAziendale>")
	righe.append(
		f"<DatiQuadraturaRetrContr><NumDenIndiv>{len(lavoratori)}</NumDenIndiv><TotaleADebito>{_euro_interi(debito)}</TotaleADebito><TotaleACredito>{_euro_interi(credito)}</TotaleACredito></DatiQuadraturaRetrContr>"
	)
	righe.append("</DenunciaAziendale>")
	righe.append("</PosContributiva>")
	righe.append("</Azienda>")
	righe.append("</DenunceMensili>")
	return "\n".join(righe) + "\n"

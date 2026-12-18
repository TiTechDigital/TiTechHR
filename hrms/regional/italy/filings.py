"""Collegamento tra i cedolini emessi e i file per gli invii ufficiali (F24 e UniEmens). Le parti pure (aggregazioni) sono testabili senza Frappe.

I file sono BOZZE per il controllo: li invia l'azienda con le sue credenziali o un intermediario abilitato. Mancano i dati per un file completo?
Si ferma con un messaggio che dice cosa compilare, senza inventare codici."""

from __future__ import annotations

import calendar
import datetime
import re

try:
	import frappe
except ImportError:  # i test delle parti pure girano senza Frappe
	frappe = None

from hrms.regional.italy import cu, f24, uniemens

CODICE_IRPEF, CODICE_ADD_REG, CODICE_ADD_COM_SALDO, CODICE_ADD_COM_ACCONTO = "1001", "3802", "3848", "3847"


def cf_azienda(tax_id) -> str:
	"""Codice fiscale/P.IVA per i file ufficiali: senza spazi e senza il prefisso di paese (IT02829190038 -> 02829190038)."""
	v = re.sub(r"\s", "", tax_id or "").upper()
	return v[2:] if re.fullmatch(r"IT\d{11}", v) else v


def righe_f24(cedolini: list[dict], dipendenti: dict[str, dict], anno: int, mese: int) -> tuple[list[dict], list[str]]:
	"""Raggruppa i cedolini del mese in righe della sezione Erario. Restituisce (righe, problemi).

	cedolini: [{"employee", "irpef", "add_reg", "add_com_saldo", "add_com_acconto"}]; dipendenti: {employee: {"regione", "comune"}}
	1001: ritenute IRPEF, mese di riferimento 00MM. 3802: addizionale regionale, codice regione. 3848/3847: addizionale comunale, codice comune (catastale)."""
	problemi, irpef = [], 0.0
	reg: dict[str, float] = {}
	com_saldo: dict[str, float] = {}
	com_acconto: dict[str, float] = {}
	for c in cedolini:
		irpef += c.get("irpef") or 0.0
		d = dipendenti.get(c["employee"], {})
		for chiave, destinazione, campo, nome in (
			("add_reg", reg, "regione", "il codice regione"),
			("add_com_saldo", com_saldo, "comune", "il codice del comune"),
			("add_com_acconto", com_acconto, "comune", "il codice del comune"),
		):
			importo = c.get(chiave) or 0.0
			if importo > 0:
				codice = d.get(campo)
				if not codice:
					problemi.append(f"{c['employee']}: manca {nome} per versare l'addizionale ({chiave}).")
					continue
				destinazione[codice] = destinazione.get(codice, 0.0) + importo
	righe = []
	if round(irpef, 2) > 0:
		righe.append({"tributo": CODICE_IRPEF, "rateazione": f"00{mese:02d}", "anno": anno, "debito": round(irpef, 2)})
	for tributo, gruppo in ((CODICE_ADD_REG, reg), (CODICE_ADD_COM_SALDO, com_saldo), (CODICE_ADD_COM_ACCONTO, com_acconto)):
		for codice, importo in sorted(gruppo.items()):
			if round(importo, 2) > 0:
				righe.append({"tributo": tributo, "rateazione": str(codice)[:4], "anno": anno, "debito": round(importo, 2)})
	if round(irpef, 2) < 0:
		problemi.append("Le ritenute IRPEF del mese sono negative (conguaglio a credito): il credito si compensa in F24 con un codice da stabilire; non incluso.")
	return righe, problemi


def riga_inps(cedolini: list[dict], azienda: dict, anno: int, mese: int) -> tuple[list[dict], list[str]]:
	"""Riga DM10 con i contributi del mese (quota lavoratore + quota azienda). Importo da confrontare con il prospetto INPS: i conguagli delle
	prestazioni anticipate (malattia, maternità, assegni) si compensano con gli importi dell'UniEmens e non sono calcolati qui."""
	problemi = []
	if not azienda.get("matricola") or not azienda.get("sede"):
		problemi.append("Mancano la matricola INPS e il codice sede INPS dell'azienda: non si può compilare la sezione INPS.")
		return [], problemi
	tot = sum((c.get("inps_lav") or 0.0) + (c.get("inps_az") or 0.0) + (c.get("altri_az") or 0.0) for c in cedolini)
	if round(tot, 2) <= 0:
		return [], problemi
	return [{"sede": azienda["sede"], "causale": "DM10", "matricola": azienda["matricola"], "da": f"{mese:02d}{anno}", "a": f"{mese:02d}{anno}", "debito": round(tot, 2)}], problemi


def lavoratori_uniemens(cedolini: list[dict], dipendenti: dict[str, dict], azienda: dict | None = None) -> tuple[list[dict], list[str]]:
	"""Dati per il flusso UniEmens. Segnala (senza inventare) ciò che manca: codice fiscale, nome, codice contratto INPS dell'azienda."""
	problemi, out = [], []
	if azienda is not None and not azienda.get("codice_contratto"):
		problemi.append("Manca il codice contratto INPS (o CNEL) dell'azienda: si chiede all'INPS o al consulente e si scrive nei dati dell'azienda.")
	for c in cedolini:
		d = dipendenti.get(c["employee"], {})
		if not d.get("cf") or not d.get("cognome") or not d.get("nome"):
			problemi.append(f"{c['employee']}: mancano codice fiscale, cognome o nome.")
			continue
		lav = {
			"cf": d["cf"], "cognome": d["cognome"], "nome": d["nome"], "qualifica": d.get("qualifica", "impiegato"),
			"contratto": d.get("contratto", "indeterminato"), "imponibile": c.get("lordo") or 0.0,
			"contributo": (c.get("inps_lav") or 0.0) + (c.get("inps_az") or 0.0) + (c.get("altri_az") or 0.0),
			"retrib_teorica": c.get("ordinario") if c.get("ordinario") is not None else c.get("lordo"),
			"mensilita": d.get("mensilita"), "orario_settimanale": d.get("orario_settimanale") or 40, "tipo_retr_mal": d.get("tipo_retr_mal"),
			"assunzione": d.get("assunzione"), "cessazione": d.get("cessazione"), "tipo_cessazione": d.get("tipo_cessazione", "dimissioni"),
			"assenze": d.get("assenze_mese") or {}, "indennita_malattia": c.get("ind_mal") or 0.0, "indennita_maternita": c.get("ind_mat") or 0.0,
			"giorni_lavoro_settimana": d.get("giorni_lavoro_settimana", 5), "tfr_31_12": d.get("tfr_31_12"),
		}
		if d.get("part_time_tipo"):
			pct = d.get("part_time_pct")
			if not pct:
				problemi.append(f"{c['employee']}: part-time senza percentuale.")
				continue
			lav["tempo_parziale"] = {"tipo": d["part_time_tipo"], "percentuale": pct}
			ore = lav["orario_settimanale"] * pct / 100 * 52 / 12
			lav["ore_contribuite"] = round(ore, 2)
			lav["settimane_utili"] = round(ore / lav["orario_settimanale"], 2)
		out.append(lav)
	return out, problemi


def percipienti_cu(cedolini_anno: list[dict], dipendenti: dict[str, dict], anno: int) -> tuple[list[dict], list[str]]:
	"""Un percipiente per dipendente, con i totali dell'anno dei cedolini confermati. Restituisce (percipienti, problemi)."""
	per_dip: dict[str, list[dict]] = {}
	for c in cedolini_anno:
		per_dip.setdefault(c["employee"], []).append(c)
	out, problemi = [], []
	for emp, rows in sorted(per_dip.items()):
		d = dipendenti.get(emp, {})
		mancanti = [k for k, nome in (("cf", "codice fiscale"), ("cognome", "cognome"), ("nome", "nome"), ("sesso", "sesso"), ("nascita", "data di nascita"),
				("comune_nascita", "comune di nascita"), ("provincia_nascita", "provincia di nascita")) if not d.get(k)]
		if mancanti:
			problemi.append(f"{emp}: mancano " + ", ".join(dict(cf="codice fiscale", cognome="cognome", nome="nome", sesso="sesso", nascita="data di nascita", comune_nascita="comune di nascita", provincia_nascita="provincia di nascita")[k] for k in mancanti) + ".")
			continue
		somma = lambda k: round(sum((r.get(k) or 0.0) for r in rows), 2)
		giorni = int(min(365, round(sum((r.get("giorni") or 0.0) for r in rows))))
		assunzione, cessazione = d.get("assunzione"), d.get("cessazione")
		out.append({
			"cf": d["cf"], "cognome": d["cognome"], "nome": d["nome"], "sesso": d["sesso"], "nascita": d["nascita"], "comune_nascita": d["comune_nascita"],
			"provincia_nascita": d["provincia_nascita"], "reddito": somma("imponibile"), "tempo": d.get("contratto", "indeterminato"), "giorni_detrazione": giorni or None,
			"inizio_rapporto": assunzione, "cessazione": cessazione if cessazione and str(cessazione)[:4] == str(anno) else None,
			"in_forza": not (cessazione and str(cessazione)[:4] == str(anno)), "ritenute_irpef": somma("irpef"), "add_regionale": somma("add_reg"),
			"add_comunale_saldo_prec": somma("add_com_saldo"), "add_comunale_acconto": somma("add_com_acconto"), "matricola_inps": d.get("matricola_inps"),
			"imponibile_previdenziale": somma("lordo"), "contributi_lavoratore": somma("inps_lav"),
		})
	return out, problemi


if frappe is not None and hasattr(frappe, "whitelist"):

	def _periodo(month: str):
		anno, mese = int(month[:4]), int(month[5:7])
		return anno, mese, datetime.date(anno, mese, 1), datetime.date(anno, mese, calendar.monthrange(anno, mese)[1])

	def _assenze_mese(a, b) -> dict:
		"""{dipendente: {data: tipo}} dalle richieste di assenza approvate che toccano il periodo."""
		from hrms.regional.italy.slip import LEAVE_TO_ABSENCE

		tipi = dict(LEAVE_TO_ABSENCE)
		tipi["Permesso non retribuito"] = "non_retribuita"
		out: dict[str, dict] = {}
		rows = frappe.get_all(
			"Leave Application", filters={"docstatus": 1, "status": "Approved", "from_date": ["<=", b], "to_date": [">=", a], "leave_type": ["in", list(tipi)]},
			fields=["employee", "leave_type", "from_date", "to_date"],
		)
		for r in rows:
			d = max(frappe.utils.getdate(r.from_date), a)
			fine = min(frappe.utils.getdate(r.to_date), b)
			while d <= fine:
				out.setdefault(r.employee, {})[d.isoformat()] = tipi[r.leave_type]
				d += datetime.timedelta(days=1)
		return out

	def _dati(company: str, month: str):
		anno, mese, a, b = _periodo(month)
		azienda_doc = frappe.get_doc("Company", company)
		slips = frappe.get_all(
			"Salary Slip", filters={"company": company, "docstatus": 1, "start_date": [">=", a], "end_date": ["<=", b]},
			fields=["name", "employee", "it_irpef_trattenuta", "it_f24_add_reg", "it_f24_add_com_saldo", "it_f24_add_com_acconto", "it_lordo", "it_indennita_malattia", "it_indennita_maternita"],
		)
		cedolini = []
		for s in slips:
			amounts = {}
			for tabella in ("deductions", "employer_contributions"):
				for r in frappe.get_all("Salary Detail", filters={"parent": s.name, "parentfield": tabella}, fields=["salary_component", "amount"]):
					amounts[(tabella, r.salary_component)] = frappe.utils.flt(r.amount)
			from hrms.regional.italy import slip as it

			cedolini.append({
				"employee": s.employee, "irpef": s.it_irpef_trattenuta, "add_reg": s.it_f24_add_reg, "add_com_saldo": s.it_f24_add_com_saldo,
				"add_com_acconto": s.it_f24_add_com_acconto, "lordo": s.it_lordo, "ind_mal": s.it_indennita_malattia, "ind_mat": s.it_indennita_maternita,
				"inps_lav": amounts.get(("deductions", it.INPS), 0.0),
				"inps_az": amounts.get(("employer_contributions", it.E_INPS), 0.0), "altri_az": amounts.get(("employer_contributions", it.E_ALTRI), 0.0),
			})
		profilo = azienda_doc.get("it_ccnl_profilo")
		integra = 0
		if profilo and frappe.db.exists("Italy CCNL Profile", profilo):
			p = frappe.get_cached_doc("Italy CCNL Profile", profilo)
			integra = 1 if any(frappe.utils.flt(p.get(k)) > 0 for k in ("mal_integr_carenza_pct", "mal_integr_pct_1", "mal_integr_pct_2")) else 0
		assenze = _assenze_mese(a, b)
		dipendenti = {}
		for e in frappe.get_all("Employee", fields=["name", "first_name", "last_name", "date_of_joining", "relieving_date", "it_codice_fiscale", "it_qualifica", "it_tempo_determinato",
				"it_codice_regione", "it_codice_comune", "it_mensilita", "it_part_time_tipo", "it_part_time_pct", "it_orario_settimanale", "it_tfr_31_12"]):
			dipendenti[e.name] = {
				"cf": e.it_codice_fiscale, "cognome": e.last_name, "nome": e.first_name,
				"qualifica": "operaio" if (e.it_qualifica or "").startswith("Blue") else "impiegato",
				"contratto": "determinato" if e.it_tempo_determinato else "indeterminato", "regione": e.it_codice_regione, "comune": e.it_codice_comune,
				"mensilita": int(e.it_mensilita) if e.it_mensilita else None, "orario_settimanale": e.it_orario_settimanale or 40, "tipo_retr_mal": integra,
				"assunzione": str(e.date_of_joining) if e.date_of_joining else None, "cessazione": str(e.relieving_date) if e.relieving_date else None,
				"assenze_mese": assenze.get(e.name, {}),
				"part_time_tipo": {"Horizontal": "orizzontale", "Vertical": "verticale", "Mixed": "misto"}.get(e.it_part_time_tipo or ""), "part_time_pct": e.it_part_time_pct,
				"tfr_31_12": e.it_tfr_31_12,
			}
		azienda = {
			"cf": cf_azienda(azienda_doc.tax_id), "rag_soc": azienda_doc.company_name, "matricola": azienda_doc.get("it_matricola_inps"),
			"sede": azienda_doc.get("it_sede_inps"), "cf_rappresentante": azienda_doc.get("it_cf_mittente"), "codice_contratto": azienda_doc.get("it_codice_contratto_inps"),
		}
		return anno, mese, azienda, cedolini, dipendenti

	@frappe.whitelist()
	def download(kind: str, company: str, month: str, versamento: str | None = None):
		"""kind: "f24" o "uniemens"; month: AAAA-MM; versamento: GG-MM-AAAA (solo F24)."""
		frappe.only_for(("HR Manager", "System Manager"))
		anno, mese, azienda, cedolini, dipendenti = _dati(company, month)
		if not cedolini:
			frappe.throw("Nessun cedolino confermato (Submitted) per %s nel mese %s." % (company, month))
		if not azienda["cf"]:
			frappe.throw("Manca il codice fiscale dell'azienda (campo Tax ID dell'azienda).")
		if kind == "f24":
			if not versamento:
				frappe.throw("Indica la data di versamento (GG-MM-AAAA).")
			righe, pr1 = righe_f24(cedolini, dipendenti, anno, mese)
			inps, pr2 = riga_inps(cedolini, azienda, anno, mese)
			if pr1 or pr2:
				frappe.throw("<br>".join(pr1 + pr2))
			contenuto = f24.costruisci({"cf": azienda["cf"], "denominazione": azienda["rag_soc"]}, versamento, righe, inps)
			nome, tipo = f"F24_{company}_{month}.txt".replace(" ", "_"), "text/plain"
		elif kind == "uniemens":
			if not azienda["matricola"] or not azienda["cf_rappresentante"]:
				frappe.throw("Mancano la matricola INPS e il codice fiscale del rappresentante (mittente) nei dati dell'azienda.")
			lavoratori, pr = lavoratori_uniemens(cedolini, dipendenti, azienda)
			if pr:
				frappe.throw("<br>".join(pr))
			contenuto = uniemens.costruisci(
				month, {"tipo": 1, "cf_persona": azienda["cf_rappresentante"], "rag_soc": azienda["rag_soc"], "cf": azienda["cf"], "cf_software": "02829190038"},
				{"cf": azienda["cf"], "rag_soc": azienda["rag_soc"], "matricola": azienda["matricola"], "codice_contratto": azienda["codice_contratto"]}, lavoratori,
			)
			nome, tipo = f"UniEmens_{company}_{month}.xml".replace(" ", "_"), "application/xml"
		else:
			frappe.throw("Tipo di file sconosciuto.")
		frappe.response["filename"] = nome
		frappe.response["filecontent"] = contenuto.encode("ascii" if kind == "f24" else "utf-8")
		frappe.response["type"] = "download"

	def _cedolini_periodo(company: str, a, b):
		from hrms.regional.italy import slip as it

		slips = frappe.get_all(
			"Salary Slip", filters={"company": company, "docstatus": 1, "start_date": [">=", a], "end_date": ["<=", b]},
			fields=["name", "employee", "it_imponibile_fiscale", "it_irpef_trattenuta", "it_f24_add_reg", "it_f24_add_com_saldo", "it_f24_add_com_acconto", "it_lordo", "it_giorni"],
		)
		out = []
		for s in slips:
			inps = sum(frappe.utils.flt(r.amount) for r in frappe.get_all("Salary Detail", filters={"parent": s.name, "parentfield": "deductions", "salary_component": it.INPS}, fields=["amount"]))
			out.append({"employee": s.employee, "imponibile": s.it_imponibile_fiscale, "irpef": s.it_irpef_trattenuta, "add_reg": s.it_f24_add_reg, "add_com_saldo": s.it_f24_add_com_saldo,
				"add_com_acconto": s.it_f24_add_com_acconto, "lordo": s.it_lordo, "giorni": s.it_giorni, "inps_lav": inps})
		return out

	@frappe.whitelist()
	def download_cu(company: str, year: int, data_firma: str):
		"""File della Certificazione Unica per i redditi dell'anno `year` (cedolini confermati dell'anno). data_firma: GG-MM-AAAA o AAAA-MM-GG."""
		frappe.only_for(("HR Manager", "System Manager"))
		year = int(year)
		azienda_doc = frappe.get_doc("Company", company)
		cedolini = _cedolini_periodo(company, datetime.date(year, 1, 1), datetime.date(year, 12, 31))
		if not cedolini:
			frappe.throw("Nessun cedolino confermato (Submitted) per %s nel %s." % (company, year))
		cf = cf_azienda(azienda_doc.tax_id)
		if not cf:
			frappe.throw("Manca il codice fiscale dell'azienda (campo Tax ID dell'azienda).")
		dipendenti = {}
		for e in frappe.get_all("Employee", fields=["name", "first_name", "last_name", "gender", "date_of_birth", "date_of_joining", "relieving_date", "it_codice_fiscale", "it_tempo_determinato",
				"it_comune_nascita", "it_provincia_nascita"]):
			dipendenti[e.name] = {
				"cf": e.it_codice_fiscale, "cognome": e.last_name, "nome": e.first_name, "sesso": {"Male": "M", "Female": "F"}.get(e.gender or ""), "nascita": str(e.date_of_birth) if e.date_of_birth else None,
				"comune_nascita": e.it_comune_nascita, "provincia_nascita": e.it_provincia_nascita, "assunzione": str(e.date_of_joining) if e.date_of_joining else None,
				"cessazione": str(e.relieving_date) if e.relieving_date else None, "contratto": "determinato" if e.it_tempo_determinato else "indeterminato",
				"matricola_inps": azienda_doc.get("it_matricola_inps"),
			}
		percipienti, pr = percipienti_cu(cedolini, dipendenti, year)
		if pr:
			frappe.throw("<br>".join(pr))
		firma = data_firma[6:10] + "-" + data_firma[3:5] + "-" + data_firma[0:2] if re.fullmatch(r"\d{2}-\d{2}-\d{4}", data_firma) else data_firma
		sostituto = {
			"cf": cf, "denominazione": azienda_doc.company_name, "comune": azienda_doc.get("it_comune_sede"), "provincia": azienda_doc.get("it_provincia_sede"),
			"email": azienda_doc.get("email"), "telefono": azienda_doc.get("phone_no"), "cf_rappresentante": azienda_doc.get("it_cf_mittente"), "codice_carica": 1,
			"cf_software": "02829190038",
		}
		contenuto = cu.costruisci(year + 1, sostituto, percipienti, firma)
		frappe.response["filename"] = f"CU{year + 1}_{company}.txt".replace(" ", "_")
		frappe.response["filecontent"] = contenuto.encode("ascii", "replace")
		frappe.response["type"] = "download"

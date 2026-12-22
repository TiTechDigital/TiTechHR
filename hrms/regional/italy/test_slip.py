"""Prova del collegamento tra busta paga e motore, con un finto Frappe (senza sito):
pytest hrms/regional/italy/test_slip.py (copiare engine.py, slip.py e questo file in una cartella con una cartella `hrms/regional/italy`)."""

import datetime
import importlib.util
import pathlib
import sys
import types

HERE = pathlib.Path(__file__).parent


LEAVES = []  # richieste di assenza approvate: [(from_date, to_date), ...] per il tipo interrogato


class Doc(dict):
	__getattr__ = dict.get

	def get(self, k, d=None):
		return dict.get(self, k, d)


_pspec = importlib.util.spec_from_file_location("ccnl_profiles", pathlib.Path(__file__).with_name("ccnl_profiles.py"))
_pm = importlib.util.module_from_spec(_pspec)
_pspec.loader.exec_module(_pm)
PROFILI = dict(_pm.SEEDS)  # nome profilo -> valori (come i record di Italy CCNL Profile)


def load(settings, employee, company_values, history, ):
	"""Carica slip.py con un finto `frappe`."""
	fr = types.ModuleType("frappe")
	fr.get_cached_doc = lambda dt, name=None: (
		types.SimpleNamespace(meta=types.SimpleNamespace(fields=[types.SimpleNamespace(fieldname=k, fieldtype=t) for k, t in settings["fields"]]), get=lambda k: settings["values"].get(k))
		if dt == "Italy Payroll Settings" else (Doc(PROFILI[name]) if dt == "Italy CCNL Profile" else employee)
	)
	fr.get_meta = lambda dt: types.SimpleNamespace(has_field=lambda f: f in company_values or not company_values.get("__senza_campi__"))
	fr.db = types.SimpleNamespace(
		sql=lambda q, args=None: (list(LEAVES) if "Leave Application" in q else [history(q, args)]),
		get_value=lambda dt, name, fields, as_dict=False: company_values,
		exists=lambda dt, name=None: bool(dt == "Italy CCNL Profile" and name in PROFILI),
	)
	fu = types.ModuleType("frappe.utils")
	fu.cint = lambda v: int(v or 0)
	fu.flt = lambda v, precision=None: round(float(v or 0), precision) if precision is not None else float(v or 0)
	fu.getdate = lambda v: v if isinstance(v, datetime.date) else datetime.date.fromisoformat(str(v))
	fu.date_diff = lambda a, b: (fu.getdate(a) - fu.getdate(b)).days
	fu.get_last_day = lambda d: (d.replace(day=28) + datetime.timedelta(days=4)).replace(day=1) - datetime.timedelta(days=1)
	fr.utils = fu
	sys.modules["frappe"], sys.modules["frappe.utils"] = fr, fu
	pkg = types.ModuleType("hrms"); sub = types.ModuleType("hrms.regional"); it = types.ModuleType("hrms.regional.italy")
	sys.modules.update({"hrms": pkg, "hrms.regional": sub, "hrms.regional.italy": it})
	espec = importlib.util.spec_from_file_location("hrms.regional.italy.engine", HERE / "engine.py")
	eng = importlib.util.module_from_spec(espec); sys.modules["hrms.regional.italy.engine"] = eng; espec.loader.exec_module(eng); it.engine = eng
	sspec = importlib.util.spec_from_file_location("hrms.regional.italy.slip", HERE / "slip.py")
	sl = importlib.util.module_from_spec(sspec); sspec.loader.exec_module(sl)
	return sl


SETTINGS_VALUES = dict(
	irpef_limit_1=28000, irpef_rate_1=23, irpef_limit_2=50000, irpef_rate_2=33, irpef_rate_3=43,
	det_limit_1=15000, det_limit_2=28000, det_limit_3=50000, det_max=1955, det_min=690, det_min_tempo_det=1380,
	det_base=1910, det_extra=1190, det_bonus_amount=65, det_bonus_from=25000, det_bonus_to=35000,
	cuneo_bonus_limit_1=8500, cuneo_bonus_rate_1=7.1, cuneo_bonus_limit_2=15000, cuneo_bonus_rate_2=5.3,
	cuneo_bonus_limit_3=20000, cuneo_bonus_rate_3=4.8, cuneo_detr_from=20000, cuneo_detr_full_to=32000, cuneo_detr_to=40000, cuneo_detr_amount=1000,
	inps_employee_rate=9.19, inps_employee_extra=0, inps_employer_rate=23.81, employer_other_rate=0, inail_rate=0, inps_ceiling=122295,
	tfr_divisor=13.5, tfr_fund_contribution=0.5, inps_extra_threshold=56224, inps_extra_rate=1,
	ti_enabled=0, ti_margin=75, ti_amount=1200, ti_limit_1=15000, ti_limit_2=28000, fam_enabled=0, acconto_comunale_enabled=0, acconto_comunale_pct=30,
)
FIELDS = [(k, "Check" if k.endswith("_enabled") else "Float") for k in SETTINGS_VALUES]


class Slip(Doc):
	def get_amount_based_on_payment_days(self, row):
		return (row.amount, row.amount)

	def set(self, table, rows):
		self[table] = rows

	def append(self, table):
		d = Doc()
		self.setdefault(table, []).append(d)
		return d


def slip(month, rows, relieving=None):
	start = datetime.date(2026, month, 1)
	end = (start.replace(day=28) + datetime.timedelta(days=4)).replace(day=1) - datetime.timedelta(days=1)
	earnings = [Doc(salary_component=c, amount=a, do_not_include_in_total=0) for c, a in rows]
	return Slip(employee="E1", name="S", start_date=start, end_date=end, joining_date=None, relieving_date=relieving,
		earnings=earnings, company="Cliente srl")


def mk(settings_extra=None, employee_extra=None, company_values=None, history=None):
	vals = dict(SETTINGS_VALUES, **(settings_extra or {}))
	emp = Doc(**{"date_of_joining": "2020-01-01", "it_mensilita": "13", **(employee_extra or {})})
	hist = history or (lambda q, a: (0, 0, 0, 0, 0, 0, 0))
	return load({"fields": [(k, "Check" if k.endswith("_enabled") else "Float") for k in vals], "values": vals}, emp, company_values or {}, hist)


def test_parametri_per_cliente_sovrascrivono_quelli_generali():
	sl = mk(company_values={"it_inail_rate": 0.8, "it_altri_contributi_rate": None, "it_inps_azienda_rate": 24.5})
	p = sl.params_for_company("Cliente srl")
	assert p["inail_rate"] == 0.8 and p["inps_employer_rate"] == 24.5
	assert p["employer_other_rate"] == 0  # campo vuoto: resta quello generale


def test_campo_azienda_vuoto_salvato_come_zero_non_azzera_i_contributi():
	# MariaDB salva i campi numerici vuoti come 0: prima l'aliquota INPS dell'azienda e il divisore diventavano zero
	sl = mk(company_values={"it_inps_azienda_rate": 0.0, "it_altri_contributi_rate": 0.0, "it_inail_rate": 0.0, "it_divisore_orario": 0.0, "it_magg_straordinario": 0.0})
	p = sl.params_for_company("Cliente srl")
	assert p["inps_employer_rate"] == 23.81
	generali = mk(company_values={"__senza_campi__": True}).params_for_company("Cliente srl")
	assert p == generali


def test_maggiorazione_vuota_salvata_come_zero_da_un_avviso():
	# un profilo CCNL senza la maggiorazione festiva la tiene come 0 nel database: le ore non si pagano in silenzio senza maggiorazione
	sl = mk(settings_extra={"overtime_divisor": 173, "overtime_surcharge_pct": 25, "overtime_pct_festivo": 0.0})
	s = slip_con(sl, 3, [("Retribuzione base", 1730)], it_ore_festivo=4)
	avvisi = sl._prepare_variable_rows(s, sl.params_for_company("Cliente srl"))["avvisi"]
	assert any("manca la maggiorazione per le ore festivo" in a for a in avvisi)


def test_senza_campi_azienda_nel_database_si_usano_i_valori_generali():
	sl = mk(company_values={"__senza_campi__": True})
	p = sl.params_for_company("Cliente srl")
	assert p["inail_rate"] == 0 and p["inps_employer_rate"] == 23.81


def test_cedolino_mensile_con_straordinario_ed_esente():
	sl = mk()
	s = slip(3, [("Retribuzione base", 2000), ("Straordinario", 300), ("Trasferta esente", 100)])
	c = sl.calcola(s)
	assert c["lordo"] == 2300  # ordinario + straordinario; l'esente è fuori
	assert c["esente"] == 100
	assert c["c13"] == 0
	base = sl.calcola(slip(3, [("Retribuzione base", 2000)]))
	assert c["irpef"] > base["irpef"] and c["netto"] > base["netto"]


def test_tredicesima_a_dicembre_non_include_straordinario():
	sl = mk()
	c = sl.calcola(slip(12, [("Retribuzione base", 2000), ("Straordinario", 300)]))
	assert abs(c["c13"] - 2000) < 0.01  # 12/12 dell'ordinario, senza i 300 di straordinario
	assert abs(c["lordo"] - (2000 + 300 + 2000)) < 0.01


def test_dati_di_inizio_anno_usati_per_quota_inps_e_conguaglio():
	# lordo cumulato già alto: a dicembre scatta la quota aggiuntiva INPS
	hist = lambda q, a: (60000.0, 9000.0, 335.0, 70000.0, 0.0, 0.0, 0.0) if "it_lordo" in q and "start_date<%s" in q.replace(" ", "") or "it_lordo" in q else (0, 0)
	sl = mk(history=hist)
	c = sl.calcola(slip(12, [("Retribuzione base", 5000)]))
	assert c["inps_quota_aggiuntiva"] > 0
	assert c["conguaglio"] is True


def test_familiari_e_addizionali_dal_dipendente():
	sl = mk(
		settings_extra={"fam_enabled": 1, "acconto_comunale_enabled": 1},
		employee_extra={"it_coniuge_a_carico": 1, "it_figli_21_a_carico": 1, "it_addizionale_regionale_pct": 1.73, "it_addizionale_comunale_pct": 0.8},
		history=lambda q, a: (20000.0,) if "it_imponibile_fiscale" in q and "sum(it_giorni)" not in q and "it_lordo" not in q and "it_addizionali_anno" not in q else (0, 0, 0, 0, 0, 0, 0),
	)
	c = sl.calcola(slip(4, [("Retribuzione base", 2000)]))
	assert c["acconto_comunale"] > 0
	senza = mk(employee_extra={"it_addizionale_regionale_pct": 1.73, "it_addizionale_comunale_pct": 0.8}).calcola(slip(4, [("Retribuzione base", 2000)]))
	assert c["irpef"] < senza["irpef"]  # detrazioni per familiari


# ---- righe variabili: straordinari, trasferte, assenze ------------------------------------------------

def slip_con(sl, month, rows, **campi):
	s = slip(month, rows)
	s.update(campi)
	return s


COMPANY_OT = {"it_divisore_orario": 173, "it_magg_straordinario": 25}
EXTRA = dict(overtime_divisor=0, overtime_surcharge_pct=0, trasf_italia=46.48, trasf_estero=77.47, ass_divisore=30,
	mal_carenza_giorni=3, mal_pct_1=50, mal_fine_fascia_1=20, mal_pct_2=66.66, mal_max_giorni=180, mal_integr_carenza_pct=0,
	mal_integr_pct_1=0, mal_integr_pct_2=0, mat_pct=80, mat_integr_pct=0, inf_giorni_datore=4, inf_pct_datore=60, inf_pct_1=60,
	inf_fine_fascia_1=90, inf_pct_2=75, inf_integr_pct=0)


def importi(s, table="earnings"):
	return {d.salary_component: d.amount for d in s.get(table)}


def test_straordinario_calcolato_dalle_ore_se_l_azienda_ha_divisore_e_maggiorazione():
	sl = mk(settings_extra=EXTRA, company_values=COMPANY_OT)
	s = slip_con(sl, 3, [("Retribuzione base", 1730)], it_ore_straordinario=10)
	p = sl.params_for_company("Cliente srl")
	sl._prepare_variable_rows(s, p)
	assert abs(importi(s)["Straordinario"] - 1730 / 173 * 10 * 1.25) < 0.01


def test_straordinario_non_inventa_divisore_se_manca():
	sl = mk(settings_extra=EXTRA)
	s = slip_con(sl, 3, [("Retribuzione base", 1730)], it_ore_straordinario=10)
	r = sl._prepare_variable_rows(s, sl.params_for_company("Cliente srl"))
	assert "Straordinario" not in importi(s)
	assert r["avvisi"]


def test_trasferta_divide_esente_e_imponibile():
	sl = mk(settings_extra=EXTRA)
	s = slip_con(sl, 3, [("Retribuzione base", 2000)], it_trasferta_importo=200, it_giorni_trasferta_italia=4)
	sl._prepare_variable_rows(s, sl.params_for_company("Cliente srl"))
	r = importi(s)
	assert abs(r["Trasferta esente"] - 185.92) < 0.01 and abs(r["Trasferta (parte imponibile)"] - 14.08) < 0.01
	c = sl.calcola(s, sl.params_for_company("Cliente srl"), {"trattenuta": 0.0, "avvisi": []})
	assert abs(c["esente"] - 185.92) < 0.01
	assert abs(c["lordo"] - 2014.08) < 0.01  # l'eccedenza imponibile entra nel lordo, l'esente no


def test_malattia_toglie_la_retribuzione_e_aggiunge_l_indennita_senza_inps():
	sl = mk(settings_extra=EXTRA)
	p = sl.params_for_company("Cliente srl")
	s = slip_con(sl, 3, [("Retribuzione base", 3000)], it_giorni_malattia=5)
	v = sl._prepare_variable_rows(s, p)
	assert abs(v["trattenuta"] - 500) < 0.01  # 5 giorni x 3000/30 (senza ratei: è quello che l'azienda non paga)
	# l'INPS calcola sulla RMGG = 3000 x 13/12 / 30 = 108,33: 2 giorni al 50 % (3 di carenza)
	assert abs(importi(s)["Indennità INPS/INAIL anticipata"] - 2 * 108.3333 * 0.5) < 0.01
	c = sl.calcola(s, p, v)
	assert abs(c["lordo"] - 2500) < 0.01
	assert abs(c["inps_lavoratore"] - 2500 * 0.0919) < 0.02
	assert abs(c["indennita"] - 108.33) < 0.01


def test_integrazione_aziendale_rientra_nella_retribuzione_ordinaria():
	sl = mk(settings_extra=dict(EXTRA, mal_integr_carenza_pct=100, mal_integr_pct_1=100))
	p = sl.params_for_company("Cliente srl")
	s = slip_con(sl, 3, [("Retribuzione base", 3000)], it_giorni_malattia=5)
	v = sl._prepare_variable_rows(s, p)
	c = sl.calcola(s, p, v)
	assert abs(importi(s)["Integrazione assenze a carico azienda"] - (3 * 108.3333 + 2 * 54.1667)) < 0.02
	assert abs(c["lordo"] - (3000 - 500 + 433.33)) < 0.02


def test_giorni_di_malattia_dalle_richieste_approvate_con_giorni_precedenti_dello_stesso_evento():
	sl = mk(settings_extra=EXTRA)
	p = sl.params_for_company("Cliente srl")
	LEAVES[:] = [(datetime.date(2026, 2, 25), datetime.date(2026, 3, 2)), (datetime.date(2026, 3, 3), datetime.date(2026, 3, 8))]
	try:
		s = slip_con(sl, 3, [("Retribuzione base", 3000)])
		sl._prepare_variable_rows(s, p)
	finally:
		LEAVES[:] = []
	# marzo: dal 1 all'8 = 8 giorni di calendario; già trascorsi nello stesso evento: 25-28 febbraio = 4 giorni
	assert s.get("it_giorni_malattia") == 8 and s.get("it_giorni_malattia_prec") == 4


def test_giorni_scritti_a_mano_hanno_la_precedenza_sulle_richieste():
	sl = mk(settings_extra=EXTRA)
	LEAVES[:] = [(datetime.date(2026, 3, 1), datetime.date(2026, 3, 8))]
	try:
		s = slip_con(sl, 3, [("Retribuzione base", 3000)], it_giorni_malattia=2)
		sl._prepare_variable_rows(s, sl.params_for_company("Cliente srl"))
	finally:
		LEAVES[:] = []
	assert s.get("it_giorni_malattia") == 2


def test_operai_rmgg_con_i_giorni_feriali_del_mese_precedente():
	# marzo 2026, evento dal 1 marzo: il mese prima è febbraio 2026 (28 giorni, 4 domeniche = 24 feriali)
	sl = mk(settings_extra=EXTRA, employee_extra={"it_qualifica": "Blue-collar worker (operaio)"})
	s = slip_con(sl, 3, [("Retribuzione base", 3000)], it_giorni_malattia=5)
	v = sl._prepare_variable_rows(s, sl.params_for_company("Cliente srl"))
	assert abs(v["trattenuta"] - 500) < 0.01
	assert abs(importi(s)["Indennità INPS/INAIL anticipata"] - 2 * (3000 * 13 / 12 / 24) * 0.5) < 0.01 and not v["avvisi"]


def test_tempo_determinato_limite_giorni_malattia_minimo_30():
	sl = mk(settings_extra=EXTRA, employee_extra={"it_tempo_determinato": 1, "date_of_joining": "2026-02-20"})
	s = slip_con(sl, 3, [("Retribuzione base", 3000)], it_giorni_malattia=40, it_giorni_malattia_prec=0)
	sl._prepare_variable_rows(s, sl.params_for_company("Cliente srl"))
	# assunto da pochi giorni: limite minimo 30 giorni indennizzabili (3 di carenza + 17 al 50 % + 10 al 66,66 %)
	atteso = (17 * 0.5 + 10 * 0.6666) * 3000 * 13 / 12 / 30
	assert abs(importi(s)["Indennità INPS/INAIL anticipata"] - atteso) < 0.05


def test_imponibile_dell_anno_scorso_dalla_cu_se_mancano_i_cedolini():
	sl = mk(settings_extra={"acconto_comunale_enabled": 1}, employee_extra={"it_addizionale_regionale_pct": 1.73, "it_addizionale_comunale_pct": 0.8,
		"it_imponibile_anno_prec": 20000.0})
	c = sl.calcola(slip(4, [("Retribuzione base", 2000)]))
	assert abs(c["acconto_comunale"] - 0.30 * 20000 * 0.008 / 9) < 0.01


def test_profilo_ccnl_suggerito_solo_se_l_azienda_non_ha_i_suoi_valori():
	sl = mk(settings_extra=EXTRA, company_values={"it_ccnl_profilo": "Terziario Confcommercio (40 ore settimanali)"})
	p = sl.params_for_company("Cliente srl")
	assert p["overtime_divisor"] == 168 and p["overtime_surcharge_pct"] == 15 and p["_profilo_ccnl"]
	s = slip_con(sl, 3, [("Retribuzione base", 1680)], it_ore_straordinario=10)
	v = sl._prepare_variable_rows(s, p)
	assert abs(importi(s)["Straordinario"] - 1680 / 168 * 10 * 1.15) < 0.01 and v["avvisi"]
	proprio = mk(settings_extra=EXTRA, company_values={"it_ccnl_profilo": "Terziario Confcommercio (40 ore settimanali)", "it_divisore_orario": 173, "it_magg_straordinario": 25})
	p2 = proprio.params_for_company("Cliente srl")
	assert p2["overtime_divisor"] == 173 and p2["overtime_surcharge_pct"] == 25


def test_terziario_integrazione_malattia_sul_netto_e_limite_degli_eventi():
	sl = mk(settings_extra=EXTRA, company_values={"it_ccnl_profilo": "Terziario Confcommercio (40 ore settimanali)"})
	p = sl.params_for_company("Cliente srl")
	assert p["integr_netta"] == 1 and p["mal_carenza_eventi_max"] == 4 and p["mal_integr_pct_1"] == 75
	# 3 giorni di carenza, 1° evento: l'azienda garantisce il 100 % del netto con la sola sua retribuzione (nessuna indennità INPS)
	s = slip_con(sl, 3, [("Retribuzione base", 3000)], it_giorni_malattia=3, it_malattia_evento_n=1)
	v = sl._prepare_variable_rows(s, p)
	rm = 3000 * 13 / 12 / 30
	assert abs(importi(s)["Integrazione assenze a carico azienda"] - 3 * rm) < 0.05
	# dal 5° evento dell'anno l'integrazione dei primi tre giorni non c'è più
	s5 = slip_con(sl, 3, [("Retribuzione base", 3000)], it_giorni_malattia=3, it_malattia_evento_n=5)
	sl._prepare_variable_rows(s5, p)
	assert "Integrazione assenze a carico azienda" not in importi(s5)
	# 3° evento: 66 % del netto
	s3 = slip_con(sl, 3, [("Retribuzione base", 3000)], it_giorni_malattia=3, it_malattia_evento_n=3)
	sl._prepare_variable_rows(s3, p)
	assert abs(importi(s3)["Integrazione assenze a carico azienda"] - 3 * rm * 0.66) < 0.05


def test_terziario_integrazione_dopo_il_quarto_giorno_considera_l_indennita_tassata():
	sl = mk(settings_extra=EXTRA, company_values={"it_ccnl_profilo": "Terziario Confcommercio (40 ore settimanali)"})
	p = sl.params_for_company("Cliente srl")
	s = slip_con(sl, 3, [("Retribuzione base", 3000)], it_giorni_malattia=10, it_giorni_malattia_prec=3, it_malattia_evento_n=1)
	sl._prepare_variable_rows(s, p)
	rm = 3000 * 13 / 12 / 30
	ente = importi(s)["Indennità INPS/INAIL anticipata"]
	integ = importi(s)["Integrazione assenze a carico azienda"]
	assert abs(ente - 10 * 0.5 * rm) < 0.05
	# al 75 % del netto: l'integrazione è positiva e minore della differenza lorda (le imposte pesano sull'indennità)
	assert 0 < integ < 10 * (0.75 - 0.5) * rm * 1.6


def test_straordinario_a_scaglioni_dal_profilo_terziario():
	sl = mk(settings_extra=EXTRA, company_values={"it_ccnl_profilo": "Terziario Confcommercio (40 ore settimanali)"})
	p = sl.params_for_company("Cliente srl")
	s = slip_con(sl, 3, [("Retribuzione base", 1680)], it_ore_straordinario=5, it_ore_straordinario_oltre=2, it_ore_festivo=4, it_ore_notturno=1)
	v = sl._prepare_variable_rows(s, p)
	atteso = 10 * (5 * 1.15 + 2 * 1.20 + 4 * 1.30 + 1 * 1.50)
	assert abs(importi(s)["Straordinario"] - atteso) < 0.01


def test_straordinario_senza_maggiorazione_del_profilo_non_viene_pagato_e_avvisa():
	sl = mk(settings_extra=EXTRA, company_values={"it_ccnl_profilo": "Metalmeccanica industria (Federmeccanica)"})
	p = sl.params_for_company("Cliente srl")
	s = slip_con(sl, 3, [("Retribuzione base", 1730)], it_ore_straordinario=4, it_ore_festivo=3)
	v = sl._prepare_variable_rows(s, p)
	assert abs(importi(s)["Straordinario"] - 1730 / 173 * 4 * 1.25) < 0.01
	assert any("festivo" in a for a in v["avvisi"])


def test_operaio_part_time_verticale_usa_26():
	sl = mk(settings_extra=EXTRA, employee_extra={"it_qualifica": "Blue-collar worker (operaio)", "it_part_time_verticale": 1})
	s = slip_con(sl, 3, [("Retribuzione base", 3000)], it_giorni_malattia=5)
	sl._prepare_variable_rows(s, sl.params_for_company("Cliente srl"))
	assert abs(importi(s)["Indennità INPS/INAIL anticipata"] - 2 * (3000 * 13 / 12 / 26) * 0.5) < 0.01

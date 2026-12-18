"""Test del motore paghe italiano (senza Frappe): pytest hrms/regional/italy/test_engine.py"""

import importlib.util
import pathlib

spec = importlib.util.spec_from_file_location("engine", pathlib.Path(__file__).with_name("engine.py"))
e = importlib.util.module_from_spec(spec)
spec.loader.exec_module(e)

P = dict(
	irpef_limit_1=28000, irpef_rate_1=23, irpef_limit_2=50000, irpef_rate_2=33, irpef_rate_3=43,
	det_limit_1=15000, det_limit_2=28000, det_limit_3=50000, det_max=1955, det_min=690, det_min_tempo_det=1380,
	det_base=1910, det_extra=1190, det_bonus_amount=65, det_bonus_from=25000, det_bonus_to=35000,
	cuneo_bonus_limit_1=8500, cuneo_bonus_rate_1=7.1, cuneo_bonus_limit_2=15000, cuneo_bonus_rate_2=5.3,
	cuneo_bonus_limit_3=20000, cuneo_bonus_rate_3=4.8,
	cuneo_detr_from=20000, cuneo_detr_full_to=32000, cuneo_detr_to=40000, cuneo_detr_amount=1000,
	inps_employee_rate=9.19, inps_employee_extra=0, inps_employer_rate=23.81, employer_other_rate=0, inail_rate=0,
	inps_ceiling=122295, tfr_divisor=13.5, tfr_fund_contribution=0.5,
)


def near(a, b, tol=0.01):
	assert abs(a - b) <= tol, (a, b)


def test_irpef_scaglioni():
	near(e.irpef_lorda(0, P), 0)
	near(e.irpef_lorda(28000, P), 6440)
	near(e.irpef_lorda(30000, P), 6440 + 2000 * 0.33)
	near(e.irpef_lorda(60000, P), 6440 + 22000 * 0.33 + 10000 * 0.43)


def test_detrazione_lavoro_dipendente():
	near(e.detrazione_lavoro_dipendente(10000, P), 1955)
	near(e.detrazione_lavoro_dipendente(15000, P), 1955)
	near(e.detrazione_lavoro_dipendente(10000, P, tempo_determinato=True), 1955)
	near(e.detrazione_lavoro_dipendente(28000, P), 1910 + 65)
	near(e.detrazione_lavoro_dipendente(40000, P), 1910 * 10000 / 22000)
	near(e.detrazione_lavoro_dipendente(50000, P), 0)
	near(e.detrazione_lavoro_dipendente(60000, P), 0)


def test_detrazione_salto_a_15000_come_da_legge():
	# art. 13 TUIR: fino a 15.000 € vale 1.955; subito sopra 1.910 + 1.190 x (28.000 - R)/13.000, cioè circa 3.100 (circ. AdE 4/E 2025)
	near(e.detrazione_lavoro_dipendente(15000.0, P), 1955)
	near(e.detrazione_lavoro_dipendente(15000.01, P), 3100, 0.1)
	near(e.detrazione_lavoro_dipendente(28000.0, P), 1910 + 65)
	near(e.detrazione_lavoro_dipendente(20000.0, P), 1910 + 1190 * 8 / 13)


def test_cuneo():
	near(e.percentuale_bonus_cuneo(8000, P), 0.071)
	near(e.percentuale_bonus_cuneo(12000, P), 0.053)
	near(e.percentuale_bonus_cuneo(19000, P), 0.048)
	near(e.percentuale_bonus_cuneo(21000, P), 0)
	near(e.ulteriore_detrazione_cuneo(20000, P), 0)
	near(e.ulteriore_detrazione_cuneo(28000, P), 1000)
	near(e.ulteriore_detrazione_cuneo(36000, P), 500)
	near(e.ulteriore_detrazione_cuneo(40000, P), 0)


def test_mese_ordinario():
	r = e.calcola_mese(P, 2500, 30)
	near(r["inps_lavoratore"], 2500 * 0.0919)
	near(r["imponibile_fiscale"], 2500 - 229.75)
	assert 0 < r["irpef"] < r["imponibile_fiscale"]
	near(r["netto"], r["lordo"] - r["inps_lavoratore"] - r["irpef"] + r["bonus_cuneo"])
	near(r["tfr"], 2500 / 13.5 * 0.995)
	near(r["inps_azienda"], 2500 * 0.2381)


def test_bonus_cuneo_redditi_bassi():
	r = e.calcola_mese(P, 1000, 30)  # circa 12.000 annui
	assert r["bonus_cuneo"] > 0
	assert e.calcola_mese(P, 3000, 30)["bonus_cuneo"] == 0


def test_conguaglio_riallinea_a_imposta_annua():
	"""Dodici mesi uguali: la somma delle ritenute con conguaglio a dicembre = imposta annua effettiva."""
	lordo, ytd_imp, ytd_irpef, ytd_g = 2500.0, 0.0, 0.0, 0.0
	for m, giorni in zip(range(1, 13), [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]):
		r = e.calcola_mese(P, lordo, giorni, ytd_imponibile=ytd_imp, ytd_irpef=ytd_irpef, ytd_giorni=ytd_g,
			conguaglio=(m == 12), mese=m)
		ytd_imp += r["imponibile_fiscale"]; ytd_irpef += r["irpef"]; ytd_g += giorni
	atteso = e.imposta_annua_effettiva(ytd_imp, 365, P)
	near(ytd_irpef, atteso, 0.05)


def test_tredicesima_tassata_ad_aliquota_marginale():
	r = e.calcola_mese(P, 5000, 31, extra_lordo=2500)
	senza = e.calcola_mese(P, 2500, 31)
	assert r["irpef"] > senza["irpef"]


def test_addizionali_rate():
	r = e.calcola_mese(P, 2500, 31, addizionali_saldo_precedente=550, mese=3)
	near(r["rata_addizionali"], 50)
	assert e.calcola_mese(P, 2500, 31, addizionali_saldo_precedente=550, mese=12)["rata_addizionali"] == 0
	dic = e.calcola_mese(P, 2500, 31, ytd_imponibile=25000, addizionali_pct=2.0, conguaglio=True, mese=12)
	near(dic["addizionali_anno"], (25000 + dic["imponibile_fiscale"]) * 0.02)


# ---- novità: quota INPS aggiuntiva, familiari, trattamento integrativo, acconto comunale, esenti -------------

P_NEW = dict(P, inps_extra_threshold=56224, inps_extra_rate=1, ti_enabled=1, ti_amount=1200, ti_limit_1=15000, ti_limit_2=28000, ti_margin=75,
	fam_enabled=1, acconto_comunale_enabled=1, acconto_comunale_pct=30)


def anno(p, ral, mensilita=13, **kw):
	"""Simula 12 cedolini (13ª a dicembre) e restituisce le righe e i totali."""
	g, gd = ral / mensilita, 365 / 12
	ytd = dict(l=0.0, i=0.0, p=0.0, d=0.0, t=0.0, a=0.0)
	rows = []
	for m in range(1, 13):
		dec = m == 12
		r = e.calcola_mese(
			p, lordo=g * (2 if dec and mensilita >= 13 else 1), giorni=gd, extra_lordo=g if dec and mensilita >= 13 else 0.0,
			ytd_imponibile=ytd["i"], ytd_irpef=ytd["p"], ytd_giorni=ytd["d"], conguaglio=dec, mese=m,
			ytd_lordo=ytd["l"], ytd_ti=ytd["t"], ytd_acconto=ytd["a"], **kw)
		ytd["l"] += r["lordo"]; ytd["i"] += r["imponibile_fiscale"]; ytd["p"] += r["irpef"]; ytd["d"] += gd
		ytd["t"] += r["trattamento_integrativo"]; ytd["a"] += r["acconto_comunale"]
		rows.append(r)
	tot = {k: round(sum(r[k] for r in rows), 2) for k in ("lordo", "inps_lavoratore", "inps_quota_aggiuntiva", "imponibile_fiscale", "irpef",
		"bonus_cuneo", "trattamento_integrativo", "acconto_comunale", "netto")}
	return rows, tot


def test_quota_inps_aggiuntiva_zero_sotto_soglia():
	assert e.quota_inps_aggiuntiva(P_NEW, 0, 0, 3000, 365 / 12) == 0
	_, tot = anno(P_NEW, 50000)
	assert tot["inps_quota_aggiuntiva"] == 0


def test_quota_inps_aggiuntiva_totale_annuo():
	for ral in (60000, 90000):
		_, tot = anno(P_NEW, ral)
		attesa = (tot["lordo"] - 56224) * 0.01
		near(tot["inps_quota_aggiuntiva"], attesa, 0.05)
	# disattivabile: aliquota 0 → nessuna quota
	_, tot0 = anno(dict(P_NEW, inps_extra_rate=0), 90000)
	assert tot0["inps_quota_aggiuntiva"] == 0


def test_quota_inps_aggiuntiva_aumenta_inps_e_riduce_imponibile():
	_, base = anno(dict(P_NEW, inps_extra_rate=0), 90000)
	_, con = anno(P_NEW, 90000)
	near(con["inps_lavoratore"] - base["inps_lavoratore"], con["inps_quota_aggiuntiva"], 0.05)
	near(base["imponibile_fiscale"] - con["imponibile_fiscale"], con["inps_quota_aggiuntiva"], 0.05)


def test_irpef_annua_trattenuta_uguale_a_quella_effettiva_con_tutte_le_novita():
	for ral in (14000, 22000, 38000, 60000, 90000):
		_, tot = anno(P_NEW, ral, famiglia={"coniuge": True, "figli_21": 1, "altri": 0})
		fam = lambda R: e.detrazioni_familiari(R, P_NEW, coniuge=True, figli_21=1)
		attesa = e.imposta_annua_effettiva(tot["imponibile_fiscale"], 365, P_NEW, famiglia={"coniuge": True, "figli_21": 1, "altri": 0})
		near(tot["irpef"], attesa, 0.05)


def test_detrazioni_familiari():
	near(e.detrazioni_familiari(10000, P_NEW, coniuge=True), 800 - 110 * 10000 / 15000)
	near(e.detrazioni_familiari(20000, P_NEW, coniuge=True), 690)
	near(e.detrazioni_familiari(30000, P_NEW, coniuge=True), 710)  # fascia 29.200-34.700: +20
	near(e.detrazioni_familiari(34900, P_NEW, coniuge=True), 720)  # fascia 34.700-35.000: +30
	near(e.detrazioni_familiari(60000, P_NEW, coniuge=True), 345)
	near(e.detrazioni_familiari(90000, P_NEW, coniuge=True), 0)
	# figli: la soglia di 95.000 € sale di 15.000 € per ogni figlio dopo il primo (nel numeratore e nel denominatore)
	near(e.detrazioni_familiari(30000, P_NEW, figli_21=1), 950 * 65000 / 95000)
	near(e.detrazioni_familiari(30000, P_NEW, figli_21=2), 2 * 950 * (110000 - 30000) / 110000)
	# figli totali (anche sotto i 21 anni) contano per la soglia
	near(e.detrazioni_familiari(30000, P_NEW, figli_21=1, figli_totali=3), 950 * (125000 - 30000) / 125000)
	# quota spettante al genitore: 50 % di legge
	near(e.detrazioni_familiari(30000, P_NEW, figli_21=1, quota_figli=50), 950 * 65000 / 95000 / 2)
	near(e.detrazioni_familiari(40000, P_NEW, altri=2, quota_altri=50), 750 * 40000 / 80000)
	near(e.detrazioni_familiari(40000, P_NEW, altri=1), 750 * 40000 / 80000)
	# spente: nessuna detrazione
	assert e.detrazioni_familiari(20000, dict(P_NEW, fam_enabled=0), coniuge=True, figli_21=2, altri=1) == 0


def test_detrazioni_familiari_riducono_irpef():
	_, senza = anno(P_NEW, 30000)
	_, con = anno(P_NEW, 30000, famiglia={"coniuge": True, "figli_21": 0, "altri": 0})
	assert con["irpef"] < senza["irpef"]


def test_trattamento_integrativo():
	R = 12000
	lorda = e.irpef_lorda(R, P_NEW)
	near(e.trattamento_integrativo_annuo(R, lorda, e.detrazione_lavoro_dipendente(R, P_NEW), 0, P_NEW), 1200)
	# incapiente: l'imposta lorda non supera la detrazione
	assert e.trattamento_integrativo_annuo(8000, e.irpef_lorda(8000, P_NEW), e.detrazione_lavoro_dipendente(8000, P_NEW), 0, P_NEW) == 0
	# 15.000-28.000: solo se le altre detrazioni superano l'imposta lorda, per la differenza (max 1.200)
	R = 20000
	lorda, det = e.irpef_lorda(R, P_NEW), e.detrazione_lavoro_dipendente(R, P_NEW)
	assert e.trattamento_integrativo_annuo(R, lorda, det, 0, P_NEW) == 0
	near(e.trattamento_integrativo_annuo(R, lorda, det, 3000, P_NEW), det + 3000 - lorda)
	near(e.trattamento_integrativo_annuo(R, lorda, det, 10000, P_NEW), 1200)
	assert e.trattamento_integrativo_annuo(30000, 1, 1, 99999, P_NEW) == 0
	# spento
	assert e.trattamento_integrativo_annuo(12000, 2760, 1955, 0, dict(P_NEW, ti_enabled=0)) == 0


def test_trattamento_integrativo_in_busta_e_conguaglio():
	rows, tot = anno(P_NEW, 12000)
	near(tot["trattamento_integrativo"], 1200, 0.05)  # a fine anno il totale è l'importo annuo
	assert rows[0]["trattamento_integrativo"] > 0
	_, tot_off = anno(dict(P_NEW, ti_enabled=0), 12000)
	assert tot_off["trattamento_integrativo"] == 0
	near(tot["netto"] - tot_off["netto"], tot["trattamento_integrativo"], 0.05)


def test_acconto_addizionale_comunale():
	kw = dict(addizionale_reg_pct=1.73, addizionale_com_pct=0.8, imponibile_anno_precedente=20000)
	rows, tot = anno(P_NEW, 22000, **kw)
	rata = 0.30 * 20000 * 0.008 / 9
	assert [r["acconto_comunale"] for r in rows[:2]] == [0, 0]  # gennaio e febbraio: nessun acconto
	assert all(abs(r["acconto_comunale"] - round(rata, 2)) < 0.011 for r in rows[2:11])  # marzo-novembre
	assert rows[11]["acconto_comunale"] == 0
	near(tot["acconto_comunale"], 9 * rata, 0.1)
	# il saldo da trattenere l'anno dopo = addizionali dell'anno meno l'acconto già trattenuto
	atteso = tot["imponibile_fiscale"] * (1.73 + 0.8) / 100 - tot["acconto_comunale"]
	near(rows[11]["addizionali_anno"], atteso, 0.1)
	# acconto spento: nessuna rata e il saldo è l'intero importo
	rows0, tot0 = anno(dict(P_NEW, acconto_comunale_enabled=0), 22000, **kw)
	assert tot0["acconto_comunale"] == 0
	near(rows0[11]["addizionali_anno"], tot0["imponibile_fiscale"] * 2.53 / 100, 0.1)


def test_addizionali_senza_aliquote_separate_come_prima():
	rows, _ = anno(P_NEW, 22000, addizionali_pct=2.0)
	assert all(r["acconto_comunale"] == 0 for r in rows)
	assert rows[11]["addizionali_anno"] > 0


def test_importi_esenti_non_cambiano_tasse_e_aumentano_il_netto():
	a = e.calcola_mese(P_NEW, lordo=2000, giorni=365 / 12)
	b = e.calcola_mese(P_NEW, lordo=2000, giorni=365 / 12, esente=150)
	assert a["inps_lavoratore"] == b["inps_lavoratore"] and a["irpef"] == b["irpef"]
	near(b["netto"] - a["netto"], 150)


def test_extra_variabile_tassato_a_aliquota_marginale_e_senza_annualizzare():
	# 2.000 ordinari + 300 di straordinari (extra): l'imposta del mese è quella dell'ordinario più 300 × aliquota marginale
	ord_only = e.calcola_mese(P_NEW, lordo=2000, giorni=365 / 12)
	con = e.calcola_mese(P_NEW, lordo=2300, extra_lordo=300, giorni=365 / 12)
	delta = con["irpef"] - ord_only["irpef"]
	near(delta, 300 * (1 - 0.0919) * e.aliquota_marginale(con["reddito_annualizzato"], P_NEW), 0.05)


def test_trattamento_integrativo_margine_di_75_euro():
	# imposta lorda poco sopra la detrazione meno 75 €: con il margine spetta, senza no (l. 207/2024 art. 1 c. 3)
	R = 8200  # imposta lorda 1.886 €; detrazione 1.955 €; 1.955 − 75 = 1.880
	lorda, det = e.irpef_lorda(R, P_NEW), e.detrazione_lavoro_dipendente(R, P_NEW)
	assert lorda < det
	assert e.trattamento_integrativo_annuo(R, lorda, det, 0, P_NEW, margine=75) == 1200
	assert e.trattamento_integrativo_annuo(R, lorda, det, 0, P_NEW, margine=0) == 0
	# nel calcolo mensile il margine è rapportato ai giorni
	rows, tot = anno(P_NEW, 8200 / 0.9081)  # imponibile annuo circa 8.200 €
	assert tot["trattamento_integrativo"] > 1000


def test_trattamento_integrativo_non_usa_la_detrazione_cuneo():
	# 22.000 € di imponibile: l'ulteriore detrazione del cuneo (1.000 €) non entra nel confronto con l'imposta lorda
	R = 22000
	det13 = e.detrazione_lavoro_dipendente(R, P_NEW)
	atteso = e.trattamento_integrativo_annuo(R, e.irpef_lorda(R, P_NEW), det13, 0, P_NEW, margine=75)
	near(e._ti(R, 365, P_NEW, False, 0.0, None), atteso)


def test_acconto_comunale_usa_l_aliquota_dell_anno_precedente():
	kw = dict(addizionale_reg_pct=1.73, addizionale_com_pct=0.8, imponibile_anno_precedente=20000)
	rows, _ = anno(P_NEW, 22000, addizionale_com_pct_prec=0.5, **kw)
	near(rows[3]["acconto_comunale"], 0.30 * 20000 * 0.005 / 9, 0.011)
	rows2, _ = anno(P_NEW, 22000, **kw)  # senza aliquota precedente: usa quella dell'anno
	near(rows2[3]["acconto_comunale"], 0.30 * 20000 * 0.008 / 9, 0.011)


# ---- bonus: base e conguaglio, recupero in rate ----------------------------------------------------

def test_bonus_si_applica_all_imponibile_del_mese():
	r = e.calcola_mese(P, lordo=1000, giorni=365 / 12, mese=3)
	pct = e.percentuale_bonus_cuneo(r["reddito_annualizzato"], P)
	assert pct > 0
	near(r["bonus_cuneo"], pct * r["imponibile_fiscale"], 0.01)


def test_conguaglio_bonus_non_spetta_se_il_reddito_dell_anno_supera_il_limite():
	# bonus erogato 11 mesi sul reddito basso, poi un compenso grande a dicembre: il bonus dell'anno va recuperato
	pagato = 11 * 60.0
	r = e.calcola_mese(P, lordo=9000, giorni=365 / 12, conguaglio=True, mese=12, ytd_imponibile=11 * 1250, ytd_giorni=365 * 11 / 12,
		ytd_lordo=11 * 1376, ytd_irpef=1000, ytd_bonus=pagato)
	assert r["bonus_cuneo"] == 0
	assert r["bonus_cuneo_netto"] == -pagato
	assert r["recupero_trattenuta"] > 0


def test_recupero_sopra_60_euro_in_dieci_rate():
	r = e.calcola_mese(P, lordo=9000, giorni=365 / 12, conguaglio=True, mese=12, ytd_imponibile=11 * 1250, ytd_giorni=365 * 11 / 12,
		ytd_lordo=11 * 1376, ytd_irpef=1000, ytd_bonus=660.0)
	near(r["recupero_trattenuta"], 66.0)
	near(r["recupero_residuo"], 594.0)
	near(r["recupero_rata"], 66.0)
	# il mese dopo si trattiene un'altra rata dal residuo
	r2 = e.calcola_mese(P, lordo=1500, giorni=365 / 12, mese=1, recupero_residuo=r["recupero_residuo"], recupero_rata=r["recupero_rata"])
	near(r2["recupero_trattenuta"], 66.0)
	near(r2["recupero_residuo"], 528.0)


def test_recupero_fino_a_60_euro_in_una_volta():
	r = e.calcola_mese(P, lordo=9000, giorni=365 / 12, conguaglio=True, mese=12, ytd_imponibile=11 * 1250, ytd_giorni=365 * 11 / 12,
		ytd_lordo=11 * 1376, ytd_irpef=1000, ytd_bonus=40.0)
	near(r["recupero_trattenuta"], 40.0)
	assert r["recupero_residuo"] == 0


def test_ultima_rata_non_supera_il_residuo():
	r = e.calcola_mese(P, lordo=1500, giorni=365 / 12, mese=1, recupero_residuo=30.0, recupero_rata=66.0)
	near(r["recupero_trattenuta"], 30.0)
	assert r["recupero_residuo"] == 0


# ---- straordinari, trasferte, assenze ----------------------------------------------------------------

def test_straordinario_paga_oraria_con_maggiorazione():
	near(e.straordinario(1730, 10, 173, 25), 1730 / 173 * 10 * 1.25)
	assert e.straordinario(1730, 10, 0, 25) == 0
	assert e.straordinario(1730, 0, 173, 25) == 0


T = dict(trasf_italia=46.48, trasf_estero=77.47)


def test_trasferta_esente_entro_il_limite_giornaliero():
	assert e.trasferta(200, 4, 0, T) == (185.92, 14.08) or tuple(round(x, 2) for x in e.trasferta(200, 4, 0, T)) == (185.92, 14.08)
	es, imp = e.trasferta(100, 2, 0, T)
	near(es, 92.96)
	near(imp, 7.04)
	es, imp = e.trasferta(90, 2, 0, T)
	assert es == 90 and imp == 0


def test_trasferta_riduzioni_per_vitto_e_alloggio():
	near(e.trasferta(500, 1, 0, T, "vitto_o_alloggio")[0], 46.48 * 2 / 3)
	near(e.trasferta(500, 1, 0, T, "vitto_e_alloggio")[0], 46.48 / 3)
	near(e.trasferta(500, 0, 1, T)[0], 77.47)
	near(e.trasferta(500, 1, 1, T)[0], 46.48 + 77.47)


M = dict(mal_carenza_giorni=3, mal_pct_1=50, mal_fine_fascia_1=20, mal_pct_2=66.66, mal_max_giorni=180,
	mat_pct=80, inf_giorni_datore=4, inf_pct_datore=60, inf_pct_1=60, inf_fine_fascia_1=90, inf_pct_2=75)


def test_malattia_carenza_e_percentuali_inps():
	# 5 giorni di malattia con paga giornaliera 100: 3 giorni di carenza senza indennità, poi 2 giorni al 50 %
	r = e.assenza_indennizzata("malattia", 5, 0, 100, M)
	near(r["indennita_ente"], 100)
	near(r["trattenuta"], 500)
	assert r["integrazione_azienda"] == 0


def test_malattia_fascia_alta_dopo_20_giorni_e_limite_180():
	r = e.assenza_indennizzata("malattia", 5, 18, 100, M)  # giorni 19 e 20 al 50 %, 21-23 al 66,66 %
	near(r["indennita_ente"], 2 * 50 + 3 * 66.66)
	r = e.assenza_indennizzata("malattia", 5, 178, 100, M)  # 179 e 180 ancora indennizzati, poi no
	near(r["indennita_ente"], 2 * 66.66)


def test_malattia_integrazione_ccnl_alla_percentuale_garantita():
	pm = dict(M, mal_integr_carenza_pct=100, mal_integr_pct_1=100, mal_integr_pct_2=100)
	r = e.assenza_indennizzata("malattia", 5, 0, 100, pm)
	near(r["indennita_ente"], 100)
	near(r["integrazione_azienda"], 3 * 100 + 2 * 50)  # carenza interamente a carico, poi la differenza
	near(r["indennita_ente"] + r["integrazione_azienda"], r["trattenuta"])


def test_maternita_80_per_cento():
	r = e.assenza_indennizzata("maternita", 30, 0, 100, M)
	near(r["indennita_ente"], 2400)
	near(r["trattenuta"], 3000)
	r = e.assenza_indennizzata("maternita", 30, 0, 100, dict(M, mat_integr_pct=100))
	near(r["indennita_ente"] + r["integrazione_azienda"], 3000)


def test_infortunio_primi_giorni_a_carico_azienda_poi_inail():
	r = e.assenza_indennizzata("infortunio", 6, 0, 100, M)  # giorno 1: 100 %, giorni 2-4: 60 % (azienda), giorni 5-6: 60 % INAIL
	near(r["integrazione_azienda"], 100 + 3 * 60)
	near(r["indennita_ente"], 2 * 60)
	r = e.assenza_indennizzata("infortunio", 3, 89, 100, M)  # giorni 90 (60 %) , 91 e 92 (75 %)
	near(r["indennita_ente"], 60 + 2 * 75)


def test_assenza_tipo_sconosciuto():
	try:
		e.assenza_indennizzata("ferie", 1, 0, 100, M)
	except ValueError:
		return
	raise AssertionError("doveva fallire")


def test_indennita_imponibile_irpef_senza_inps():
	senza = e.calcola_mese(P, lordo=1500, giorni=365 / 12, mese=3)
	con = e.calcola_mese(P, lordo=1500, giorni=365 / 12, mese=3, indennita=300)
	assert con["inps_lavoratore"] == senza["inps_lavoratore"]
	assert con["imponibile_fiscale"] == round(senza["imponibile_fiscale"] + 300, 2)
	assert con["irpef"] > senza["irpef"]


def test_addizionali_ripartite_tra_regionale_e_comunale_per_l_f24():
	r = e.calcola_mese(P, lordo=2000, giorni=365 / 12, mese=4, saldo_prec_reg=110.0, saldo_prec_com=55.0)
	near(r["rata_addizionali_reg"], 10.0)
	near(r["rata_addizionali_com"], 5.0)
	near(r["rata_addizionali"], 15.0)
	# a dicembre il saldo dell'anno si divide nello stesso modo
	d = e.calcola_mese(P, lordo=2000, giorni=365 / 12, mese=12, conguaglio=True, ytd_imponibile=11 * 1800, ytd_giorni=365 * 11 / 12,
		ytd_lordo=11 * 2000, ytd_irpef=3000, addizionale_reg_pct=1.73, addizionale_com_pct=0.8)
	near(d["addizionali_anno_reg"] + d["addizionali_anno_com"], d["addizionali_anno"])
	assert d["addizionali_anno_reg"] > d["addizionali_anno_com"] > 0


def test_rmgg_esempi_della_circolare_inps_94_2009():
	near(e.rmgg(1200, 13, True, giorni_feriali_mese=24), 54.17, 0.01)  # operaio: febbraio 2009, 24 giorni feriali
	near(e.rmgg(1500, 14, False), 58.33, 0.01)  # impiegato: 14 mensilità, divisore 30
	assert e.giorni_feriali(2009, 2) == 24


def test_bonus_esempi_ufficiali_circolare_ade_4e_2025():
	# Esempio 1: reddito complessivo 6.000, lavoro dipendente dal 1/1 al 3/3 (62 giorni), reddito di lavoro 2.000 -> annuale teorico 11.744,19 -> 5,3 % -> 106
	near(e.bonus_annuo(2000, 62, 6000, P), 106.0, 0.5)
	# Esempio 2: due contratti, 92 giorni complessivi, reddito di lavoro 3.000 -> teorico 11.902,17 -> 5,3 % -> 159
	near(e.bonus_annuo(3000, 92, 6000, P), 159.0, 0.5)
	# oltre il limite di 20.000 € di reddito complessivo non spetta
	assert e.bonus_annuo(2000, 62, 21000, P) == 0
	# la percentuale al 4,8 % vale anche se il reddito annualizzato supera 20.000 € ma il complessivo no (assunto a ottobre)
	near(e.bonus_annuo(7500, 92, 7500, P), 0.048 * 7500, 0.01)
	near(e.percentuale_bonus_cuneo(30000, P, senza_tetto=True), 0.048)
	assert e.percentuale_bonus_cuneo(30000, P) == 0


def test_straordinario_a_scaglioni_corrisponde_alla_somma():
	m = {"feriale": 15, "oltre": 20, "festivo": 30, "notturno": 50}
	tot = e.straordinario_scaglioni(1680, 168, {"feriale": 5, "oltre": 2, "festivo": 4, "notturno": 1}, m)
	attesi = 10 * (5 * 1.15 + 2 * 1.20 + 4 * 1.30 + 1 * 1.50)
	near(tot, attesi)
	# scaglione senza maggiorazione indicata: non si calcola
	near(e.straordinario_scaglioni(1680, 168, {"feriale": 5, "festivo": 4}, {"feriale": 15}), 10 * 5 * 1.15)

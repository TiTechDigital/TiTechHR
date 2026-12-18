import importlib.util
import pathlib
import sys
import types

HERE = pathlib.Path(__file__).parent
pkg = types.ModuleType("hrms"); sub = types.ModuleType("hrms.regional"); it = types.ModuleType("hrms.regional.italy")
sys.modules.update({"hrms": pkg, "hrms.regional": sub, "hrms.regional.italy": it})
for nome in ("f24", "uniemens", "cu"):
	sp = importlib.util.spec_from_file_location("hrms.regional.italy." + nome, HERE / (nome + ".py"))
	m = importlib.util.module_from_spec(sp); sys.modules["hrms.regional.italy." + nome] = m; sp.loader.exec_module(m); setattr(it, nome, m)
sp = importlib.util.spec_from_file_location("filings_t", HERE / "filings.py")
fl = importlib.util.module_from_spec(sp)
sp.loader.exec_module(fl)

CED = [
	{"employee": "E1", "irpef": 100.0, "add_reg": 10.0, "add_com_saldo": 5.0, "add_com_acconto": 7.5, "lordo": 2000.0, "inps_lav": 183.8, "inps_az": 476.2, "altri_az": 0},
	{"employee": "E2", "irpef": 50.5, "add_reg": 4.0, "add_com_saldo": 0, "add_com_acconto": 0, "lordo": 1500.0, "inps_lav": 137.85, "inps_az": 357.15, "altri_az": 0},
]
DIP = {"E1": {"regione": "0100", "comune": "F952"}, "E2": {"regione": "0100", "comune": "F952"}}


def test_righe_f24_raggruppate_per_codice():
	righe, pr = fl.righe_f24(CED, DIP, 2026, 11)
	assert not pr
	assert righe[0] == {"tributo": "1001", "rateazione": "0011", "anno": 2026, "debito": 150.5}
	assert {"tributo": "3802", "rateazione": "0100", "anno": 2026, "debito": 14.0} in righe
	assert {"tributo": "3848", "rateazione": "F952", "anno": 2026, "debito": 5.0} in righe
	assert {"tributo": "3847", "rateazione": "F952", "anno": 2026, "debito": 7.5} in righe


def test_mancano_codici_regione_comune():
	_, pr = fl.righe_f24(CED, {"E1": {}, "E2": {"regione": "0100"}}, 2026, 11)
	assert any("E1" in p and "regione" in p for p in pr) and any("comune" in p for p in pr)


def test_riga_inps_dm10():
	az = {"matricola": "1234567890", "sede": "5300"}
	righe, pr = fl.riga_inps(CED, az, 2026, 11)
	assert not pr and righe[0]["causale"] == "DM10" and righe[0]["da"] == "112026" and abs(righe[0]["debito"] - (183.8 + 476.2 + 137.85 + 357.15)) < 0.01
	assert fl.riga_inps(CED, {}, 2026, 11)[0] == []


def test_f24_e_uniemens_completi_dai_cedolini():
	righe, _ = fl.righe_f24(CED, DIP, 2026, 11)
	inps, _ = fl.riga_inps(CED, {"matricola": "1234567890", "sede": "5300"}, 2026, 11)
	f = fl.f24.costruisci({"cf": "02829190038", "denominazione": "TiTech"}, "16-12-2026", righe, inps)
	assert len(f) % 1900 == 0 and f[0] == "A"
	dip = {"E1": {"cf": "RSSMRA80A01H501U", "cognome": "Rossi", "nome": "Mario", "mensilita": 13, "tipo_retr_mal": 1,
			"assenze_mese": {"2026-11-09": "malattia", "2026-11-10": "malattia"}},
		"E2": {"cf": "VRDLGU85M01F205X", "cognome": "Verdi", "nome": "Luigi", "part_time_tipo": "orizzontale", "part_time_pct": 50}}
	az = {"cf": "02829190038", "rag_soc": "TiTech", "matricola": "1234567890", "codice_contratto": "114"}
	lav, pr = fl.lavoratori_uniemens(CED, dip, az)
	assert not pr and len(lav) == 2
	assert abs(lav[0]["contributo"] - (183.8 + 476.2)) < 0.01 and lav[0]["tipo_retr_mal"] == 1 and lav[1]["tempo_parziale"]["percentuale"] == 50
	assert abs(lav[1]["ore_contribuite"] - 40 * 0.5 * 52 / 12) < 0.01
	xml = fl.uniemens.costruisci("2026-11", {"tipo": 1, "cf_persona": "RSSMRA80A01H501U", "rag_soc": "TiTech", "cf": "02829190038", "cf_software": "02829190038"}, az, lav)
	assert "<NumLavoratori>2</NumLavoratori>" in xml and "<PercPartTime>5000</PercPartTime>" in xml


def test_uniemens_senza_codice_contratto_lo_segnala():
	_, pr = fl.lavoratori_uniemens(CED, {"E1": {"cf": "RSSMRA80A01H501U", "cognome": "Rossi", "nome": "Mario"}, "E2": {"cf": "VRDLGU85M01F205X", "cognome": "Verdi", "nome": "Luigi"}}, {"cf": "1"})
	assert any("codice contratto" in p for p in pr)


def test_uniemens_segnala_dati_mancanti():
	_, pr = fl.lavoratori_uniemens(CED, {"E1": {"cf": "X"}})
	assert len(pr) == 2


def test_percipienti_cu_totali_annui_e_dati_mancanti():
	ced = [{"employee": "E1", "imponibile": 1000.0, "irpef": 100.0, "add_reg": 5.0, "add_com_saldo": 2.0, "add_com_acconto": 3.0, "lordo": 1100.0, "inps_lav": 100.0, "giorni": 182.5},
		{"employee": "E1", "imponibile": 1000.0, "irpef": 90.0, "add_reg": 5.0, "add_com_saldo": 2.0, "add_com_acconto": 3.0, "lordo": 1100.0, "inps_lav": 100.0, "giorni": 182.5},
		{"employee": "E2", "imponibile": 500.0, "irpef": 0.0, "lordo": 550.0, "inps_lav": 50.0, "giorni": 100}]
	dip = {"E1": {"cf": "RSSMRA80A01H501U", "cognome": "Rossi", "nome": "Mario", "sesso": "M", "nascita": "1980-01-01", "comune_nascita": "Roma", "provincia_nascita": "RM",
		"assunzione": "2020-03-01", "cessazione": None, "matricola_inps": "1234567890"}, "E2": {"cf": "X"}}
	out, pr = fl.percipienti_cu(ced, dip, 2026)
	assert len(out) == 1 and out[0]["reddito"] == 2000.0 and out[0]["ritenute_irpef"] == 190.0 and out[0]["giorni_detrazione"] == 365 and out[0]["in_forza"] is True
	assert out[0]["contributi_lavoratore"] == 200.0 and out[0]["imponibile_previdenziale"] == 2200.0
	assert len(pr) == 1 and "E2" in pr[0]
	file = fl.cu.costruisci(2027, {"cf": "02829190038", "denominazione": "TiTech"}, out, "2027-01-20")
	assert len(file) % 1900 == 0 and file[0] == "A"


def test_cf_azienda_toglie_prefisso_paese_e_spazi():
	assert fl.cf_azienda("IT02829190038") == "02829190038"
	assert fl.cf_azienda(" it 02829190038 ") == "02829190038"
	assert fl.cf_azienda("02829190038") == "02829190038"
	assert fl.cf_azienda("RSSMRA80A01H501U") == "RSSMRA80A01H501U"
	assert fl.cf_azienda(None) == ""

import importlib.util
import pathlib

spec = importlib.util.spec_from_file_location("cu", pathlib.Path(__file__).with_name("cu.py"))
c = importlib.util.module_from_spec(spec)
spec.loader.exec_module(c)

S = {"cf": "02829190038", "denominazione": "TiTech Digital Srl", "comune": "Novara", "provincia": "NO", "email": "info@titechdigital.it", "telefono": "+39 0321 000000",
	"cf_rappresentante": "MJUNEA90A01Z100X", "codice_carica": 1, "rapp_cognome": "Muja", "rapp_nome": "Enea", "cf_software": "02829190038"}
P = [{"cf": "RSSMRA80A01H501U", "cognome": "Rossi", "nome": "Mario", "sesso": "M", "nascita": "1980-01-01", "comune_nascita": "Roma", "provincia_nascita": "RM",
	"reddito": 18457.2, "giorni_detrazione": 365, "inizio_rapporto": "2020-03-01", "in_forza": True, "ritenute_irpef": 1950.67, "add_regionale": 120.5,
	"add_comunale_saldo_prec": 40.0, "add_comunale_acconto": 33.1, "matricola_inps": "1234567890", "imponibile_previdenziale": 20325.0, "contributi_lavoratore": 1867.9}]


def _recs(s):
	return [s[i:i + 1900] for i in range(0, len(s), 1900)]


def test_sequenza_a_b_d_g_z_di_1900_caratteri():
	r = _recs(c.costruisci(2026, S, P, "2027-01-20"))
	assert [x[0] for x in r] == ["A", "B", "D", "G", "Z"]
	assert all(len(x) == 1900 and x.endswith("A\r\n") for x in r)


def test_record_a_e_b_posizioni():
	r = _recs(c.costruisci(2026, S, P, "2027-01-20"))
	assert r[0][15:20] == "CUR26" and r[0][20:22] == "01" and r[0][22:38].strip() == "02829190038"
	b = r[1]
	assert b[1:17].strip() == "02829190038" and b[17:25] == "00000001" and b[136:196].strip() == "TITECH DIGITAL SRL"
	assert b[310:326] == "MJUNEA90A01Z100X" and b[326:328] == "01" and b[401:409] == "00000001" and b[410] == "1"


def test_tabella_degli_elementi_a_24_caratteri():
	d = _recs(c.costruisci(2026, S, P, "2027-01-20"))[2]
	assert d[0] == "D" and d[25:41].strip() == "RSSMRA80A01H501U" and d[41:46] == "00001"
	assert d[89:97] == "DA001001" and d[97:113].strip() == "02829190038"
	# DA002005: data di nascita a destra su 16 caratteri
	pos = d.index("DA002005")
	assert pos == 89 + 24 * 8 - 0 or d[pos + 8:pos + 24] == "        01011980"
	assert d.endswith("A\r\n") and d[1889:1897].strip() == ""


def test_record_g_importi_con_virgola_e_caselle():
	g = _recs(c.costruisci(2026, S, P, "2027-01-20"))[3]
	def val(codice):
		i = g.index(codice)
		return g[i + 8:i + 24]
	assert val("DB001001") == "        18457,20"
	assert val("DB001006") == "             365"
	assert val("DB001008") == "        01032020"
	assert val("DB001010") == "               1"
	assert val("DB001021") == "         1950,67"
	assert val("DC001001") == "      1234567890"
	assert val("DC001006") == "         1867,90"


def test_record_z_conta_i_record():
	z = _recs(c.costruisci(2026, S, P + P[:0], "2027-01-20"))[-1]
	assert int(z[15:24]) == 1 and int(z[33:42]) == 1 and int(z[42:51]) == 1


def test_errori():
	for args in (
		(2026, S, [dict(P[0], cf="XX")], "2027-01-20"),
		(2026, S, [dict(P[0], nascita="1980/01/01")], "2027-01-20"),
		(2026, S, [dict(P[0], reddito=-5)], "2027-01-20"),
	):
		try:
			c.costruisci(*args)
		except ValueError:
			continue
		raise AssertionError(args)

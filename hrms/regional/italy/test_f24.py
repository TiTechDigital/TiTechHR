import importlib.util
import pathlib

spec = importlib.util.spec_from_file_location("f24", pathlib.Path(__file__).with_name("f24.py"))
f = importlib.util.module_from_spec(spec)
spec.loader.exec_module(f)

C = {"cf": "02829190038", "denominazione": "TiTech Digital Srl"}
ER = [
	{"tributo": "1001", "anno": 2026, "rateazione": "0011", "debito": 1250.5},
	{"tributo": "3802", "anno": 2026, "debito": 12.1},
	{"tributo": "3848", "anno": 2026, "rateazione": "G000", "debito": 8.0},
]


def _recs(s):
	return [s[i:i + 1900] for i in range(0, len(s), 1900)]


def test_record_a_m_v_z_di_1900_caratteri_con_crlf():
	s = f.costruisci(C, "16-12-2026", ER)
	r = _recs(s)
	assert [x[0] for x in r] == ["A", "M", "V", "Z"]
	assert all(len(x) == 1900 and x.endswith("A\r\n") for x in r)


def test_record_a_posizioni_del_tracciato():
	a = _recs(f.costruisci(C, "16-12-2026", ER))[0]
	assert a[15:20] == "F24A0" and a[20:22] == "14" and a[22:38].strip() == "02829190038" and a[215:275].strip() == "TIPECH DIGITAL SRL".replace("TIPECH", "TITECH")
	assert a[521:524] == "001" and a[524:527] == "001"


def test_record_v_erario_e_totali():
	v = _recs(f.costruisci(C, "16-12-2026", ER))[2]
	assert v[89] == "A" and v[104:108] == "1001" and v[124:128] == "0011" and v[128:132] == "2026"
	assert v[132:147] == "000000000125050"  # importo a debito in centesimi
	assert v[162:166] == "3802"
	assert int(v[452:467]) == 125050 + 1210 + 800  # totale a debito della sezione
	assert v[482] == "P" and int(v[483:498]) == 127060
	assert int(v[1792:1807]) == 127060  # saldo finale del modello


def test_record_m_saldo_con_virgola_e_data():
	m = _recs(f.costruisci(C, "16-12-2026", ER))[1]
	assert m[90] == "E" and m[1868:1872] == "EURO" and m[1872:1887].strip() == "1.270,60" and m[1887:1897] == "16-12-2026"


def test_record_z_conta_i_moduli():
	z = _recs(f.costruisci(C, "16-12-2026", ER))[-1]
	assert int(z[15:24]) == 1 and int(z[24:33]) == 1


def test_piu_di_sei_righe_creano_piu_moduli_e_il_saldo_torna():
	righe = [{"tributo": "1001", "anno": 2026, "debito": 10 + i} for i in range(8)]
	s = f.costruisci(C, "16-12-2026", righe)
	r = _recs(s)
	assert [x[0] for x in r] == ["A", "M", "V", "V", "Z"]
	assert int(r[-1][15:24]) == 2
	assert sum(int(x[1792:1807]) for x in r if x[0] == "V") == sum(round((10 + i) * 100) for i in range(8))
	assert r[1][1872:1887].strip() == f.__dict__["_virgola"](sum(round((10 + i) * 100) for i in range(8)))


def test_sezione_inps():
	s = f.costruisci(C, "16-12-2026", [], [{"sede": "5300", "causale": "DM10", "matricola": "1234567890", "da": "112026", "a": "112026", "debito": 500.25}])
	v = _recs(s)[2]
	assert v[498:502] == "5300" and v[502:506] == "DM10" and v[506:523].strip() == "1234567890" and v[523:529] == "112026"
	assert int(v[535:550]) == 50025 and int(v[1792:1807]) == 50025


def test_errori():
	for args in (
		(C, "2026-12-16", ER),
		(C, "16-12-2026", []),
		(C, "16-12-2026", [{"tributo": "10A1", "debito": 1}]),
		(C, "16-12-2026", [{"tributo": "1001", "debito": 0}]),
	):
		try:
			f.costruisci(*args)
		except ValueError:
			continue
		raise AssertionError(args)

# Baixa o tempo observado agora (METAR) no Brasil e arredores e grava js/tempo-real.js, a "fotografia" que o
# simulador usa na situação "Tempo real" (aba Instrutor → Tempo).
#
# Uso: python ferramentas/baixar-tempo.py
#  - METAR: sem dependências (só a biblioteca padrão).
#  - Células de chuva pelo satélite GOES-19 (ferramentas/goes.py): opcionais, precisam de h5py e numpy
#    (gratuitas, BSD: pip install h5py numpy). Sem elas, o radar usa as células estimadas do METAR.
#    Baixa ≈ 26 MB por rodada. Para pular: python ferramentas/baixar-tempo.py --sem-satelite
#
# Fonte: Aviation Weather Center (NOAA/NWS), https://aviationweather.gov/data/api/ — dados do governo dos EUA,
# domínio público, sem chave. O serviço não libera acesso direto de outras páginas (CORS), por isso o download é
# feito por este script, e não pelo navegador. Só os indicadores ICAO dos aeroportos vão na consulta.
import json, os, sys, urllib.request, datetime

raiz = os.path.join(os.path.dirname(__file__), '..')
saida = os.path.join(raiz, 'js', 'tempo-real.js')
# Estações consultadas: os aeroportos da base do Brasil (js/navdb-brasil.js) e os da base de SP/RJ. Por área
# geográfica grande, o serviço devolve só uma amostra das estações; por indicador ICAO, vem tudo.
base = open(os.path.join(raiz, 'js', 'navdb-brasil.js'), encoding='utf-8').read()
base = json.loads(base[base.index('{'):base.rindex('}') + 1])
ids = sorted({a[0] for a in base['aeroportos']} | {'SBGR', 'SBSP', 'SBKP', 'SBMT', 'SBJD', 'SBRJ', 'SBGL', 'SBST'})

def baixar(lote):
    url = 'https://aviationweather.gov/api/data/metar?format=json&ids=' + ','.join(lote)
    req = urllib.request.Request(url, headers={'User-Agent': 'simulador-painel-didatico'})
    with urllib.request.urlopen(req, timeout=60) as r:
        corpo = r.read()
    return json.loads(corpo) if corpo.strip() else []

dados = []
for i in range(0, len(ids), 40):
    dados += baixar(ids[i:i + 40])

def num(v):
    try: return float(v)
    except (TypeError, ValueError): return None

metars = []
for m in dados:
    if m.get('lat') is None or m.get('lon') is None or not m.get('rawOb'): continue
    # Nuvens convectivas (CB/TCU) aparecem só no texto do METAR; o JSON não as separa.
    metars.append([m['icaoId'], round(m['lat'], 4), round(m['lon'], 4), round((m.get('elev') or 0) * 3.28084),
                   datetime.datetime.fromtimestamp(m['obsTime'], datetime.timezone.utc).strftime('%Y-%m-%dT%H:%MZ'),
                   None if m.get('wdir') in (None, 'VRB') else num(m.get('wdir')), num(m.get('wspd')) or 0, num(m.get('wgst')),
                   num(m.get('temp')), num(m.get('dewp')), num(m.get('altim')), m.get('wxString') or '', m['rawOb']])

goes = None
if '--sem-satelite' not in sys.argv:
    try:
        sys.path.insert(0, os.path.dirname(__file__))
        import goes as modulo_goes
        goes = modulo_goes.celulas()
        print(f"GOES-19 de {goes['hora']}: {len(goes['celulas'])} células convectivas")
    except ImportError:
        print('Satélite ignorado: instale h5py e numpy (pip install h5py numpy) para as células do GOES-19.')
    except Exception as e:
        print(f'Satélite indisponível agora ({e}); o radar usará as células do METAR.')

obtido = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%MZ')
cab = '''// GERADO por ferramentas/baixar-tempo.py: não editar à mão. Fotografia do tempo observado (METAR) no Brasil e
// arredores, do Aviation Weather Center (NOAA/NWS, domínio público). Rode o script de novo para atualizar.
// Campos: [ICAO, lat, lon, elevação ft, hora da observação, vento de (° verd.; null = variável), kt, rajada,
//          temperatura °C, ponto de orvalho °C, QNH hPa, tempo presente, texto do METAR]
// goes (opcional): células convectivas estimadas pelo satélite GOES-19 (NOAA, domínio público), ferramentas/goes.py:
//          [lat, lon, raio NM, dBZ do núcleo, topo ft]
'''
with open(saida, 'w', encoding='utf-8') as f:
    f.write(cab + 'Painel.tempoReal = ' + json.dumps({'obtido': obtido, 'fonte': 'aviationweather.gov (NOAA/NWS)', 'metars': metars, 'goes': goes},
                                                    ensure_ascii=False, separators=(',', ':')) + ';\n')
print(f'{len(metars)} METAR gravados em js/tempo-real.js ({obtido})')

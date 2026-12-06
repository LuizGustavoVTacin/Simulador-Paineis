# Células de chuva convectiva estimadas pelo satélite GOES-19 (NOAA, domínio público), para o radar do simulador.
#
# Usa dois produtos do imageador ABI, disco inteiro, a cada 10 min, no repositório aberto da NOAA
# (https://noaa-goes19.s3.amazonaws.com):
#  - ABI-L2-CMIPF banda 13 (infravermelho de 10,3 µm, 2 km): temperatura do topo das nuvens;
#  - ABI-L2-ACHAF (altura do topo das nuvens, 10 km).
# Topo muito frio = nuvem de grande desenvolvimento vertical (convecção). Regra didática: núcleo convectivo onde
# o topo está abaixo de 221 K (−52 °C; acima disso costuma ser só a bigorna de cirros); quanto mais frio, mais
# forte (40 dBZ a 221 K, cerca de 52 dBZ a 205 K, até 58 dBZ). Uma célula, no máximo, por caixa de 0,5°, no ponto
# mais frio. É uma ESTIMATIVA: o satélite vê o topo, não a chuva; chuva fraca de nuvens baixas não aparece.
#
# Exige h5py e numpy (gratuitas, licença BSD), só neste script: pip install h5py numpy
import urllib.request, re, math, datetime, os, tempfile
import h5py, numpy as np

BUCKET = 'https://noaa-goes19.s3.amazonaws.com'
AREA = (-34.5, -74.5, 6.5, -28.0)  # sul, oeste, norte, leste
CAIXA = 0.5                        # graus: uma célula, no máximo, por caixa
FRIO = 221.0                       # K: núcleo convectivo

def _get(url, timeout=120):
    req = urllib.request.Request(url, headers={'User-Agent': 'simulador-painel-didatico'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()

def _ultimo(produto, filtro=''):
    # Procura o arquivo mais recente, voltando hora a hora (até 6 h).
    agora = datetime.datetime.now(datetime.timezone.utc)
    for h in range(7):
        t = agora - datetime.timedelta(hours=h)
        pref = f'{produto}/{t.year}/{t.timetuple().tm_yday:03d}/{t.hour:02d}/'
        lista = _get(f'{BUCKET}/?list-type=2&prefix={pref}').decode()
        chaves = [k for k in re.findall(r'<Key>([^<]+)</Key>', lista) if filtro in k]
        if chaves: return sorted(chaves)[-1]
    raise RuntimeError(f'nenhum arquivo recente de {produto}')

def _baixar(chave, pasta):
    caminho = os.path.join(pasta, chave.rsplit('/', 1)[1])
    with open(caminho, 'wb') as f: f.write(_get(f'{BUCKET}/{chave}', 600))
    return caminho

def _lerGrade(caminho, var):
    h = h5py.File(caminho, 'r')
    d = h[var]
    bruto = d[()]
    fill = d.attrs.get('_FillValue', [None])[0]
    val = bruto.astype('float64') * float(d.attrs.get('scale_factor', [1])[0]) + float(d.attrs.get('add_offset', [0])[0])
    if fill is not None: val[bruto == fill] = np.nan
    x, y = h['x'], h['y']
    eixo = lambda v: (float(v.attrs['scale_factor'][0]), float(v.attrs['add_offset'][0]), v.shape[0])
    p = h['goes_imager_projection'].attrs
    proj = dict(H=float(p['perspective_point_height'][0]), a=float(p['semi_major_axis'][0]), b=float(p['semi_minor_axis'][0]),
                lon0=float(p['longitude_of_projection_origin'][0]))
    t = h['t'][()]  # segundos desde 2000-01-01 12:00 UTC
    hora = datetime.datetime(2000, 1, 1, 12, tzinfo=datetime.timezone.utc) + datetime.timedelta(seconds=float(t))
    return val, eixo(x), eixo(y), proj, hora

def _amostrar(val, ex, ey, proj, lat, lon):
    # Projeção geoestacionária do GOES-R (Product User Guide, vol. 3, 4.2.8): lat/lon → ângulos de varredura x, y.
    a, b, H = proj['a'], proj['b'], proj['H'] + proj['a']
    e2 = (a * a - b * b) / (a * a)
    f, l = np.radians(lat), np.radians(lon - proj['lon0'])
    fc = np.arctan((b * b) / (a * a) * np.tan(f))
    rc = b / np.sqrt(1 - e2 * np.cos(fc) ** 2)
    sx = H - rc * np.cos(fc) * np.cos(l); sy = -rc * np.cos(fc) * np.sin(l); sz = rc * np.sin(fc)
    visivel = H * (H - sx) >= sy * sy + (a * a) / (b * b) * sz * sz
    x = np.arcsin(-sy / np.sqrt(sx * sx + sy * sy + sz * sz)); y = np.arctan(sz / sx)
    ix = np.rint((x - ex[1]) / ex[0]).astype(int); iy = np.rint((y - ey[1]) / ey[0]).astype(int)
    ok = visivel & (ix >= 0) & (ix < ex[2]) & (iy >= 0) & (iy < ey[2])
    out = np.full(lat.shape, np.nan)
    out[ok] = val[iy[ok], ix[ok]]
    return out

def celulas(pasta=None):
    pasta = pasta or tempfile.mkdtemp(prefix='goes-')
    c13 = _baixar(_ultimo('ABI-L2-CMIPF', 'M6C13_'), pasta)
    acha = _baixar(_ultimo('ABI-L2-ACHAF'), pasta)
    return celulasDeArquivos(c13, acha)

def celulasDeArquivos(c13, acha):
    bt, ex, ey, proj, hora = _lerGrade(c13, 'CMI')
    ht, hx, hy, hproj, _ = _lerGrade(acha, 'HT')
    passo = 0.05  # amostragem fina (≈ 3 NM) dentro de cada caixa
    las = np.arange(AREA[0] + passo / 2, AREA[2], passo); los = np.arange(AREA[1] + passo / 2, AREA[3], passo)
    LO, LA = np.meshgrid(los, las)
    T = _amostrar(bt, ex, ey, proj, LA, LO)
    Z = _amostrar(ht, hx, hy, hproj, LA, LO)
    n = int(round(CAIXA / passo))
    out = []
    for i in range(0, len(las) - n + 1, n):
        for j in range(0, len(los) - n + 1, n):
            bloco = T[i:i + n, j:j + n]
            if np.all(np.isnan(bloco)): continue
            tmin = np.nanmin(bloco)
            if tmin >= FRIO: continue
            frac = np.nanmean(bloco < FRIO)
            if frac < 0.05: continue
            k = np.nanargmin(bloco); ki, kj = divmod(int(k), n)
            topo = np.nanmax(Z[i:i + n, j:j + n]) if not np.all(np.isnan(Z[i:i + n, j:j + n])) else np.nan
            topo_ft = topo * 3.28084 if not np.isnan(topo) else min(52000, (288.15 - tmin) / 1.98 * 1000)
            dbz = max(40, min(58, round(40 + (FRIO - tmin) * 0.75)))
            r = round(4 + 14 * math.sqrt(frac), 1)  # NM: a caixa tem ≈ 30 NM
            out.append([round(float(LA[i + ki, j + kj]), 3), round(float(LO[i + ki, j + kj]), 3), r, int(dbz), int(round(topo_ft / 1000) * 1000)])
    return {'hora': hora.strftime('%Y-%m-%dT%H:%MZ'), 'fonte': 'GOES-19 ABI (NOAA): banda 13 e altura do topo das nuvens', 'celulas': out}

if __name__ == '__main__':
    import sys, json
    r = celulasDeArquivos(sys.argv[1], sys.argv[2]) if len(sys.argv) > 2 else celulas()
    print(r['hora'], len(r['celulas']), 'células;', 'dBZ máx', max([c[3] for c in r['celulas']] or [0]))
    print(json.dumps(r['celulas'][:5]))

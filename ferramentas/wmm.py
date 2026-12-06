# Modelo Magnético Mundial (WMM, NOAA/NGA, domínio público): declinação a partir do arquivo WMM.COF.
# Implementação direta do relatório técnico do WMM (harmônicos esféricos até grau 12, Schmidt semi-normalizados).
import math

def ler_cof(caminho):
    linhas = open(caminho, encoding='utf-8').read().splitlines()
    epoca = float(linhas[0].split()[0])
    g, h, gd, hd = {}, {}, {}, {}
    for l in linhas[1:]:
        p = l.split()
        if len(p) < 6 or p[0].startswith('9999'): continue
        n, m = int(p[0]), int(p[1])
        g[n, m], h[n, m], gd[n, m], hd[n, m] = map(float, p[2:6])
    return epoca, g, h, gd, hd

def declinacao(cof, lat, lon, alt_km=0.0, ano=2027.0):
    epoca, g0, h0, gd, hd = cof
    dt = ano - epoca
    a_wgs, f = 6378.137, 1 / 298.257223563
    e2 = f * (2 - f)
    fi, la = math.radians(lat), math.radians(lon)
    rc = a_wgs / math.sqrt(1 - e2 * math.sin(fi) ** 2)
    p = (rc + alt_km) * math.cos(fi)
    z = (rc * (1 - e2) + alt_km) * math.sin(fi)
    r = math.hypot(p, z)
    fis = math.asin(z / r)  # latitude geocêntrica
    a = 6371.2
    N = 12
    # Legendre de Schmidt semi-normalizados P[n][m] e derivadas em relação a fis, com x = sen(fis).
    x, c = math.sin(fis), math.cos(fis)
    P = [[0.0] * (N + 2) for _ in range(N + 2)]
    dP = [[0.0] * (N + 2) for _ in range(N + 2)]
    P[0][0] = 1.0
    # Recorrência em theta = colatitude (sen theta = c, cos theta = x).
    for n in range(1, N + 1):
        for m in range(0, n + 1):
            if n == m:
                k = math.sqrt(1 - 1 / (2 * n)) if n > 1 else 1.0
                P[n][m] = k * c * P[n - 1][m - 1]
                dP[n][m] = k * (c * dP[n - 1][m - 1] + x * P[n - 1][m - 1])
            else:
                k1 = (2 * n - 1) / math.sqrt(n * n - m * m)
                k2 = math.sqrt(((n - 1) ** 2 - m * m) / (n * n - m * m)) if n > 1 else 0
                P[n][m] = k1 * x * P[n - 1][m] - (k2 * P[n - 2][m] if n > 1 else 0)
                dP[n][m] = k1 * (x * dP[n - 1][m] - c * P[n - 1][m]) - (k2 * dP[n - 2][m] if n > 1 else 0)
    # dP aqui é derivada em relação a theta; os campos:
    Br = Bt = Bp = 0.0
    for n in range(1, N + 1):
        fr = (a / r) ** (n + 2)
        for m in range(0, n + 1):
            g = g0[n, m] + dt * gd[n, m]
            h = h0[n, m] + dt * hd[n, m]
            cm, sm = math.cos(m * la), math.sin(m * la)
            t = g * cm + h * sm
            Br += fr * (n + 1) * t * P[n][m]
            Bt += -fr * t * dP[n][m]
            if c > 1e-10:
                Bp += fr * m * (g * sm - h * cm) * P[n][m] / c
    # Bt é a componente em theta (para o sul); X (norte) = -Bt, Y (leste) = Bp.
    X, Y = -Bt, Bp
    # Rotação geocêntrico → geodésico (pequena): só afeta X e Z; para a declinação basta X e Y.
    psi = fis - fi
    Z = -Br
    Xg = X * math.cos(psi) - Z * math.sin(psi)
    return math.degrees(math.atan2(Y, Xg))

if __name__ == '__main__':
    import sys
    cof = ler_cof(sys.argv[1])
    pior = 0
    for l in open(sys.argv[2], encoding='utf-8'):
        if l.startswith('#') or not l.strip(): continue
        v = [float(t) for t in l.split()]
        d = declinacao(cof, v[2], v[3], v[1], v[0])
        pior = max(pior, abs(d - v[4]))
    print('maior diferença para os valores de teste do WMM (°):', round(pior, 3))

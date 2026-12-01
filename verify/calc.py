#!/usr/bin/env python3
"""計算問題を実際に計算し、questions.json の answer と照合する。

対象: Q3, 4, 5, 6, 7, 21, 23, 51, 54, 56, 61-65, 70-74
実行: python3 verify/calc.py
"""
import ipaddress
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
Q = {q["id"]: q for q in json.loads((ROOT / "questions.json").read_text(encoding="utf-8"))}


def opt_values(qid):
    return {o["key"]: o["en"] for o in Q[qid]["options"]}


def nearest(qid, value, parse=float):
    """数値の選択肢のうち value に最も近いキーを返す"""
    best = None
    for k, text in opt_values(qid).items():
        try:
            v = parse(text)
        except ValueError:
            continue
        d = abs(v - value)
        if best is None or d < best[1]:
            best = (k, d, v)
    return best


def num(s):
    return float(s.replace("%", "").replace("ms", "").replace("kB", "").replace("/", "").strip())


def ones_complement_checksum(words):
    s = 0
    for w in words:
        s += w
        s = (s & 0xFFFF) + (s >> 16)  # end-around carry
    return s, (~s) & 0xFFFF


results = []


def check(qid, computed_desc, key, exact=True):
    expected = Q[qid]["answer"]
    ok = key == expected
    results.append((qid, ok))
    flag = "OK " if ok else "NG "
    exact_s = "" if exact else "  ※完全一致の選択肢なし→最も近いもの"
    print(f"[{flag}] Q{qid:>2}: {computed_desc} -> {key} (json: {expected}){exact_s}")


# Q3 TDM
v = 1.0 / 4
k, d, _ = nearest(3, v, num)
check(3, f"1 ms / 4 = {v} ms", k, d < 1e-9)

# Q4 satellite stop-and-wait
for L_bytes in (1000, 1024):
    Tt = L_bytes * 8 / 10e6
    Tp = 36_000e3 / 3e8
    eta = Tt / (Tt + 2 * Tp) * 100
    k, d, _ = nearest(4, eta, num)
    check(4, f"L={L_bytes}B: Tt={Tt*1e3:.4f}ms Tp={Tp*1e3:.1f}ms eta={eta:.4f}%", k, d < 0.005)

# Q5
for L_bytes in (1000, 1024):
    Tt = L_bytes * 8 / 1.5e6
    eta = Tt / (Tt + 45e-3) * 100
    k, d, _ = nearest(5, eta, num)
    check(5, f"L={L_bytes}B: Tt={Tt*1e3:.4f}ms eta={eta:.3f}%", k, d < 0.1)

# Q6
Tt = 2048 * 8 / 10e6
Tp = 300e3 / 2e8
total = (12 * Tt + Tp) * 1e3
k, d, _ = nearest(6, total, num)
check(6, f"12*{Tt*1e3:.4f}ms + {Tp*1e3}ms = {total:.4f} ms", k, d < 0.01)

# Q7
Tt = 10_000 * 8 / 5e6
Tp = 1_000e3 / 2e8
eta = Tt / (Tt + 2 * Tp)
k, d, _ = nearest(7, eta, num)
check(7, f"Tt={Tt*1e3}ms Tp={Tp*1e3}ms eta={eta:.4f}", k, d < 0.005)

# Q21
s, c = ones_complement_checksum([0x8000, 0x8000, 0x8000])
key = next(k for k, t in opt_values(21).items() if t.upper() == f"0X{c:04X}")
check(21, f"sum=0x{s:04X}, checksum=0x{c:04X}", key)

# Q23
s, c = ones_complement_checksum([0xAAAA, 0x5555])
key = next(k for k, t in opt_values(23).items() if t.upper() == f"0X{c:04X}")
check(23, f"sum=0x{s:04X}, checksum=0x{c:04X}", key)


def match_ip(qid, ip_str):
    return next(k for k, t in opt_values(qid).items() if t.strip() == ip_str)


# Q51
n = ipaddress.ip_interface("192.168.10.35/24").network
check(51, f"network={n.network_address}", match_ip(51, str(n.network_address)))

# Q54
n = ipaddress.ip_network("192.168.1.0/25")
check(54, f"broadcast={n.broadcast_address}", match_ip(54, str(n.broadcast_address)))

# Q56: 4つの連続した /26 を集約
nets = [ipaddress.ip_network(f"10.0.0.{i*64}/26") for i in range(4)]
agg = list(ipaddress.collapse_addresses(nets))
assert len(agg) == 1
check(56, f"collapse 4x/26 -> {agg[0]}", match_ip(56, f"/{agg[0].prefixlen}"))

# Q61
n = ipaddress.ip_interface("172.16.33.71/20").network
check(61, f"network={n}, broadcast={n.broadcast_address}", match_ip(61, str(n.broadcast_address)))

# Q62
m = ipaddress.ip_network("0.0.0.0/20").netmask
check(62, f"/20 netmask={m}", match_ip(62, str(m)))

# Q63
p = ipaddress.ip_network("0.0.0.0/255.255.255.128").prefixlen
check(63, f"255.255.255.128 -> /{p}", match_ip(63, f"/{p}"))

# Q64: 使用可能ホスト数(=全アドレス-2) が 2 以上になる最も小さいサブネット
cands = {}
for t in opt_values(64).values():
    pl = int(t.strip("/"))
    hosts = ipaddress.ip_network(f"10.0.0.0/{pl}").num_addresses - 2
    cands[pl] = hosts
best = max(pl for pl, h in cands.items() if h >= 2)
check(64, f"usable hosts {cands} -> smallest with >=2: /{best}", match_ip(64, f"/{best}"))

# Q65 SR window <= 2^(k-1)
w = 2 ** 4 // 2
check(65, f"2^4/2 = {w} (GBN would be {2**4-1})", match_ip(65, str(w)))

# Q70
delay = (1200 * 8 / 12e6 + 4e-3) * 1e3
k, d, _ = nearest(70, delay, num)
check(70, f"0.8ms + 4ms = {delay:.3f} ms", k, d < 1e-9)

# Q71
n = ipaddress.ip_interface("192.168.50.129/26").network
check(71, f"network={n}, broadcast={n.broadcast_address}", match_ip(71, str(n.broadcast_address)))

# Q72
bdp_bytes = 25e6 * 0.080 / 8
k, d, _ = nearest(72, bdp_bytes / 1000, num)
check(72, f"BDP = {bdp_bytes:.0f} B = {bdp_bytes/1000:.0f} kB", k, d < 1e-9)

# Q73
agg = list(ipaddress.collapse_addresses([ipaddress.ip_network("192.168.40.0/24"),
                                         ipaddress.ip_network("192.168.41.0/24")]))
check(73, f"collapse -> {[str(a) for a in agg]}", match_ip(73, str(agg[0])))

# Q74 EWMA
def ewma(samples, r, a):
    seq = [r]
    for s in samples:
        r = (1 - a) * r + a * s
        seq.append(r)
    return seq

seq = ewma([100, 160, 140], 100, 0.125)
k, d, _ = nearest(74, seq[-1], num)
check(74, "R=(1-a)R+aS: " + " -> ".join(f"{x:.4f}" for x in seq), k, d < 0.5)
# 参考：重みを逆にした計算
rev = [100]
r = 100
for s in [100, 160, 140]:
    r = 0.125 * r + 0.875 * s
    rev.append(r)
kr, _, _ = nearest(74, rev[-1], num)
print(f"      参考 Q74 逆重み R=aR+(1-a)S: " + " -> ".join(f"{x:.4f}" for x in rev) + f" -> 最も近い {kr}")

ng = [q for q, ok in results if not ok]
print()
print(f"{len(results)} checks, {len(ng)} mismatches" + (f": {ng}" if ng else ""))
sys.exit(1 if ng else 0)
